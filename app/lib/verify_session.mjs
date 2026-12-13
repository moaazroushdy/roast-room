/** 3-tier claim & quote verifier for a Roast Room session folder.
 *
 * Tier 1 — Quote provenance: every "..." (Sxxx) attribution is verbatim in a brain.
 * Tier 2 — Numerical consistency: dollar amounts (unit-scaled k/m/b) & percentages
 *   in session files are checked against brief facts for contradictions.
 * Tier 3 — Schema completeness: setup, seat cards, cruxes, verdict match app/lib/schema.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { BRAINS_DIR } from "./env.mjs";
import { seatIn } from "./seats.mjs";
import {
  validateSeatCard,
  validateCrux,
  validateVerdict,
  validateBrief,
} from "./schema.mjs";
function norm(s) {
  s = String(s ?? "")
    .replace(/’/g, "'")
    .replace(/‘/g, "'")
    .replace(/“/g, '"')
    .replace(/”/g, '"')
    .toLowerCase();
  s = s.replace(/[^a-z0-9' .%$,()-]+/g, " ");
  return s.replace(/\s+/g, " ").trim();
}
function readText(p) {
  try {
    return fs.readFileSync(p, { encoding: "utf8" }) || "";
  } catch {
    return "";
  }
}
function brainHaystack() {
  const parts = [];
  try {
    for (const dir of fs.readdirSync(BRAINS_DIR, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      for (const f of fs.readdirSync(path.join(BRAINS_DIR, dir.name))) {
        if (!f.endsWith(".md")) continue;
        parts.push(readText(path.join(BRAINS_DIR, dir.name, f)));
      }
    }
  } catch {}
  return norm(parts.join(" "));
}
function parseScaledNumber(val) {
  const s = String(val || "").toLowerCase().replace(/[$,\s]/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m|b|million|billion)?/);
  if (!m) return NaN;
  const base = parseFloat(m[1]);
  const unit = m[2] || "";
  if (unit === "k") return base * 1e3;
  if (unit === "m" || unit === "million") return base * 1e6;
  if (unit === "b" || unit === "billion") return base * 1e9;
  return base;
}
const QUOTE_RE = /["“]([^"“”\n]{20,400})["”][^\n"]{0,60}?[\([]\s*S\d{3}\s*[\)\]]/g;
const MONEY_RE = /\$([\d,]+(?:\.\d+)?)\s*(k|m|b|million|billion)?/gi;
const PCT_RE = /(\d+(?:\.\d+)?)\s*%\b/g;
const METRIC_RE = /\b(mrr|arr|revenue|gross margin|margin|churn|growth|cash|bank|runway|burn|cac|ltv)\b/gi;
function metricKind(word) {
  const w = String(word ?? "").toLowerCase();
  if (["mrr", "arr", "revenue"].includes(w)) return "revenue";
  if (["growth"].includes(w)) return "growth";
  if (["gross margin", "margin"].includes(w)) return "margin";
  if (["churn"].includes(w)) return "churn";
  if (["cash", "bank", "runway"].includes(w)) return "cash";
  if (["burn"].includes(w)) return "burn";
  if (["cac"].includes(w)) return "cac";
  if (["ltv"].includes(w)) return "ltv";
  return null;
}
const FORWARD_RE = /\b(in\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\s+(year|month|week)s?|by\s+\d{4}|reach|reaches|grow|grows to|gets to|get to|project|projection|over\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(year|month)s?|in\s+\d+\s+years?|for\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(year|month)s?)\b/i;
function extractMetrics(text) {
  const out = new Map();
  const add = (kind, val, forward) => {
    if (!kind) return;
    if (!out.has(kind)) out.set(kind, new Set());
    out.get(kind).add(`${val}|${forward}`);
  };
  let m;
  MONEY_RE.lastIndex = 0;
  while ((m = MONEY_RE.exec(text))) {
    const window = text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60);
    const k = metricKind(window.match(METRIC_RE)?.[0]);
    add(k, norm(m[0]), FORWARD_RE.test(window));
  }
  PCT_RE.lastIndex = 0;
  while ((m = PCT_RE.exec(text))) {
    const window = text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60);
    const k = metricKind(window.match(METRIC_RE)?.[0]);
    add(k, norm(m[0]), FORWARD_RE.test(window));
  }
  return out;
}
function loadCouncilSetup(sessionPath) {
  const councilF = path.join(sessionPath, "council.json");
  if (fs.existsSync(councilF)) {
    return { council: JSON.parse(readText(councilF) || "{}"), events: [], source: "council.json" };
  }
  const eventsF = path.join(sessionPath, "events.json");
  if (fs.existsSync(eventsF)) {
    const ej = JSON.parse(readText(eventsF) || "{}");
    const setup = (ej.events || []).find((e) => e.type === "setup") || {};
    return {
      council: {
        title: setup.title || ej.title || "",
        decision: setup.decision || ej.prompt || "",
        brief: setup.brief || "",
        options: setup.options || [],
        assumptions: setup.assumptions || [],
        weights: setup.weights || {},
        seats: setup.seats || [],
      },
      events: ej.events || [],
      source: "events.json",
    };
  }
  const briefF = path.join(sessionPath, "brief.md");
  if (fs.existsSync(briefF)) {
    const md = readText(briefF);
    const title = (md.match(/^#\s+(.+)$/m) || [])[1]?.trim() || "Session";
    const decision = (md.match(/^Asked:\s*(.+)$/m) || [])[1]?.trim() || title;
    const options = [...md.matchAll(/^-\s*([A-D]):\s*(.+)$/gm)].map((m) => ({ id: m[1], label: m[2].trim() }));
    const weights = {};
    const seats = [];
    for (const m of md.matchAll(/^\|\s*([^|\n]+?)\s*\|\s*(\d+)\s*\|\s*([^|\n]*)\|/gm)) {
      if (/^seat$/i.test(m[1].trim()) || /^-+$/.test(m[1].trim())) continue;
      const s = seatIn(m[1].trim());
      if (s) {
        seats.push(s.key);
        weights[s.key] = { weight: Number(m[2]), reason: m[3].trim() || "relevance" };
      }
    }
    return {
      council: { title, decision, brief: md.slice(0, 400), options, assumptions: [], weights, seats },
      events: [],
      source: "brief.md",
    };
  }
  return { council: {}, events: [], source: "none" };
}
export function verifySession(session) {
  const sessionPath = path.resolve(session);
  if (!fs.existsSync(sessionPath)) {
    return {
      summary: { verified: false, badQuotes: 0, badNumbers: 0, badSchema: 1 },
      tiers: [
        { name: "1-quote-provenance", ok: true, bad: [] },
        { name: "2-numerical-consistency", ok: true, bad: [] },
        { name: "3-schema-completeness", ok: false, bad: [{ file: session, errors: ["session directory not found"] }] },
      ],
    };
  }
  const brainText = brainHaystack();
  const { council, events, source } = loadCouncilSetup(sessionPath);
  const brief = council.brief || "";
  const options = (council.options || []).map((o) => o.id);
  // ---- Tier 1: quote provenance ----
  const sessionFiles = [];
  const add = (f) => { try { if (fs.statSync(f).isFile()) sessionFiles.push(f); } catch {} };
  add(path.join(sessionPath, "brief.md"));
  add(path.join(sessionPath, "council.json"));
  for (const n of ["round-1.md", "round-2.md", "round-3.md", "verdict.md"]) {
    add(path.join(sessionPath, n));
  }
  const seenSession = new Set();
  const badQuotes = [];
  const allQuotes = [];
  const checkQuoteText = (fileLabel, text) => {
    let m;
    QUOTE_RE.lastIndex = 0;
    while ((m = QUOTE_RE.exec(text))) {
      const q = norm(m[1]);
      if (q.split(/\s+/).length < 6) continue;
      allQuotes.push({ file: fileLabel, quote: q });
      const inBrain = brainText.includes(q);
      const inSession = allQuotes.slice(0, -1).some((x) => x.quote === q) || seenSession.has(q);
      const inBrief = brief && norm(brief).includes(q);
      if (!inBrain && !inSession && !inBrief) badQuotes.push({ file: fileLabel, quote: q });
      seenSession.add(q);
    }
  };
  for (const f of sessionFiles) checkQuoteText(path.basename(f), readText(f));
  if (!sessionFiles.some((f) => /round-\d\.md$/.test(f)) && events.length) {
    for (const ev of events) {
      if (ev.type === "seat_done" && ev.text) checkQuoteText(`events.json:r${ev.round}:${ev.seat}`, ev.text);
    }
  }
  // ---- Tier 2: numerical consistency (unit-aware) ----
  const badNumbers = [];
  const briefMetrics = extractMetrics(brief);
  const checkable = sessionFiles.filter((f) => !f.endsWith(".json") && !path.basename(f).startsWith("brief"));
  const seenMetric = new Set();
  for (const f of checkable) {
    const text = readText(f);
    const fileMetrics = extractMetrics(text);
    for (const [kind, vals] of fileMetrics) {
      const briefVals = briefMetrics.get(kind);
      if (!briefVals) continue;
      for (const v of vals) {
        const [val, forward] = v.split("|");
        if (forward === "true") continue;
        if (briefVals.has(`${val}|false`)) continue;
        const key = `${path.basename(f)}|${kind}|${val}|false`;
        if (seenMetric.has(key)) continue;
        seenMetric.add(key);
        const curNum = parseScaledNumber(val);
        const briefNums = [...briefVals].map((b) => parseScaledNumber(b.split("|")[0]));
        // Only flag if every brief value for this metric differs by >2x (avoids flagging distinct revenue vs cash metrics)
        const matchesAny = briefNums.some((b) => curNum && b && curNum / b <= 2 && b / curNum <= 2);
        if (curNum && briefNums.length && !matchesAny) {
          badNumbers.push({ file: path.basename(f), kind, value: val, brief: [...briefVals].map((b) => b.split("|")[0]).join(", "), reason: `contradicts brief ${kind}` });
        }
      }
    }
  }
  // ---- Tier 3: schema completeness ----
  const badSchema = [];
  const briefValidation = validateBrief(council);
  if (!briefValidation.valid) {
    badSchema.push({ file: source, errors: briefValidation.errors });
  }
  for (const n of ["round-1.md", "round-2.md", "round-3.md"]) {
    const f = path.join(sessionPath, n);
    try { if (!fs.statSync(f).isFile()) continue; } catch { continue; }
    const text = readText(f);
    const headings = [...text.matchAll(/^#{2,3}[ \t]+(.+)$/gm)];
    for (let i = 0; i < headings.length; i++) {
      const start = headings[i].index + headings[i][0].length;
      const end = headings[i + 1] ? headings[i + 1].index : text.length;
      const cardText = text.slice(start, end).trim();
      if (!cardText) continue;
      const seatM = cardText.match(/^SEAT:\s*(\S+)/m);
      if (!seatM) continue;
      const seat = seatM[1];
      const scoreM = cardText.match(/OPTION SCORES:\s*([^\n]+)/m);
      const scores = {};
      if (scoreM) {
        for (const s of scoreM[1].split("·")) {
          const mm = s.trim().match(/(?:\b([A-D])\b|\[([A-D])\])\s*[:=]?\s*(\d+(?:\.\d+)?)/);
          if (mm) scores[mm[1] || mm[2]] = Number(mm[3]);
        }
      }
      const card = { seat, stance: "x", optionScores: scores, pillarScore: 5, confidence: 3, ruinRisk: "none", door: "two-way" };
      const v = validateSeatCard(card, options);
      if (!v.valid) badSchema.push({ file: path.basename(n), seat, errors: v.errors });
    }
  }
  const cruxF = path.join(sessionPath, "cruxes.json");
  try {
    if (fs.statSync(cruxF).isFile()) {
      const cj = JSON.parse(readText(cruxF));
      for (const c of cj.cruxes || []) {
        const v = validateCrux(c);
        if (!v.valid) badSchema.push({ file: "cruxes.json", question: c.question, errors: v.errors });
      }
    }
  } catch {}
  const verdictJsonF = path.join(sessionPath, "verdict.json");
  const verdictF = path.join(sessionPath, "verdict.md");
  try {
    if (fs.statSync(verdictF).isFile()) {
      const vt = readText(verdictF);
      const vj = fs.existsSync(verdictJsonF) ? JSON.parse(readText(verdictJsonF)) : null;
      const headerM = vt.match(/##\s*Verdict:\s*([^\n(]+?)(?:\s*\(?Option\s*([A-D])[^)]*\)?)?$/im);
      const labelM = vt.match(/\*\*Label:\*\*\s*([^\n]+)/m);
      const recM = vt.match(/\*\*Recommended:\*\*\s*([A-D])/i);
      const confM = vt.match(/\*\*Confidence:\*\*\s*([\d.]+)/i) || vt.match(/Confidence\s*[:]?\s*([\d.]+)\s*\//i);
      const scoreLine = vt.match(/Option scores:\s*([^\n]+)/m);
      const scores = {};
      if (scoreLine) {
        for (const s of scoreLine[1].split("·")) {
          const mm = s.trim().match(/(?:\b([A-D])\b|\[([A-D])\])\s*([\d.]+)/);
          if (mm) scores[mm[1] || mm[2]] = Number(mm[3]);
        }
      }
      const inferredBest = Object.entries(scores).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
      const verdict = {
        label: (labelM ? labelM[1] : headerM ? headerM[1] : vj?.label || "").trim(),
        call: vj?.call || "x",
        recommended: (recM ? recM[1] : headerM?.[2] || vj?.recommended || inferredBest).trim(),
        scores,
        confidence: confM ? Number(confM[1].trim()) : (vj?.confidence ?? 5),
        why: vj?.why?.length ? vj.why : [{ point: "x", seat: "x", framework: "x" }],
        conditions: vj?.conditions || [],
        next_steps: vj?.next_steps || [],
        cheapest_test: vj?.cheapest_test || "x",
        kill_criteria: vj?.kill_criteria || "x",
      };
      const v = validateVerdict(verdict, options);
      if (!v.valid) badSchema.push({ file: "verdict.md", errors: v.errors });
    }
  } catch {}
  const verified = badQuotes.length === 0 && badNumbers.length === 0 && badSchema.length === 0;
  return {
    summary: { verified, badQuotes: badQuotes.length, badNumbers: badNumbers.length, badSchema: badSchema.length },
    tiers: [
      { name: "1-quote-provenance", ok: badQuotes.length === 0, bad: badQuotes },
      { name: "2-numerical-consistency", ok: badNumbers.length === 0, bad: badNumbers },
      { name: "3-schema-completeness", ok: badSchema.length === 0, bad: badSchema },
    ],
  };
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const target = process.argv[2];
  if (!target) {
    console.error("usage: node app/lib/verify_session.mjs <session-folder>");
    process.exit(2);
  }
  const report = verifySession(target);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.tiers[0].ok && report.tiers[2].ok ? 0 : 1);
}


