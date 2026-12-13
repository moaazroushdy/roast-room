/** Multi-provider LLM adapter for the Roast Room.
 *
 * Wraps Anthropic, OpenAI, OpenRouter, Gemini, and local Claude Code CLI (`claude-cli`)
 * behind a unified interface so seats can run on diverse models or locally via a
 * Claude Code subscription with zero .env API key.
 */
import { spawn } from "node:child_process";
import { env, providerReady, runnerMode, claudeCliAvailable } from "./env.mjs";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const GEMINI_URL = (model) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const RETRY = new Set([429, 500, 502, 503, 529]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const COST_PER_M = {
  input: 3.0,
  output: 15.0,
  cacheRead: 0.3,
};
export function estimateCostUsd(usage = {}) {
  const inTok = usage.input || 0;
  const outTok = usage.output || 0;
  const cacheTok = usage.cacheRead || 0;
  return (
    (inTok * COST_PER_M.input) / 1e6 +
    (outTok * COST_PER_M.output) / 1e6 +
    (cacheTok * COST_PER_M.cacheRead) / 1e6
  );
}
export function checkBudget(usage = {}) {
  const tokenCap = Number(process.env.TOKEN_CAP || env("TOKEN_CAP") || "0");
  const maxUsd = Number(process.env.MAX_BUDGET_USD || env("MAX_BUDGET_USD") || "0");
  const totalTokens = (usage.input || 0) + (usage.output || 0);
  if (tokenCap > 0 && totalTokens >= tokenCap) {
    throw new Error(`TOKEN_CAP exceeded (${totalTokens} >= ${tokenCap})`);
  }
  const usd = estimateCostUsd(usage);
  if (maxUsd > 0 && usd >= maxUsd) {
    throw new Error(`MAX_BUDGET_USD exceeded ($${usd.toFixed(2)} >= $${maxUsd.toFixed(2)})`);
  }
}
function withRetries(fn) {
  return async (...args) => {
    let last;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await fn(...args);
      } catch (e) {
        last = e;
        const m = String(e.message || "").match(/\b(\d{3})\b/);
        if (m && RETRY.has(Number(m[1]))) {
          await sleep(Math.min(30000, 1500 * 2 ** attempt));
          continue;
        }
        throw e;
      }
    }
    throw last;
  };
}
function systemText(system) {
  if (!system) return "";
  if (typeof system === "string") return system;
  if (Array.isArray(system)) return system.map((b) => b.text || "").join("\n\n");
  return String(system);
}
function runClaudeCli(prompt, model = "sonnet", timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    const cliArgs = ["-p", "--output-format", "text"];
    if (model && /^(sonnet|opus|haiku|claude-)/i.test(model)) {
      const m = model.includes("opus") ? "opus" : model.includes("haiku") ? "haiku" : model.includes("sonnet") ? "sonnet" : model;
      cliArgs.push("--model", m);
    }
    const isWin = process.platform === "win32";
    const bin = isWin ? "cmd.exe" : "claude";
    const args = isWin ? ["/d", "/s", "/c", "claude", ...cliArgs] : cliArgs;
    const child = spawn(bin, args, {
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error(`claude-cli timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
    child.stdout.on("data", (d) => { out += d.toString("utf8"); });
    child.stderr.on("data", (d) => { err += d.toString("utf8"); });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`claude-cli spawn failed: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`claude-cli exit ${code}: ${err.slice(0, 300) || out.slice(0, 300)}`));
        return;
      }
      resolve(out.trim());
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}
/** Build a provider handle. Supported providers: anthropic, openai, openrouter, gemini, claude-cli. */
export function chat({ provider, apiKey, model }) {
  const p = String(provider || "").toLowerCase();
  if (!p || (!apiKey && p !== "claude-cli") || !model) {
    throw new Error("provider requires provider, apiKey, and model");
  }
  if (p === "claude-cli") {
    const post = async (messages, opts = {}) => {
      const sys = systemText(opts.system);
      const userPrompt = messages.map((m) => m.content || "").join("\n\n");
      const fullPrompt = sys ? `${sys}\n\n---\n\n${userPrompt}` : userPrompt;
      const text = await runClaudeCli(fullPrompt, model, opts.timeoutMs || 180000);
      if (opts.onUsage) {
        opts.onUsage({
          input_tokens: Math.ceil(fullPrompt.length / 4),
          output_tokens: Math.ceil(text.length / 4),
        });
      }
      return text;
    };
    return { provider: "claude-cli", model, baseURL: "local://claude-cli", chat: post };
  }
  if (p === "anthropic") {
    const post = withRetries(async (messages, opts = {}) => {
      const body = {
        model,
        max_tokens: opts.maxTokens || 2000,
        stream: false,
        messages,
      };
      if (opts.system) body.system = opts.system;
      if (typeof opts.temperature === "number") body.temperature = opts.temperature;
      const res = await fetch(ANTHROPIC_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
      if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = await res.json();
      if (opts.onUsage && j.usage) opts.onUsage(j.usage);
      return j.content?.map((b) => b.text || "").join("") || "";
    });
    return { provider: "anthropic", model, baseURL: ANTHROPIC_URL, chat: post };
  }
  if (p === "openai" || p === "openrouter") {
    const url = p === "openrouter" ? OPENROUTER_URL : OPENAI_URL;
    const post = withRetries(async (messages, opts = {}) => {
      const sys = systemText(opts.system);
      const wireMessages = sys
        ? [{ role: "system", content: sys }, ...messages]
        : messages;
      const body = {
        model,
        messages: wireMessages,
        max_tokens: opts.maxTokens || 2000,
        stream: false,
      };
      if (typeof opts.temperature === "number") body.temperature = opts.temperature;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
      if (!res.ok) throw new Error(`${p} ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = await res.json();
      if (opts.onUsage && j.usage) {
        opts.onUsage({
          input_tokens: j.usage.prompt_tokens || 0,
          output_tokens: j.usage.completion_tokens || 0,
        });
      }
      return j.choices?.[0]?.message?.content || "";
    });
    return { provider: p, model, baseURL: url, chat: post };
  }
  if (p === "gemini") {
    const url = GEMINI_URL(model);
    const post = withRetries(async (messages, opts = {}) => {
      const sys = systemText(opts.system);
      const contents = messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content || "" }],
      }));
      const body = {
        contents,
        generationConfig: {
          temperature: typeof opts.temperature === "number" ? opts.temperature : 0.4,
          maxOutputTokens: opts.maxTokens || 2000,
        },
      };
      if (sys) body.systemInstruction = { parts: [{ text: sys }] };
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = await res.json();
      if (opts.onUsage && j.usageMetadata) {
        opts.onUsage({
          input_tokens: j.usageMetadata.promptTokenCount || 0,
          output_tokens: j.usageMetadata.candidatesTokenCount || 0,
        });
      }
      return j.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "";
    });
    return { provider: "gemini", model, baseURL: url, chat: post };
  }
  throw new Error(`unknown provider: ${provider}`);
}
export function seatProvider(seat, defaultAnthropicModel) {
  if (runnerMode() === "cli" && claudeCliAvailable()) {
    return {
      provider: "claude-cli",
      model: "sonnet",
      apiKey: "cli",
      temperature: undefined,
    };
  }
  const profile = seat?.model_profile;
  if (profile?.provider && providerReady(profile.provider)) {
    const keyMap = {
      anthropic: env("ANTHROPIC_API_KEY"),
      openai: env("OPENAI_API_KEY"),
      gemini: env("GEMINI_API_KEY"),
      openrouter: env("OPENROUTER_API_KEY"),
      "claude-cli": "cli",
    };
    return {
      provider: profile.provider,
      model: profile.model || defaultAnthropicModel,
      apiKey: keyMap[profile.provider],
      temperature: profile.temperature,
    };
  }
  const key = seat?.key || "";
  if (["hormozi", "quant-auditor", "musk"].includes(key) && providerReady("openai")) {
    return {
      provider: "openai",
      model: env("OPENAI_MODEL") || "gpt-4o",
      apiKey: env("OPENAI_API_KEY"),
      temperature: 0.3,
    };
  }
  if (["red-team", "garyvee", "naval"].includes(key) && providerReady("gemini")) {
    return {
      provider: "gemini",
      model: env("GEMINI_MODEL") || "gemini-2.5-flash",
      apiKey: env("GEMINI_API_KEY"),
      temperature: 0.5,
    };
  }
  if (providerReady("openrouter") && !providerReady("anthropic")) {
    return {
      provider: "openrouter",
      model: env("OPENROUTER_MODEL") || "anthropic/claude-sonnet-4",
      apiKey: env("OPENROUTER_API_KEY"),
      temperature: 0.4,
    };
  }
  return {
    provider: "anthropic",
    model: defaultAnthropicModel,
    apiKey: env("ANTHROPIC_API_KEY"),
    temperature: undefined,
  };
}


