/** Deterministic decision-optimization engine for the Roast Room.
 *
 * Consumes each seat's [low, base, high] option scores plus weights and
 * ruin risk, runs a seeded Monte Carlo over triangular distributions, and
 * produces a risk-adjusted verdict: recommended option, band, probability
 * each option wins, P10 downside, sensitivity/flip thresholds, spread,
 * confidence, and a hard ruin veto.
 *
 * Usable as a library (`runOptimization`) AND directly as a CLI on any
 * session folder (`node app/lib/optimizer.mjs sessions/<id>`), supporting
 * `council.json`, `events.json`, or `brief.md` + `round-*.md`.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadRoster, parseCard, seatIn, SEATS } from "./seats.mjs";
const BANDS = [
  [7.5, 10, "GO"],
  [6.0, 7.4, "GO WITH CONDITIONS"],
  [4.5, 5.9, "RESHAPE"],
  [0, 4.4, "DON'T DO IT"],
];
function bandFor(score) {
  if (score == null) return "RESHAPE";
  for (const [lo, hi, label] of BANDS) {
    if (score >= lo && score <= hi) return label;
  }
  return "DON'T DO IT";
}
function makeRand(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}
function triangular(rand, low, base, high) {
  const lo = Math.min(low, base, high);
  const hi = Math.max(low, base, high);
  const b = Math.max(lo, Math.min(hi, base));
  if (hi === lo) return b;
  const u = rand();
  const c = (b - lo) / (hi - lo);
  if (u < c) return lo + Math.sqrt(u * (hi - lo) * (b - lo));
  return hi - Math.sqrt((1 - u) * (hi - lo) * (hi - b));
}
function weightedAvg(seats, optionId) {
  let num = 0, den = 0;
  for (const s of seats) {
    const raw = s.scores[optionId];
    const v = typeof raw === "number" ? raw : raw?.base;
    if (typeof v === "number") { num += s.weight * v; den += s.weight; }
  }
  return den ? num / den : null;
}
export function runOptimization({ options, seats, ruinRisk = {}, iterations = 5000, seed = 42 }) {
  const rand = makeRand(seed);
  const scores = options.map((o) => {
    const avg = weightedAvg(seats, o.id);
    const parts = seats
      .filter((s) => {
        const raw = s.scores[o.id];
        return typeof (typeof raw === "number" ? raw : raw?.base) === "number";
      })
      .map((s) => {
        const raw = s.scores[o.id];
        const v = typeof raw === "number" ? raw : raw.base;
        return `${s.weight}x${v}`;
      })
      .join(" + ");
    const den = seats
      .filter((s) => {
        const raw = s.scores[o.id];
        return typeof (typeof raw === "number" ? raw : raw?.base) === "number";
      })
      .reduce((a, s) => a + s.weight, 0);
    return {
      id: o.id,
      label: o.label,
      score: avg != null ? Math.round(avg * 10) / 10 : null,
      math: den ? `(${parts}) / ${den}` : "",
    };
  });
  const wins = {};
  const samples = {};
  for (const o of options) { wins[o.id] = 0; samples[o.id] = []; }
  for (let i = 0; i < iterations; i++) {
    let bestId = null;
    let bestScore = -Infinity;
    for (const o of options) {
      let num = 0, den = 0;
      for (const s of seats) {
        const raw = s.scores[o.id];
        if (raw == null) continue;
        const d = typeof raw === "number"
          ? { low: Math.max(0, raw - 1), base: raw, high: Math.min(10, raw + 1) }
          : raw;
        const draw = triangular(rand, d.low, d.base, d.high);
        num += s.weight * draw;
        den += s.weight;
      }
      const s = den ? num / den : null;
      if (s != null) {
        samples[o.id].push(s);
        if (s > bestScore) { bestScore = s; bestId = o.id; }
      }
    }
    if (bestId) wins[bestId]++;
  }
  const probBest = {};
  const p10Downside = {};
  for (const o of options) {
    probBest[o.id] = Math.round((wins[o.id] / iterations) * 1000) / 1000;
    const sorted = [...samples[o.id]].sort((a, b) => a - b);
    p10Downside[o.id] = sorted.length ? Math.round(sorted[Math.floor(0.1 * sorted.length)] * 10) / 10 : null;
  }
  const sortedScores = [...scores].sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  const recommended = sortedScores[0]?.id || null;
  const recScore = sortedScores[0]?.score ?? null;
  const recSeatScores = seats
    .map((s) => {
      const raw = s.scores[recommended];
      return typeof raw === "number" ? raw : raw?.base;
    })
    .filter((v) => typeof v === "number");
  const spread = recSeatScores.length
    ? Math.round((Math.max(...recSeatScores) - Math.min(...recSeatScores)) * 10) / 10
    : 0;
  const confs = seats.map((s) => s.confidence).filter((c) => typeof c === "number");
  const confidence = confs.length
    ? Math.max(1, Math.min(10, Math.round((confs.reduce((a, b) => a + b, 0) / confs.length) * 2) - (spread >= 5 ? 1 : 0)))
    : Math.max(1, Math.min(10, Math.round(10 - spread * 2)));
  let band = bandFor(recScore);
  let overrideNote = "";
  let ruinVetoed = false;
  const likelySeats = seats.filter((s) => ruinRisk[s.key] === "likely").map((s) => s.key);
  if (likelySeats.length && band !== "DON'T DO IT") {
    ruinVetoed = true;
    if (band === "GO" || band === "GO WITH CONDITIONS") band = "RESHAPE";
    overrideNote = `Ruin cap: seat(s) ${likelySeats.join(", ")} flagged RUIN RISK likely; verdict capped at RESHAPE until a mitigation they endorse is added.`;
  }
  const oneWayCount = seats.filter((s) => s.door === "one-way").length;
  const isOneWay = seats.some((s) => s.key === "bezos" && s.door === "one-way") || oneWayCount > seats.length / 2;
  if (!ruinVetoed && isOneWay && spread >= 4 && band === "GO") {
    band = "GO WITH CONDITIONS";
    overrideNote = `One-way door cap: spread ${spread} >= 4 on an irreversible decision; capped at GO WITH CONDITIONS pending cheapest validation test.`;
  }
  const sensitivity = [];
  const leader = sortedScores[0];
  const runner = sortedScores[1];
  if (leader && runner && leader.score != null && runner.score != null) {
    const gap = Math.round((leader.score - runner.score) * 10) / 10;
    const totalWeight = seats.reduce((a, s) => a + (s.weight || 1), 0) || 1;
    const topWeightSeat = [...seats].sort((a, b) => (b.weight || 1) - (a.weight || 1))[0];
    const flipShift = topWeightSeat ? Math.round(((gap * totalWeight) / topWeightSeat.weight) * 10) / 10 : gap;
    sensitivity.push({
      from: leader.id,
      to: runner.id,
      leaderBase: leader.score,
      runnerBase: runner.score,
      gap,
      criticalSeat: topWeightSeat?.key || null,
      criticalShiftNeeded: flipShift,
      note: `Option ${leader.id} leads ${runner.id} by ${gap} weighted points (flips if ${topWeightSeat?.key || "top seat"} shifts by ${flipShift} pts).`,
    });
  }
  return {
    recommended,
    band,
    overrideNote,
    ruinVetoed,
    scores,
    probBest,
    p10Downside,
    sensitivity,
    spread,
    confidence,
  };
}
export function buildOptimizationInput(st, round) {
  const r = round ?? st.rounds?.at(-1) ?? 2;
  const ruinRisk = {};
  const seats = (st.seats || []).map((k) => {
    const card = st.cards?.[r]?.[k] || st.cards?.[2]?.[k] || st.cards?.[1]?.[k];
    const parsed = card?.parsed || {};
    const r2 = st.cards?.[2]?.[k]?.parsed || {};
    const r1 = st.cards?.[1]?.[k]?.parsed || {};
    const ruin = parsed.ruin || r2.ruin || r1.ruin || "none";
    ruinRisk[k] = ruin;
    const ranges = parsed.optionRanges || {};
    const scores = {};
    for (const o of st.options || []) {
      if (ranges[o.id]) scores[o.id] = ranges[o.id];
      else if (typeof parsed.optionScores?.[o.id] === "number") {
        const v = parsed.optionScores[o.id];
        scores[o.id] = { low: Math.max(0, v - 1), base: v, high: Math.min(10, v + 1) };
      }
    }
    return {
      key: k,
      weight: st.weights?.[k]?.weight || 1,
      confidence: r2.confidence ?? r1.confidence ?? null,
      door: r2.door || r1.door || "",
      scores,
    };
  });
  return { options: st.options || [], seats, ruinRisk };
}
function loadSetupFallback(dir) {
  const councilPath = path.join(dir, "council.json");
  if (fs.existsSync(councilPath)) {
    return { setup: JSON.parse(fs.readFileSync(councilPath, "utf8")), events: [] };
  }
  const eventsPath = path.join(dir, "events.json");
  if (fs.existsSync(eventsPath)) {
    const ej = JSON.parse(fs.readFileSync(eventsPath, "utf8"));
    const setup = (ej.events || []).find((e) => e.type === "setup");
    if (setup) return { setup, events: ej.events || [] };
  }
  const briefPath = path.join(dir, "brief.md");
  if (fs.existsSync(briefPath)) {
    const md = fs.readFileSync(briefPath, "utf8");
    const options = [...md.matchAll(/^-\s*([A-D]):\s*(.+)$/gm)].map((m) => ({ id: m[1], label: m[2].trim() }));
    const weights = {};
    const seats = [];
    for (const m of md.matchAll(/^\|\s*([^|\n]+?)\s*\|\s*(\d+)\s*\|\s*([^|\n]*)\|/gm)) {
      if (/^seat$/i.test(m[1].trim()) || /^-+$/.test(m[1].trim())) continue;
      const s = seatIn(m[1].trim());
      if (s) {
        seats.push(s.key);
        weights[s.key] = { weight: Number(m[2]), reason: m[3].trim() };
      }
    }
    if (options.length && seats.length) {
      return { setup: { options, weights, seats }, events: [] };
    }
  }
  throw new Error(`missing council.json, events.json, or brief.md in ${dir}`);
}
/** CLI helper: load a session folder on disk (skill, API, or legacy format) and run optimization. */
function runFromSessionFolder(sessionDir) {
  loadRoster();
  const dir = path.resolve(sessionDir);
  if (!fs.existsSync(dir)) throw new Error(`session folder not found: ${dir}`);
  const { setup, events } = loadSetupFallback(dir);
  const options = (setup.options || []).map((o, i) =>
    typeof o === "string" ? { id: "ABCD"[i], label: o } : { id: String(o.id).toUpperCase(), label: o.label || "" }
  );
  const optIds = options.map((o) => o.id);
  const weights = setup.weights || {};
  const parseRound = (md) => {
    const cards = {};
    const heads = [...md.matchAll(/^#{2,3}[ \t]+(.+)$/gm)];
    for (let i = 0; i < heads.length; i++) {
      if (/chair/i.test(heads[i][1])) continue;
      const seat = seatIn(heads[i][1]);
      if (!seat) continue;
      const start = heads[i].index + heads[i][0].length;
      const end = heads[i + 1] ? heads[i + 1].index : md.length;
      const text = md.slice(start, end).trim();
      cards[seat.key] = { text, parsed: parseCard(text, optIds) };
    }
    return cards;
  };
  const cards = { 1: {}, 2: {}, 3: {} };
  const roundsPresent = [];
  for (const n of [1, 2, 3]) {
    const rf = path.join(dir, `round-${n}.md`);
    if (fs.existsSync(rf)) {
      cards[n] = parseRound(fs.readFileSync(rf, "utf8"));
      if (Object.keys(cards[n]).length) roundsPresent.push(n);
    }
  }
  for (const ev of events) {
    if (ev.type === "seat_done" && ev.round && ev.seat && !cards[ev.round]?.[ev.seat]) {
      cards[ev.round][ev.seat] = {
        text: ev.text || "",
        parsed: ev.parsed || parseCard(ev.text || "", optIds),
      };
      if (!roundsPresent.includes(ev.round)) roundsPresent.push(ev.round);
    }
  }
  if (!roundsPresent.length) throw new Error(`no round cards found in ${dir}`);
  roundsPresent.sort((a, b) => a - b);
  const latestRound = roundsPresent.at(-1);
  const seatKeys = (setup.seats || []).map((s) => seatIn(s)?.key || s).filter((k) => SEATS.some((x) => x.key === k));
  const st = { options, seats: seatKeys, weights, cards, rounds: roundsPresent };
  return runOptimization(buildOptimizationInput(st, latestRound));
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const target = process.argv[2];
  if (!target) {
    console.error("usage: node app/lib/optimizer.mjs <session-folder>");
    process.exit(2);
  }
  const out = runFromSessionFolder(target);
  console.log(JSON.stringify(out, null, 2));
}


