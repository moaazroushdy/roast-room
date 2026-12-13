import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { SEATS, byKey, parseCard, checkQuotes, loadRoster, defaultBoard, seatIn } from "./seats.mjs";
import { SESSIONS_DIR } from "./env.mjs";
import { optionScores, finalNumbers, verdictSeats, DISCLAIMER } from "./council.mjs";
import { buildBusinessPlan, writeSessionPlanFiles } from "./business-plan.mjs";
import { appendDecisionFromSession } from "./founder-memory.mjs";
const live = new Map();
const subWatchers = new Map();
const STALE_MS = 3 * 60 * 60 * 1000;
const readText = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
const readJson = (p) => { const t = readText(p); if (!t) return null; try { return JSON.parse(t); } catch { return null; } };
export const normalizeSides = (sides) => {
  if (Array.isArray(sides)) {
    return sides.map((sd) => ({ position: sd.position || "", seats: (sd.seats || []).map(seatKey).filter(Boolean) }));
  }
  if (sides && typeof sides === "object") {
    const out = [];
    for (const [position, seats] of Object.entries(sides)) {
      out.push({ position, seats: Array.isArray(seats) ? seats.map(seatKey).filter(Boolean) : [] });
    }
    return out;
  }
  return [];
};
export function seatKey(x) {
  loadRoster();
  if (x && typeof x === "object") {
    return seatKey(x.key || x.seat || x.short || x.name || "");
  }
  const t = String(x || "")
    .toLowerCase()
    .replace(/\(.*$/, "")
    .replace(/^\d+[.)\s:-]+/, "")
    .replace(/[^a-z0-9 -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return null;
  return (
    SEATS.find((s) => t === s.key || t === s.short.toLowerCase() || t === s.name.toLowerCase())?.key ||
    seatIn(t)?.key ||
    null
  );
}
/** Splits a round markdown file into seat cards without truncating on internal
 * `### WHY` / `### Conditions` subheadings inside a card. */
export function splitCards(md) {
  const heads = [...md.matchAll(/^#{2,3}[ \t]+(.+)$/gm)];
  const boundaries = heads.filter((h) => /\bchair\b/i.test(h[1]) || seatKey(h[1]));
  const seatHeads = boundaries.filter((h) => !/\bchair\b/i.test(h[1]) && seatKey(h[1]));
  if (seatHeads.length) {
    return seatHeads
      .map((h) => {
        const next = boundaries.find((n) => n.index > h.index);
        const text = md
          .slice(h.index + h[0].length, next ? next.index : md.length)
          .replace(/(\n\s*(-{3,}|\*{3,}))+\s*$/g, "")
          .trim();
        return { key: seatKey(h[1]), text };
      })
      .filter((c) => c.text);
  }
  const body = md.split(/^#{1,4}[^\n]*\bchair\b[^\n]*$/im)[0];
  const marks = [...body.matchAll(/^\**SEAT\**[ \t]*:[ \t]*(.+)$/gim)];
  return marks
    .map((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].index : body.length;
      const text = body
        .slice(m.index, end)
        .replace(/(\n\s*(#{1,4} [^\n]*|-{3,}|\*{3,}))+\s*$/g, "")
        .trim();
      return { key: seatKey(m[1]), text };
    })
    .filter((c) => c.key);
}
function appendEvent(x, ev) {
  try {
    fs.appendFileSync(path.join(x.dir, "events.jsonl"), `${JSON.stringify(ev)}\n`);
  } catch {}
}
function emit(x, type, data = {}) {
  const ev = { type, t: Date.now() - x.started, ...data };
  x.events.push(ev);
  appendEvent(x, ev);
  const line = `data: ${JSON.stringify(ev)}\n\n`;
  for (const res of x.subs) res.write(line);
}
export async function atomicJson(target, data) {
  const tmp = `${target}.tmp`;
  await fsPromises.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fsPromises.rename(tmp, target);
}
export function atomicJsonSync(target, data) {
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, target);
}
function closeSubWatcher(name) {
  const w = subWatchers.get(name);
  if (w) {
    try { w.close(); } catch {}
    subWatchers.delete(name);
  }
}
function finish(x, status) {
  x.status = status;
  if (status === "done") {
    try {
      atomicJsonSync(path.join(x.dir, "events.json"), {
        id: x.id,
        prompt: x.st?.decision || x.title || x.id,
        mode: x.mode,
        status: "done",
        title: x.title || x.id,
        events: x.events,
      });
    } catch {}
  }
  for (const res of x.subs) res.write(`data: ${JSON.stringify({ type: "end" })}\n\n`);
  x.subs.clear();
  closeSubWatcher(x.id);
}
function parseBriefFallback(dir) {
  const md = readText(path.join(dir, "brief.md")) || "";
  const title = (md.match(/^#\s+(?:Brief:\s*)?(.+)$/im) || [])[1]?.trim() || "";
  const decision = (md.match(/\*\*The decision:\*\*\s*([^\n]+)/i) || md.match(/^Asked:\s*([^\n]+)/im) || [])[1]?.trim() || "";
  const options = [...md.matchAll(/^-\s*([A-D]):\s*(.+)$/gm)].map((m) => ({ id: m[1], label: m[2].trim() }));
  return { title, decision, brief: md.slice(0, 600), options };
}
function normalizeSetup(c, dir) {
  loadRoster();
  const fb = dir ? parseBriefFallback(dir) : { title: "", decision: "", brief: "", options: [] };
  let options = (c.options || []).map((o, i) =>
    typeof o === "string"
      ? { id: "ABCD"[i], label: o }
      : { id: String(o.id || "ABCD"[i]).toUpperCase(), label: o.label || o.text || "" }
  );
  if (!options.length && fb.options.length) options = fb.options;
  if (!options.length) {
    options = [
      { id: "A", label: "Proceed as proposed" },
      { id: "B", label: "Pilot / revised pricing" },
      { id: "C", label: "Hold / keep current approach" },
    ];
  }
  const weights = Object.fromEntries(SEATS.map((s) => [s.key, { weight: 1, reason: "" }]));
  const wl = Array.isArray(c.weights)
    ? c.weights
    : Object.entries(c.weights || {}).map(([seat, w]) => (typeof w === "number" ? { seat, weight: w } : { seat, ...w }));
  for (const w of wl) {
    const k = seatKey(w.seat);
    if (k) weights[k] = { weight: Math.max(1, Math.min(3, Number(w.weight) || 1)), reason: w.reason || "" };
  }
  // Support council.json where `seats` is an array of { key, weight, reason } objects
  if (Array.isArray(c.seats)) {
    for (const item of c.seats) {
      if (item && typeof item === "object") {
        const k = seatKey(item);
        if (k && item.weight) {
          weights[k] = { weight: Math.max(1, Math.min(3, Number(item.weight) || 1)), reason: item.reason || "" };
        }
      }
    }
  }
  const seats = (c.seats || []).map(seatKey).filter(Boolean);
  const mode = c.mode === "quick" ? "quick" : "full";
  return {
    title: c.title || fb.title || "Roast Room",
    decision: c.decision || fb.decision || "",
    brief: c.brief && c.brief !== "brief.md" ? c.brief : fb.brief,
    mode,
    options,
    assumptions: c.assumptions || [],
    weights,
    seats: seats.length ? [...new Set(seats)] : defaultBoard(),
  };
}
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return Date.now(); } };
function startRound(x, r, label, at) {
  const st = x.st;
  if (!st.rounds.includes(r)) st.rounds.push(r);
  x.round = r;
  emit(x, "phase", { phase: `round${r}`, label, at });
  emit(x, "round_start", { round: r, at });
  for (const k of st.seats) emit(x, "seat_start", { round: r, seat: k });
}
function collectRoundMarkdown(dir, r) {
  const chunks = [];
  const main = readText(path.join(dir, `round-${r}.md`));
  if (main) chunks.push(main);
  try {
    const prefix = `round-${r}-`;
    for (const f of fs.readdirSync(dir).sort()) {
      if (f.startsWith(prefix) && f.endsWith(".md")) {
        const extra = readText(path.join(dir, f));
        if (extra) chunks.push(extra);
      }
    }
  } catch {}
  return chunks.join("\n\n");
}
function readRound(x, r, force) {
  const st = x.st;
  const md = collectRoundMarkdown(x.dir, r);
  if (!md) return false;
  for (const c of splitCards(md)) {
    if (!c.key) continue;
    if (!st.seats.includes(c.key)) st.seats.push(c.key);
    if (st.cards[r][c.key]) continue;
    const parsed = parseCard(c.text, st.options.map((o) => o.id));
    const quotes = checkQuotes(c.key, c.text);
    st.cards[r][c.key] = { text: c.text, parsed, quotes };
    emit(x, "seat_done", { round: r, seat: c.key, text: c.text, parsed, quotes, name: byKey[c.key]?.name || c.key });
  }
  const have = st.seats.filter((k) => st.cards[r][k]).length;
  if (have === st.seats.length || (force && have > 0)) {
    st.scores[r] = optionScores(st, r);
    emit(x, "round_done", { round: r, scores: st.scores[r] });
    return true;
  }
  return false;
}
function parseVerdictMarkdownFallback(md) {
  if (!md) return null;
  const headerM = md.match(/##\s*Verdict:\s*([^\n(]+?)(?:\s*\(?Option\s*([A-D])[^)]*\)?)?$/im);
  const callM = md.match(/\*\*The call:\*\*\s*([^\n]+)/i);
  const testM = md.match(/\*\*Cheapest test:\*\*\s*([^\n]+)/i);
  const killM = md.match(/\*\*Kill criteria:\*\*\s*([^\n]+)/i);
  const revM = md.match(/\*\*Revisit:\*\*\s*([^\n]+)/i);
  return {
    label: headerM?.[1]?.trim() || "GO WITH CONDITIONS",
    recommended: headerM?.[2]?.trim() || "",
    call: callM?.[1]?.trim() || "See verdict.md for full details.",
    why: [],
    fights: [],
    minority: { seat: "", quote: "", would_have_to_be_true: "" },
    amendments: [],
    conditions: [],
    next_steps: [],
    cheapest_test: testM?.[1]?.trim() || "",
    kill_criteria: killM?.[1]?.trim() || "",
    revisit: revM?.[1]?.trim() || "",
  };
}
function sync(x) {
  const f = (n) => path.join(x.dir, n);
  const has = (n) => fs.existsSync(f(n));
  const st = x.st;
  if (x.step === "setup") {
    const c = readJson(f("council.json"));
    if (!c) return;
    Object.assign(st, normalizeSetup(c, x.dir));
    x.title = st.title;
    x.mode = st.mode;
    emit(x, "phase", { phase: "setup", label: "The Chair is reading your question", at: mtime(f("council.json")) });
    emit(x, "setup", {
      title: st.title,
      decision: st.decision,
      brief: st.brief,
      options: st.options,
      assumptions: st.assumptions,
      weights: st.weights,
      seats: st.seats,
      mode: st.mode,
    });
    startRound(x, 1, "Round 1: opening positions", mtime(f("council.json")));
    x.step = "r1";
  }
  if (x.step === "r1") {
    const laterExists = has("cruxes.json") || has("round-2.md") || has("draft.json") || has("verdict.json") || has("verdict.md");
    if (!readRound(x, 1, laterExists)) return;
    emit(x, "phase", { phase: "cruxes", label: "The Chair is finding the fault lines", at: mtime(f("round-1.md")) });
    x.step = "cruxes";
  }
  if (x.step === "cruxes") {
    const c = readJson(f("cruxes.json"));
    if (c) {
      const cruxes = (c.cruxes || []).map((q) => ({ question: q.question || "", sides: normalizeSides(q.sides) }));
      emit(x, "cruxes", { cruxes, unanimous: Boolean(c.unanimous), note: c.note || "", pressure: {} });
      startRound(x, 2, "Round 2: the debate", mtime(f("cruxes.json")));
      x.step = "r2";
    } else if (has("round-2.md") || has("draft.json") || has("verdict.json") || has("verdict.md")) {
      emit(x, "cruxes", { cruxes: [], unanimous: false, note: "Advancing to Round 2 debate.", pressure: {} });
      startRound(x, 2, "Round 2: the debate", Date.now());
      x.step = "r2";
    } else {
      return;
    }
  }
  if (x.step === "r2") {
    readRound(x, 1, false);
    const laterExists = has("draft.json") || has("round-3.md") || has("verdict.json") || (has("verdict.md") && Date.now() - mtime(f("verdict.md")) > 15000);
    if (!readRound(x, 2, laterExists)) return;
    emit(x, "phase", { phase: "draft", label: "The Chair is weighing the debate", at: mtime(f("round-2.md")) });
    x.step = "draft";
  }
  if (x.step === "draft") {
    const d = readJson(f("draft.json"));
    if (d) {
      st.draft = {
        option: d.option || "",
        label: d.label || "",
        recommendation: d.recommendation || "",
        conditions: d.conditions || [],
        next_steps: d.next_steps || [],
        cheapest_test: d.cheapest_test || "",
        kill_criteria: d.kill_criteria || "",
      };
      emit(x, "draft", { draft: st.draft });
      startRound(x, 3, "Round 3: the vote", mtime(f("draft.json")));
      x.step = "r3";
    } else if (has("round-3.md")) {
      st.draft = { option: "", label: "GO WITH CONDITIONS", recommendation: "Draft resolution up for vote.", conditions: [], next_steps: [], cheapest_test: "", kill_criteria: "" };
      emit(x, "draft", { draft: st.draft });
      startRound(x, 3, "Round 3: the vote", mtime(f("round-3.md")));
      x.step = "r3";
    } else if (has("verdict.json") || has("verdict.md")) {
      emit(x, "phase", { phase: "skip3", label: "Quick mode: the vote round is skipped", at: mtime(f("round-2.md")) });
      x.step = "verdict";
    } else {
      return;
    }
  }
  if (x.step === "r3") {
    const laterExists = has("verdict.json") || (has("verdict.md") && Date.now() - mtime(f("verdict.md")) > 15000);
    if (!readRound(x, 3, laterExists)) return;
    emit(x, "phase", { phase: "verdict", label: "The Chair is writing the verdict", at: mtime(f("round-3.md")) });
    x.step = "verdict";
  }
  if (x.step === "verdict") {
    for (const r of [1, 2, 3]) if (has(`round-${r}.md`)) readRound(x, r, false);
    const vj = readJson(f("verdict.json"));
    // Prefer explicit verdict.json; fall back to verdict.md only after 15s settle window
    const vmdReady = has("verdict.md") && Date.now() - mtime(f("verdict.md")) > 15000;
    const v = vj || (vmdReady ? parseVerdictMarkdownFallback(readText(f("verdict.md"))) : null);
    if (!v) return;
    const { last, finalScores, recommended, spreadF, confidence, support, votes, optimization } = finalNumbers(st);
    const opt = optimization || {};
    const verdict = {
      label: v.label || opt.band || "RESHAPE",
      call: v.call || "",
      override_note: v.override_note || opt.overrideNote || "",
      why: v.why || [],
      fights: v.fights || [],
      minority: v.minority || { seat: "", quote: "", would_have_to_be_true: "" },
      amendments: v.amendments || [],
      conditions: v.conditions || [],
      next_steps: (v.next_steps || []).map((n) => (typeof n === "string" ? { when: "", action: n } : n)),
      cheapest_test: v.cheapest_test || "",
      kill_criteria: v.kill_criteria || "",
      revisit: v.revisit || "",
      recommended: v.recommended || recommended,
      scores: finalScores,
      spread: spreadF,
      confidence,
      support,
      votes,
      optimization: opt.probBest
        ? {
            probBest: opt.probBest,
            p10Downside: opt.p10Downside,
            sensitivity: opt.sensitivity,
            ruinVetoed: opt.ruinVetoed,
          }
        : undefined,
      disclaimer: DISCLAIMER,
    };
    emit(x, "verdict", { verdict, seats: verdictSeats(st, last) });
    try {
      const customPlan = readJson(f("business-plan.json"));
      const plan = buildBusinessPlan({ st, verdict, aiPlan: customPlan, sessionId: x.id });
      writeSessionPlanFiles(x.dir, plan);
      emit(x, "business_plan", { plan });
    } catch {}
    try {
      appendDecisionFromSession({
        sessionId: x.id,
        title: st.title,
        decision: st.decision,
        label: verdict.label,
        recommended: verdict.recommended,
        call: verdict.call,
      });
    } catch {}
    x.step = "done";
    finish(x, "done");
  }
}
function lastTouched(dir) {
  try {
    return Math.max(...fs.readdirSync(dir).map((n) => fs.statSync(path.join(dir, n)).mtimeMs));
  } catch {
    return 0;
  }
}
function watchSubdir(name) {
  if (subWatchers.has(name)) return;
  const dir = path.join(SESSIONS_DIR, name);
  try {
    let timer = null;
    const w = fs.watch(dir, (_eventType, filename) => {
      if (filename && filename.endsWith(".tmp")) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (live.has(name) || fs.existsSync(path.join(dir, "council.json"))) {
          load(name);
        }
      }, 80);
    });
    w.unref?.();
    subWatchers.set(name, w);
  } catch {}
}
function load(name) {
  const dir = path.join(SESSIONS_DIR, name);
  let x = live.get(name);
  if (!x) {
    x = {
      id: name,
      dir,
      events: [],
      subs: new Set(),
      status: "running",
      started: Date.now(),
      step: "setup",
      title: "",
      mode: "full",
      st: { cards: { 1: {}, 2: {}, 3: {} }, scores: {}, rounds: [] },
    };
    live.set(name, x);
  }
  if (x.status === "running") {
    watchSubdir(name);
    sync(x);
    if (x.status === "running" && Date.now() - lastTouched(dir) > STALE_MS) finish(x, "stopped");
  }
  return x;
}
function skillFolders() {
  if (!fs.existsSync(SESSIONS_DIR)) return [];
  return fs.readdirSync(SESSIONS_DIR).filter((d) => {
    const dir = path.join(SESSIONS_DIR, d);
    try {
      if (!fs.statSync(dir).isDirectory()) return false;
    } catch { return false; }
    return fs.existsSync(path.join(dir, "council.json")) && !fs.existsSync(path.join(dir, "events.json"));
  });
}
let watcher = null;
let sweepTimer = null;
export function scan() {
  if (!fs.existsSync(SESSIONS_DIR)) return;
  for (const name of fs.readdirSync(SESSIONS_DIR)) {
    const full = path.join(SESSIONS_DIR, name);
    try {
      if (fs.statSync(full).isDirectory() && !fs.existsSync(path.join(full, "events.json"))) {
        watchSubdir(name);
      }
    } catch {}
  }
  for (const name of skillFolders()) load(name);
}
export function getLive(id) {
  return skillFolders().includes(id) ? load(id) : live.get(id) || null;
}
export function runningId() {
  const r = [...live.values()]
    .filter((x) => x.status === "running" && x.events.length)
    .sort((a, b) => (a.id < b.id ? 1 : -1));
  return r[0]?.id || null;
}
export function listLive() {
  return skillFolders().map((n) => {
    const x = load(n);
    return { id: x.id, title: x.title || n, prompt: "", mode: x.mode, status: x.status, source: "claude-code" };
  });
}
export function startWatching() {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  scan();
  if (watcher) watcher.close();
  clearTimeout(sweepTimer);
  try {
    let rootTimer = null;
    watcher = fs.watch(SESSIONS_DIR, { recursive: false }, (_eventType, filename) => {
      if (filename && filename.endsWith(".tmp")) return;
      clearTimeout(rootTimer);
      rootTimer = setTimeout(() => scan(), 80);
    });
    watcher.unref?.();
  } catch {}
  const sweep = () => {
    scan();
    sweepTimer = setTimeout(sweep, 3000);
    sweepTimer.unref?.();
  };
  sweepTimer = setTimeout(sweep, 3000);
  sweepTimer.unref?.();
}
export function stopWatching() {
  if (watcher) {
    watcher.close();
    watcher = null;
  }
  clearTimeout(sweepTimer);
  sweepTimer = null;
  for (const name of [...subWatchers.keys()]) closeSubWatcher(name);
}


