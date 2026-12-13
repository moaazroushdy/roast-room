import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KIT = fs.existsSync(path.join(APP_ROOT, "..", ".claude", "skills", "roast-room"));
export const REPO_ROOT = KIT ? path.resolve(APP_ROOT, "..") : path.resolve(APP_ROOT, "..", "..");
export const BRAINS_DIR = path.join(REPO_ROOT, ".claude", "skills", "roast-room", "brains");
export const ROSTER = path.join(REPO_ROOT, ".claude", "skills", "roast-room", "roster.json");
export const AGENTS_DIR = path.join(REPO_ROOT, ".claude", "agents");
export const SESSIONS_DIR = KIT ? path.join(REPO_ROOT, "sessions") : path.join(REPO_ROOT, "projects", "founder-council", "sessions");
let cache = null;
function loadEnvFile() {
  if (cache) return cache;
  cache = {};
  const p = path.join(REPO_ROOT, ".env");
  if (fs.existsSync(p)) {
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const m = trimmed.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !(m[1] in cache)) {
        cache[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
      }
    }
  }
  return cache;
}
export function env(key) {
  if (process.env[key]) return process.env[key];
  return loadEnvFile()[key] || "";
}
export function clearEnvCache() {
  cache = null;
}
export const PROVIDER_KEYS = {
  get anthropic() { return env("ANTHROPIC_API_KEY"); },
  get openai() { return env("OPENAI_API_KEY"); },
  get gemini() { return env("GEMINI_API_KEY"); },
  get openrouter() { return env("OPENROUTER_API_KEY"); },
};
export const MAX_BUDGET_USD = Number(env("MAX_BUDGET_USD") || "0");
export const TOKEN_CAP = Number(env("TOKEN_CAP") || "0");
export const WEB_SEARCH_KEYS = {
  get tavily() { return env("TAVILY_API_KEY"); },
  get brave() { return env("BRAVE_API_KEY"); },
};
let cliChecked = null;
export function claudeCliAvailable() {
  if (cliChecked !== null) return cliChecked;
  try {
    const cmd = process.platform === "win32" ? "where" : "which";
    const r = spawnSync(cmd, ["claude"], {
      stdio: "ignore",
      shell: false,
      timeout: 3000,
    });
    cliChecked = !r.error && r.status === 0;
  } catch {
    cliChecked = false;
  }
  return cliChecked;
}
export function runnerMode() {
  const raw = (process.env.COUNCIL_RUNNER || env("COUNCIL_RUNNER") || "viewer").toLowerCase().trim();
  if (raw === "api") return "api";
  if (raw === "cli") return "cli";
  return "viewer";
}
export function providerReady(provider) {
  const p = String(provider || "").toLowerCase();
  if (p === "claude-cli") return claudeCliAvailable();
  const k = PROVIDER_KEYS[p];
  return Boolean(k && k.length > 8);
}
export function anyProviderReady() {
  if (["anthropic", "openai", "gemini", "openrouter"].some(providerReady)) return true;
  if (runnerMode() === "cli" && claudeCliAvailable()) return true;
  return false;
}


