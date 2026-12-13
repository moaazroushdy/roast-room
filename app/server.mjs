import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { APP_ROOT, SESSIONS_DIR, env, runnerMode, claudeCliAvailable } from "./lib/env.mjs";
import { loadRoster, BOARD } from "./lib/seats.mjs";
import { startCouncil, getSession, subscribe, listSaved, loadSaved, intervene, MODELS } from "./lib/council.mjs";
import { runOptimization } from "./lib/optimizer.mjs";
import { verifySession } from "./lib/verify_session.mjs";
import { recordOutcome, listOutcomes } from "./lib/memory.mjs";
import {
  memorySummary,
  updateProfile,
  upsertProject,
  appendMemoryEntry,
  retrieveFounderContext,
  loadMemory,
} from "./lib/founder-memory.mjs";
import {
  loadOrBuildSessionPlan,
  renderBusinessPlanHtml,
  writeSessionPlanFiles,
} from "./lib/business-plan.mjs";
import { usage } from "./lib/anthropic.mjs";
import * as watch from "./lib/watch.mjs";
const PORT = Number(process.env.PORT) || 4730;
const PUBLIC = path.join(APP_ROOT, "public");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};
let running = null;
const RUNNER = runnerMode();
watch.startWatching();
function send(res, code, body, type = "application/json", extraHeaders = {}) {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store", ...extraHeaders });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}
async function readJson(req) {
  let raw = "";
  for await (const c of req) {
    raw += c;
    if (raw.length > 2e5) throw new Error("body too large");
  }
  return raw ? JSON.parse(raw) : {};
}
function findSessionFolder(id) {
  const saved = listSaved().find((x) => x.id === id);
  if (saved) return path.dirname(saved.file);
  const candidate = path.join(SESSIONS_DIR, id);
  if (fs.existsSync(candidate)) return candidate;
  return null;
}
export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
    const p = url.pathname;
    try {
      if (p === "/api/health") {
        return send(res, 200, {
          ok: true,
          runner: RUNNER,
          cliAvailable: claudeCliAvailable(),
          uptimeSec: Math.round(process.uptime()),
          running,
          live: watch.runningId(),
        });
      }
      if (p === "/api/seats") {
        const frame = (key, sh) =>
          ["webp", "png", "jpg"].map((x) => `${key}-${sh}.${x}`).find((f) => fs.existsSync(path.join(PUBLIC, "portraits", f)));
        const seats = loadRoster().map((s) => ({
          ...s,
          portraits: Object.fromEntries(
            ["base", "open", "mid", "blink"].map((sh) => [sh, frame(s.key, sh)]).filter(([, f]) => f).map(([sh, f]) => [sh, `/portraits/${f}`])
          ),
        }));
        return send(res, 200, {
          seats,
          board: BOARD,
          models: MODELS,
          runner: RUNNER,
          hasKey: Boolean(env("ANTHROPIC_API_KEY")) || (RUNNER === "cli" && claudeCliAvailable()),
        });
      }
      if (p === "/api/usage") return send(res, 200, usage);
      // ---- Persistent Founder Memory Endpoints ----
      if (p === "/api/memory" && req.method === "GET") {
        return send(res, 200, { ok: true, ...memorySummary() });
      }
      if (p === "/api/memory/context" && req.method === "GET") {
        const q = url.searchParams.get("q") || "";
        const contextText = retrieveFounderContext(loadMemory(), q, 1800);
        return send(res, 200, { ok: true, contextText });
      }
      if (p === "/api/memory/profile" && req.method === "POST") {
        const body = await readJson(req);
        const mem = updateProfile(body);
        return send(res, 200, { ok: true, profile: mem.profile });
      }
      if (p === "/api/memory/projects" && req.method === "POST") {
        const body = await readJson(req);
        const out = upsertProject(body);
        return send(res, 200, { ok: true, ...out });
      }
      if (p === "/api/memory/append" && req.method === "POST") {
        const body = await readJson(req);
        const out = appendMemoryEntry(body);
        return send(res, 200, { ok: true, ...out });
      }
      if (p === "/api/council" && req.method === "POST") {
        if (RUNNER !== "api" && RUNNER !== "cli") {
          return send(res, 403, { error: "This room is a viewer. Run /roast-room in Claude Code (no API key needed), or set COUNCIL_RUNNER=cli or COUNCIL_RUNNER=api." });
        }
        if (running && getSession(running)?.status === "running") {
          return send(res, 409, { error: "A council is already in session. Wait for its verdict." });
        }
        const { prompt, mode } = await readJson(req);
        if (!prompt || prompt.trim().length < 10) {
          return send(res, 400, { error: "Give the council a real decision (at least a sentence)." });
        }
        const s = startCouncil(prompt.trim().slice(0, 4000), mode === "quick" ? "quick" : "full");
        running = s.id;
        return send(res, 200, { id: s.id });
      }
      const councilAction = p.match(/^\/api\/council\/([^/]+)\/(pause|resume|intervene|simulate)$/);
      if (councilAction && req.method === "POST") {
        const id = decodeURIComponent(councilAction[1]);
        const action = councilAction[2];
        if (action === "simulate") {
          const payload = await readJson(req);
          if (!Array.isArray(payload.options) || !Array.isArray(payload.seats)) {
            return send(res, 400, { error: "simulate requires options[] and seats[]" });
          }
          const result = runOptimization({
            options: payload.options,
            seats: payload.seats,
            ruinRisk: payload.ruinRisk || {},
            iterations: Math.min(10000, Number(payload.iterations) || 3000),
            seed: Number(payload.seed) || 42,
          });
          return send(res, 200, result);
        }
        const s = getSession(id);
        if (!s) return send(res, 404, { error: "active session not found" });
        if (action === "pause") { s.pause(); return send(res, 200, { status: s.status }); }
        if (action === "resume") { s.resume(); return send(res, 200, { status: s.status }); }
        if (action === "intervene") {
          const { message } = await readJson(req);
          const list = intervene(s, message);
          return send(res, 200, { ok: true, interventions: list, status: s.status });
        }
      }
      if (p.startsWith("/api/stream/")) {
        const id = decodeURIComponent(p.split("/").pop());
        const s = getSession(id) || watch.getLive(id);
        if (!s) return send(res, 404, { error: "no such session" });
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        res.write(": connected\n\n");
        const ping = setInterval(() => res.write(": ping\n\n"), 15000);
        res.on("close", () => clearInterval(ping));
        return subscribe(s, res);
      }
      if (p === "/api/sessions") {
        const saved = listSaved();
        const savedIds = new Set(saved.map((x) => x.id));
        const liveOnly = watch.listLive().filter((x) => !savedIds.has(x.id));
        const all = [...saved, ...liveOnly].sort((a, b) => (a.id < b.id ? 1 : -1));
        const apiRunning = running && getSession(running)?.status === "running" ? running : null;
        return send(res, 200, { sessions: all, running: apiRunning, live: watch.runningId(), outcomes: listOutcomes() });
      }
      const planMatch = p.match(/^\/api\/sessions\/([^/]+)\/business-plan$/);
      if (planMatch && req.method === "GET") {
        const id = decodeURIComponent(planMatch[1]);
        const dir = findSessionFolder(id);
        const liveSess = getSession(id);
        if (!dir && !liveSess?.state?.businessPlan) return send(res, 404, { error: "session not found" });
        const plan = liveSess?.state?.businessPlan || loadOrBuildSessionPlan(dir);
        if (dir) writeSessionPlanFiles(dir, plan);
        return send(res, 200, { ok: true, plan });
      }
      const planHtmlMatch = p.match(/^\/api\/sessions\/([^/]+)\/business-plan\.html$/);
      if (planHtmlMatch && req.method === "GET") {
        const id = decodeURIComponent(planHtmlMatch[1]);
        const dir = findSessionFolder(id);
        const liveSess = getSession(id);
        if (!dir && !liveSess?.state?.businessPlan) return send(res, 404, "Session not found", "text/plain");
        const plan = liveSess?.state?.businessPlan || loadOrBuildSessionPlan(dir);
        if (dir) writeSessionPlanFiles(dir, plan);
        const html = renderBusinessPlanHtml(plan);
        const safeName = String(plan.title || id).replace(/[^a-z0-9 _-]+/gi, "").trim().slice(0, 60) || "business-plan";
        const disp = url.searchParams.get("download") === "1"
          ? { "content-disposition": `attachment; filename="Roast Room - ${safeName}.html"` }
          : {};
        return send(res, 200, html, "text/html; charset=utf-8", disp);
      }
      const planActionMatch = p.match(/^\/api\/sessions\/([^/]+)\/business-plan\/action$/);
      if (planActionMatch && req.method === "POST") {
        const id = decodeURIComponent(planActionMatch[1]);
        const dir = findSessionFolder(id);
        if (!dir) return send(res, 404, { error: "session folder not found" });
        const body = await readJson(req);
        const actionId = String(body.actionId || "").trim();
        if (!actionId) return send(res, 400, { error: "actionId is required" });
        const progPath = path.join(dir, "plan-progress.json");
        let prog = {};
        try { if (fs.existsSync(progPath)) prog = JSON.parse(fs.readFileSync(progPath, "utf8")); } catch {}
        prog[actionId] = {
          completed: Boolean(body.completed),
          note: String(body.note || "").trim(),
          updatedAt: new Date().toISOString(),
        };
        const tmp = `${progPath}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(prog, null, 2) + "\n", "utf8");
        fs.renameSync(tmp, progPath);
        if (body.completed) {
          appendMemoryEntry({
            category: "evidence",
            sessionId: id,
            dedupeKey: `tweak:${id}:${actionId}`,
            text: `Completed action "${body.step || actionId}"${body.note ? ` — Result: ${body.note}` : ""}`,
            tags: ["evidence", "tiny-tweak"],
          });
        }
        return send(res, 200, { ok: true, progress: prog });
      }
      const auditMatch = p.match(/^\/api\/sessions\/([^/]+)\/audit$/);
      if (auditMatch && req.method === "GET") {
        const id = decodeURIComponent(auditMatch[1]);
        const dir = findSessionFolder(id);
        if (!dir) return send(res, 404, { error: "session folder not found" });
        return send(res, 200, verifySession(dir));
      }
      const outcomeMatch = p.match(/^\/api\/sessions\/([^/]+)\/outcome$/);
      if (outcomeMatch && req.method === "POST") {
        const id = decodeURIComponent(outcomeMatch[1]);
        const body = await readJson(req);
        const entry = recordOutcome(id, body);
        try {
          appendMemoryEntry({
            category: "evidence",
            sessionId: id,
            dedupeKey: `outcome:${id}`,
            text: `Real outcome for ${id} (Option ${entry.chosenOption}): ${entry.actualSuccess ? "Succeeded" : "Missed"}${entry.metricDelta ? ` (${entry.metricDelta})` : ""}. ${entry.notes || ""}`.trim(),
            tags: ["outcome", entry.chosenOption],
          });
        } catch {}
        return send(res, 200, { ok: true, outcome: entry });
      }
      if (p.startsWith("/api/sessions/")) {
        const id = decodeURIComponent(p.split("/").pop());
        const x = watch.getLive(id);
        const j = loadSaved(id) || (x && { id, title: x.title, mode: x.mode, status: x.status, events: x.events });
        return j ? send(res, 200, j) : send(res, 404, { error: "not found" });
      }
      const file = path.normalize(path.join(PUBLIC, p === "/" ? "index.html" : p));
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        return send(res, 404, "Not found", "text/plain");
      }
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      send(res, 500, { error: String(e.message || e) });
    }
  });
}
const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(APP_ROOT, "server.mjs").toLowerCase();
if (isMain) {
  const server = createServer();
  server.listen(PORT, "127.0.0.1", () =>
    console.log(`Roast Room on http://localhost:${PORT} (${RUNNER === "api" || RUNNER === "cli" ? `viewer + ${RUNNER} runner` : "viewer: run /roast-room in Claude Code"})`)
  );
  const shutdown = () => {
    watch.stopWatching();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}


