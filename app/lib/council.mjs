import fs from "node:fs";
import path from "node:path";
import {
  SEATS,
  BOARD,
  byKey,
  systemFor,
  parseCard,
  checkQuotes,
  defaultBoard,
  loadRoster,
} from "./seats.mjs";
import * as ai from "./anthropic.mjs";
import { S } from "./anthropic.mjs";
import { SESSIONS_DIR, env, anyProviderReady, runnerMode, claudeCliAvailable } from "./env.mjs";
import { round1Prompt, round2Prompt, round3Prompt } from "./seat-cards.mjs";
import { runOptimization, buildOptimizationInput } from "./optimizer.mjs";
import { verifySession } from "./verify_session.mjs";
import { searchMarketEvidence } from "./tools.mjs";
import { chat as providerChat, seatProvider, checkBudget } from "./providers.mjs";
import { markSeatStarted, markSeatDone } from "./session-state.mjs";
import { loadMemory, retrieveFounderContext, appendDecisionFromSession } from "./founder-memory.mjs";
import { buildBusinessPlan, writeSessionPlanFiles } from "./business-plan.mjs";
import { routeSeats, validateChairVerdict, forcedRanking } from "./decision-engine.mjs";
import { buildGtmArtifact } from "./marketing-output.mjs";
export const MODELS = {
  seat: process.env.SEAT_MODEL || env("SEAT_MODEL") || "claude-sonnet-4-6",
  chair: process.env.CHAIR_MODEL || env("CHAIR_MODEL") || "claude-opus-4-6",
};
const chairSystem = (st) => {
  const seats = st.board.map((k) => byKey[k]).filter(Boolean);
  return `You are the Chair of a Roast Room council: ${seats.length} simulated advisors built from the public work of ${seats.map((x) => `${x.name} (${x.pillar.toLowerCase()})`).join(", ")}.
You never argue a side and never add your own pillar. You run the room, keep score, and write in plain English: short sentences, no em dashes, no hype, no tee-ups like "here's the thing", no filler. Seat keys (for key fields only): ${seats.map((x) => x.key).join(", ")}. Whenever you write a seat's name in prose or in a seat field, use its display name: ${seats.map((x) => x.short).join(", ")}.`;
};
export const DISCLAIMER =
  "Simulated advisors built from each person's public work. They are not the people and do not speak for them.";
async function chairJson({ system, prompt, schema, maxTokens = 4000 }) {
  if (runnerMode() === "cli" && claudeCliAvailable() && !env("ANTHROPIC_API_KEY")) {
    const handle = providerChat({ provider: "claude-cli", apiKey: "cli", model: "opus" });
    const reqFields = Array.isArray(schema?.required) ? schema.required.join(", ") : "";
    const raw = await handle.chat(
      [{
        role: "user",
        content: `${prompt}\n\nReturn ONLY valid JSON matching this schema (required top-level keys: ${reqFields}). No markdown code fences, no prose outside JSON:\n${JSON.stringify(schema)}`,
      }],
      {
        system,
        maxTokens,
        onUsage: (u) => {
          ai.usage.input += u.input_tokens || 0;
          ai.usage.output += u.output_tokens || 0;
          ai.usage.calls += 1;
        },
      }
    );
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first < 0 || last <= first) throw new Error("claude-cli Chair did not return JSON");
    return JSON.parse(cleaned.slice(first, last + 1));
  }
  return ai.json({ model: MODELS.chair, system, prompt, schema, maxTokens });
}
// ---------------------------------------------------------------- sessions
const sessions = new Map();
export const getSession = (id) => sessions.get(id);
function slugify(t) {
  return (t || "council")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50) || "council";
}
function newSession(prompt, mode) {
  const id = `${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const s = {
    id,
    prompt,
    mode,
    status: "running",
    events: [],
    subs: new Set(),
    started: Date.now(),
    state: {
      id,
      prompt,
      mode,
      cards: { 1: {}, 2: {}, 3: {} },
      scores: {},
      rounds: [],
      interventions: [],
      liveEvidence: [],
    },
  };
  sessions.set(id, s);
  return s;
}
function emit(s, type, data = {}) {
  const ev = { type, t: Date.now() - s.started, ...data };
  if (type !== "delta") s.events.push(ev);
  const line = `data: ${JSON.stringify(ev)}\n\n`;
  for (const res of s.subs) res.write(line);
}
function gate(s) {
  return new Promise((resolve) => {
    if (!s.paused) return resolve();
    const iv = setInterval(() => {
      if (!s.paused) {
        clearInterval(iv);
        resolve();
      }
    }, 200);
  });
}
export function subscribe(s, res) {
  for (const ev of s.events) res.write(`data: ${JSON.stringify(ev)}\n\n`);
  if (s.status !== "running" && s.status !== "paused") {
    res.write(`data: ${JSON.stringify({ type: "end" })}\n\n`);
    return;
  }
  s.subs.add(res);
  res.on("close", () => s.subs.delete(res));
}
export function intervene(s, message) {
  const msg = String(message || "").trim();
  if (!msg) throw new Error("intervention message required");
  s.state.interventions = s.state.interventions || [];
  s.state.interventions.push(msg);
  emit(s, "intervention", { message: msg });
  if (s.paused && typeof s.resume === "function") s.resume();
  return s.state.interventions;
}
// ---------------------------------------------------------------- prompts & helpers
function briefBlock(st) {
  const opts = st.options.map((o) => `(${o.id}) ${o.label}`).join("\n");
  const interventions = (st.interventions || []).length
    ? `\nFounder clarifications:\n${st.interventions.map((x) => `- ${x}`).join("\n")}`
    : "";
  const mem = st.founderMemory ? `\n${st.founderMemory}` : "";
  return `THE DECISION: ${st.decision}\n\nOPTIONS:\n${opts}\n\n${st.brief}${interventions}${mem}\n\nAssumptions the Chair made (marked as assumed; challenge them if they matter):\n${st.assumptions.map((a) => `- ${a}`).join("\n")}`;
}
export function cardsBlock(st, round) {
  return (st.seats || [])
    .map((k) => `### ${byKey[k]?.short || k} (weight ${st.weights[k]?.weight || 1})\n${st.cards[round]?.[k]?.text || "(no card)"}`)
    .join("\n\n");
}
// ---------------------------------------------------------------- scoring
export function optionScores(st, round) {
  const out = {};
  for (const o of st.options) {
    let num = 0, den = 0;
    const parts = [];
    for (const k of st.seats) {
      const v = st.cards[round][k]?.parsed.optionScores[o.id];
      const w = st.weights[k]?.weight || 1;
      if (typeof v === "number") {
        num += w * v;
        den += w;
        parts.push(`${w}x${v}`);
      }
    }
    out[o.id] = {
      score: den ? Math.round((num / den) * 10) / 10 : null,
      math: den ? `(${parts.join(" + ")}) / ${den}` : "",
    };
  }
  return out;
}
// ---------------------------------------------------------------- chair calls
async function chairSetup(st) {
  checkBudget(ai.usage);
  const schema = S.obj({
    title: S.str,
    decision: S.str,
    brief: S.str,
    options: S.arr(S.obj({ id: S.enum("A", "B", "C", "D"), label: S.str })),
    assumptions: S.arr(S.str),
    weights: S.arr(S.obj({ seat: S.enum(...st.board), weight: S.int, reason: S.str })),
    quick_seats: S.arr(S.enum(...st.board)),
    seats: S.arr(S.enum(...st.board)),
  });
  const memBlock = st.founderMemory ? `\nFounder persistent memory (use real facts/projects from here if relevant; never invent):\n${st.founderMemory}\n` : "";
  return chairJson({
    system: chairSystem(st),
    schema,
    maxTokens: 3000,
    prompt: `A founder brought this to the council:
"""${st.prompt}"""
${memBlock}
Set up the room.
- title: the decision in 3 to 7 words.
- decision: one line.
- options: 2 to 4 options with ids A, B, C (D only if truly needed). Always include "don't do it" or "keep doing what you do now", and the obvious smaller version if the founder brought one big idea.
- brief: under 200 words covering the business, resources, what success looks like, and the founder's lean, using only what the founder said or what is in their verified Founder Memory. Do not invent facts.
- assumptions: any number or fact you had to assume to make the brief usable, each one line. Keep it to what matters.
- weights: one entry for every seat, weight 1 to 3 (3 = the decision lives in this pillar, 2 = materially affected, 1 = touched at the edges). Exactly one or two seats at 3. Reason in one line.
- quick_seats: the four seats for a quick council: the two highest-weight seats, the seat that guards the downside (money, capital, or risk) if it is not already in, and the seat most likely to disagree with the others.
- seats: ${st.pick ? "the board for a full council, five to seven seats: every seat at weight 2 or 3, the seat that guards the downside, and the seat most likely to disagree (include red-team or quant-auditor when present for high-stakes or pricing calls). Leave out seats at weight 1 unless they are the downside or dissent seat." : "every seat (the board is fixed)."}`,
  });
}
async function chairCruxes(st) {
  checkBudget(ai.usage);
  const schema = S.obj({
    cruxes: S.arr(S.obj({ question: S.str, sides: S.arr(S.obj({ position: S.str, seats: S.arr(S.enum(...st.board)) })) })),
    unanimous: S.bool,
    note: S.str,
    pressure: S.arr(S.obj({ seat: S.enum(...st.board), ask: S.str })),
  });
  return chairJson({
    system: chairSystem(st),
    schema,
    maxTokens: 3000,
    prompt: `${briefBlock(st)}
ROUND 1 CARDS
${cardsBlock(st, 1)}
Name the one to three cruxes: the underlying disagreements that explain why seats split (a fact, a number, or a value such as speed versus safety), with the seats on each side.
Unanimity check: if every seat's top option is the same and their scores for it sit within 1 point, set unanimous true, make the strongest unargued alternative a crux, and say which seats whose pillars are most at risk must argue it at full strength.
note: one or two plain sentences for the founder on what the room is fighting about.
pressure: for each seat that holds a minority view, or that the unanimity check names, one sentence telling it exactly which argument it must answer in Round 2. Leave others out.`,
  });
}
async function chairDraft(st, interim) {
  checkBudget(ai.usage);
  const schema = S.obj({
    option: S.str,
    label: S.enum("GO", "GO WITH CONDITIONS", "RESHAPE", "WAIT", "DON'T DO IT"),
    recommendation: S.str,
    conditions: S.arr(S.str),
    next_steps: S.arr(S.str),
    cheapest_test: S.str,
    kill_criteria: S.str,
  });
  return chairJson({
    system: chairSystem(st),
    schema,
    maxTokens: 3000,
    prompt: `${briefBlock(st)}
ROUND 2 CARDS (the debate)
${cardsBlock(st, 2)}
Interim weighted option scores: ${JSON.stringify(Object.fromEntries(Object.entries(interim).map(([k, v]) => [k, v.score])))}
Band rule: 7.5+ GO, 6.0 to 7.4 GO WITH CONDITIONS, 4.5 to 5.9 RESHAPE, under 4.5 DON'T DO IT. Use WAIT when the top option is good but depends on a prerequisite not met yet. Overrides: any seat at RUIN RISK likely caps at RESHAPE until a mitigation it endorsed is in the conditions.
Write the draft resolution. Weigh arguments, not headcount: one seat with a decisive fact beats three with vibes. Merge duplicate conditions, keep each checkable (a number or a date), and where seats gave different numbers pick one and say whose. Next steps carry dates or day counts. recommendation is one or two sentences.`,
  });
}
async function chairVerdict(st, optResult) {
  checkBudget(ai.usage);
  const lastRound = st.rounds.at(-1);
  const finalScoresMap = Object.fromEntries((optResult.scores || []).map((x) => [x.id, x.score]));
  const schema = S.obj({
    label: S.enum("GO", "GO WITH CONDITIONS", "RESHAPE", "WAIT", "DON'T DO IT"),
    call: S.str,
    override_note: S.str,
    why: S.arr(S.obj({ point: S.str, seat: S.str, framework: S.str })),
    fights: S.arr(S.obj({ crux: S.str, story: S.str })),
    minority: S.obj({ seat: S.str, quote: S.str, would_have_to_be_true: S.str }),
    amendments: S.arr(S.obj({ seat: S.str, amendment: S.str, adopted: S.bool, reason: S.str })),
    conditions: S.arr(S.str),
    next_steps: S.arr(S.obj({ when: S.str, action: S.str })),
    cheapest_test: S.str,
    kill_criteria: S.str,
    revisit: S.str,
  });
  return chairJson({
    system: chairSystem(st),
    schema,
    maxTokens: 5000,
    prompt: `${briefBlock(st)}
CRUXES: ${JSON.stringify(st.cruxes)}
ROUND 2 CARDS
${cardsBlock(st, 2)}
${lastRound === 3 ? `DRAFT RESOLUTION\n${JSON.stringify(st.draft)}\n\nROUND 3 VOTES\n${cardsBlock(st, 3)}` : "(Quick mode: Round 3 skipped.)"}
DETERMINISTIC OPTIMIZER OUTPUT (computed, do not alter):
- Recommended option: ${optResult.recommended}
- Computed band: ${optResult.band}
- Scores: ${JSON.stringify(finalScoresMap)}
- Win probability (Monte Carlo): ${JSON.stringify(optResult.probBest)}
- P10 downside: ${JSON.stringify(optResult.p10Downside)}
- Sensitivity: ${JSON.stringify(optResult.sensitivity)}
- Ruin override: ${optResult.overrideNote || "none"}
Write the verdict for the founder.
- label: use "${optResult.band}" (unless WAIT fits better for an unmet prerequisite; if changed, explain in override_note).
- call: one or two sentences the founder can act on, naming the option.
- why: 3 to 5 arguments that carried the room, each tagged with the seat and framework.
- fights: one entry per crux: who was on each side, who moved and why, how it resolved.
- minority: the strongest losing view; quote copies the seat's own words exactly from a card; would_have_to_be_true in one line.
- amendments: every Round 3 amendment, adopted or not, with the reason (empty in quick mode).
- conditions, next_steps (with when), cheapest_test, kill_criteria, revisit: final, merged, checkable.`,
  });
}
async function chairBusinessPlan(st, verdict) {
  checkBudget(ai.usage);
  const schema = S.obj({
    executive_summary: S.str,
    value_proposition: S.str,
    target_customer: S.str,
    pricing_and_offer: S.str,
    marketing_plan: S.obj({
      core_channel: S.str,
      positioning_hook: S.str,
      cadence: S.str,
      tactics: S.arr(S.str),
    }),
    finance_plan: S.obj({
      runway_rule: S.str,
      unit_economics_target: S.str,
      capital_tips: S.arr(S.str),
    }),
    operator_tips: S.arr(S.str),
    milestones: S.arr(S.obj({ window: S.str, goal: S.str, owner: S.str, metric: S.str })),
    tiny_tweaks: S.arr(S.obj({ step: S.str, why_tiny: S.str, evidence_metric: S.str })),
    personal_motivation_note: S.str,
  });
  const last = st.rounds.at(-1) || 2;
  return chairJson({
    system: chairSystem(st),
    schema,
    maxTokens: 4500,
    prompt: `${briefBlock(st)}
FINAL VERDICT: ${verdict.label} on Option ${verdict.recommended}.
Call: ${verdict.call}
Conditions: ${JSON.stringify(verdict.conditions)}
Next steps: ${JSON.stringify(verdict.next_steps)}
Cheapest test: ${verdict.cheapest_test}
Kill criteria: ${verdict.kill_criteria}
LAST ROUND CARDS
${cardsBlock(st, last)}
Synthesize a concrete, actionable Business Plan for this founder, grounded strictly in the council debate and Founder Memory above.
Include:
- executive_summary: 2-3 crisp sentences summarizing the business move.
- value_proposition, target_customer, pricing_and_offer: sharp, specific to this decision.
- marketing_plan: core_channel, positioning_hook, cadence, and 3-5 concrete tactics for this exact decision.
- finance_plan: runway_rule, unit_economics_target, and 3-5 concrete financial/pricing guardrails.
- operator_tips: 3-5 practical tips (calendar, team, execution, blind spots) raised by the seats.
- milestones: 3 windows (Days 1-7, Days 8-30, Days 31-90) with goal, owner, and measurable metric.
- tiny_tweaks: 4 micro-steps so small they are impossible to fail, designed to build evidence and momentum immediately.
- personal_motivation_note: 2-3 encouraging sentences tailored to this founder's situation, reminding them that confidence comes from action-evidence and to carry the fear while taking the first tiny step.`,
  });
}
// ---------------------------------------------------------------- the run
async function runSeat(s, st, round, key, prompt) {
  checkBudget(ai.usage);
  const seat = byKey[key];
  emit(s, "seat_start", { round, seat: key });
  await markSeatStarted(s.id, round, key).catch(() => {});
  const prov = seatProvider(seat, MODELS.seat);
  let text = "";
  try {
    if (prov.provider === "anthropic") {
      text = await ai.stream({
        model: prov.model,
        system: systemFor(key),
        maxTokens: 1400,
        messages: [{ role: "user", content: prompt }],
        onText: (d) => emit(s, "delta", { round, seat: key, text: d }),
      });
    } else {
      const handle = providerChat({ provider: prov.provider, apiKey: prov.apiKey, model: prov.model });
      text = await handle.chat([{ role: "user", content: prompt }], {
        system: systemFor(key),
        maxTokens: 1400,
        temperature: prov.temperature,
        onUsage: (u) => {
          ai.usage.input += u.input_tokens || 0;
          ai.usage.output += u.output_tokens || 0;
          ai.usage.calls += 1;
        },
      });
      emit(s, "delta", { round, seat: key, text });
    }
  } catch (e) {
    emit(s, "seat_error", { round, seat: key, error: String(e.message || e) });
    throw e;
  }
  const parsed = parseCard(text, st.options.map((o) => o.id));
  const quotes = checkQuotes(key, text);
  st.cards[round][key] = { text, parsed, quotes, provider: prov.provider, model: prov.model };
  await markSeatDone(s.id, round, key).catch(() => {});
  emit(s, "seat_done", { round, seat: key, text, parsed, quotes, name: seat.name, provider: prov.provider });
}
async function roundAll(s, st, round, promptFn) {
  emit(s, "round_start", { round });
  await Promise.all(
    st.seats.map((k, i) =>
      new Promise((r) => setTimeout(r, i * 250)).then(() => runSeat(s, st, round, k, promptFn(st, byKey[k])))
    )
  );
  const scores = optionScores(st, round);
  st.scores[round] = scores;
  emit(s, "round_done", { round, scores });
}
export function startCouncil(prompt, mode = "full") {
  const s = newSession(prompt, mode);
  s.paused = false;
  s.pauseQueue = [];
  s.pause = () => {
    s.paused = true;
    s.status = "paused";
    emit(s, "paused", {});
    return s;
  };
  s.resume = () => {
    s.paused = false;
    s.status = "running";
    emit(s, "resumed", {});
    return s;
  };
  s.intervene = (msg) => intervene(s, msg);
  run(s).catch((e) => {
    s.status = "error";
    emit(s, "error", { error: String(e.message || e) });
    for (const res of s.subs) res.write(`data: ${JSON.stringify({ type: "end" })}\n\n`);
    save(s);
  });
  return s;
}
export async function runTool(s, name, args) {
  const { calcUnitEconomics, calcRunwayImpact, calcMonteCarloEV, searchMarketEvidence: webSearch } = await import("./tools.mjs");
  const importMap = {
    calc_unit_economics: () => calcUnitEconomics(args),
    calc_runway_impact: () => calcRunwayImpact(args),
    calc_monte_carlo_ev: () => calcMonteCarloEV(args),
    run_optimization: () => runOptimization(args),
    verify_session: () => verifySession(args.session),
    search_market: () => webSearch(args.query, args.limit),
    route_seats: () => routeSeats(args.text || s.prompt, args),
    validate_chair_verdict: () => validateChairVerdict(args.verdict || args),
    forced_ranking: () => forcedRanking(args.options || [], args.seatCards || []),
    build_gtm_artifact: () => buildGtmArtifact(args),
    validate_gtm_artifact: () => buildGtmArtifact(args.artifact || args),
  };
  const fn = importMap[name];
  if (!fn) throw new Error(`unknown tool: ${name}`);
  const result = await fn();
  emit(s, "tool_result", { tool: name, args, result });
  return result;
}
async function run(s) {
  if (!anyProviderReady()) {
    throw new Error("No LLM provider ready. Run /roast-room in Claude Code, set COUNCIL_RUNNER=cli, or add an API key in .env.");
  }
  loadRoster();
  const pick = BOARD.mode !== "default";
  const founderMem = loadMemory();
  const founderMemory = retrieveFounderContext(founderMem, s.prompt, 1600);
  const st = Object.assign(s.state, {
    routing: routeSeats(s.prompt),
    pick,
    board: pick ? SEATS.map((x) => x.key) : defaultBoard(),
    founderMemory,
  });
  const searchRes = await searchMarketEvidence(s.prompt.slice(0, 140), 3).catch(() => ({ ok: false, results: [] }));
  if (searchRes.ok && searchRes.results.length) {
    st.liveEvidence = searchRes.results;
  }
  emit(s, "phase", { phase: "setup", label: "The Chair is reading your question" });
  const setup = await chairSetup(st);
  Object.assign(st, {
    title: setup.title,
    decision: setup.decision,
    brief: setup.brief,
    options: setup.options,
    assumptions: setup.assumptions,
    weights: Object.fromEntries(st.board.map((k) => [k, { weight: 1, reason: "" }])),
  });
  for (const w of setup.weights) {
    if (st.weights[w.seat]) {
      st.weights[w.seat] = { weight: Math.max(1, Math.min(3, w.weight)), reason: w.reason };
    }
  }
  const picked = [...new Set(setup.seats || [])].filter((k) => st.board.includes(k)).slice(0, 9);
  const full = pick && picked.length >= 3 ? picked : st.board.slice(0, 9);
  st.seats = s.mode === "quick"
    ? [...new Set(setup.quick_seats)].filter((k) => st.board.includes(k)).slice(0, 4)
    : full;
  if (s.mode === "quick" && st.seats.length < 4) {
    for (const k of full) if (st.seats.length < 4 && !st.seats.includes(k)) st.seats.push(k);
  }
  st.board = st.seats.slice();
  emit(s, "setup", {
    title: st.title,
    decision: st.decision,
    brief: st.brief,
    options: st.options,
    assumptions: st.assumptions,
    weights: st.weights,
    seats: st.seats,
    mode: s.mode,
  });
  await gate(s);
  emit(s, "phase", { phase: "round1", label: "Round 1: opening positions" });
  st.rounds.push(1);
  await roundAll(s, st, 1, round1Prompt);
  const missingDataSeats = st.seats
    .map((k) => ({ seat: k, missing: st.cards[1][k]?.parsed?.missingData }))
    .filter((x) => x.missing);
  if (missingDataSeats.length >= 2) {
    emit(s, "gap_notice", { gaps: missingDataSeats });
  }
  emit(s, "phase", { phase: "cruxes", label: "The Chair is finding the fault lines" });
  const cx = await chairCruxes(st);
  st.cruxes = cx.cruxes;
  st.pressure = Object.fromEntries((cx.pressure || []).map((p) => [p.seat, p.ask]));
  emit(s, "cruxes", { cruxes: cx.cruxes, unanimous: cx.unanimous, note: cx.note, pressure: st.pressure });
  await gate(s);
  emit(s, "phase", { phase: "round2", label: "Round 2: the debate" });
  st.rounds.push(2);
  await roundAll(s, st, 2, round2Prompt);
  const s2 = st.scores[2];
  const top2 = Object.entries(s2).sort((a, b) => (b[1].score ?? 0) - (a[1].score ?? 0))[0][0];
  const vals = st.seats.map((k) => st.cards[2][k]?.parsed.optionScores[top2]).filter((v) => typeof v === "number");
  const spread = vals.length ? Math.max(...vals) - Math.min(...vals) : 0;
  const ruin = st.seats.some((k) => st.cards[2][k]?.parsed.ruin === "likely");
  const skip3 = s.mode === "quick" && spread <= 3 && !ruin;
  await gate(s);
  if (!skip3) {
    emit(s, "phase", { phase: "draft", label: "The Chair is drafting a resolution" });
    st.draft = await chairDraft(st, s2);
    emit(s, "draft", { draft: st.draft });
    emit(s, "phase", { phase: "round3", label: "Round 3: the vote" });
    st.rounds.push(3);
    await roundAll(s, st, 3, round3Prompt);
  } else {
    emit(s, "phase", { phase: "skip3", label: `Quick mode: spread ${spread} and no ruin risk, so the vote round is skipped` });
  }
  await gate(s);
  const nums = finalNumbers(st);
  emit(s, "phase", { phase: "verdict", label: "The Chair is writing the verdict & business plan" });
  const v = await chairVerdict(st, nums.optimization);
  st.verdict = {
    ...v,
    recommended: nums.recommended,
    scores: nums.finalScores,
    spread: nums.spreadF,
    confidence: nums.confidence,
    support: nums.support,
    votes: nums.votes,
    optimization: {
      probBest: nums.optimization.probBest,
      p10Downside: nums.optimization.p10Downside,
      sensitivity: nums.optimization.sensitivity,
      ruinVetoed: nums.optimization.ruinVetoed,
    },
    disclaimer: DISCLAIMER,
  };
  let aiPlan = null;
  try {
    aiPlan = await chairBusinessPlan(st, st.verdict);
  } catch (e) {
    console.warn("chairBusinessPlan fallback to deterministic builder:", e.message || e);
  }
  st.businessPlan = buildBusinessPlan({
    st,
    verdict: st.verdict,
    aiPlan,
    memory: founderMem,
    sessionId: s.id,
  });
  emit(s, "verdict", { verdict: st.verdict, seats: verdictSeats(st, nums.last) });
  emit(s, "business_plan", { plan: st.businessPlan });
  s.status = "done";
  save(s);
  try {
    appendDecisionFromSession({
      sessionId: s.id,
      title: st.title,
      decision: st.decision,
      label: st.verdict.label,
      recommended: st.verdict.recommended,
      call: st.verdict.call,
    });
  } catch {}
  if (s.dir) {
    const vs = verifySession(s.dir);
    emit(s, "audit", vs.summary);
    if (!vs.verified) {
      console.warn(`Session ${s.id} audit warnings:`, JSON.stringify(vs.summary));
    }
  }
  emit(s, "usage", { usage: ai.usage });
  for (const res of s.subs) res.write(`data: ${JSON.stringify({ type: "end" })}\n\n`);
}
export function finalNumbers(st) {
  const last = st.rounds.at(-1);
  const baseScores = st.scores[last] || optionScores(st, last);
  const optInput = buildOptimizationInput(st, last);
  const optimization = runOptimization(optInput);
  const finalScores = { ...baseScores };
  for (const sc of optimization.scores) {
    finalScores[sc.id] = { score: sc.score, math: sc.math };
  }
  const recommended = optimization.recommended;
  const spreadF = optimization.spread;
  const confs = st.seats
    .map((k) => st.cards[2][k]?.parsed.confidence ?? st.cards[1][k]?.parsed.confidence)
    .filter((v) => typeof v === "number");
  const confidence = confs.length
    ? Math.max(1, Math.min(10, Math.round((confs.reduce((a, b) => a + b, 0) / confs.length) * 2) - (spreadF >= 5 ? 1 : 0)))
    : optimization.confidence;
  const support = last === 3
    ? (() => {
        let n = 0, d = 0;
        for (const k of st.seats) {
          const v = st.cards[3][k]?.parsed.finalScore;
          if (typeof v === "number") {
            const w = st.weights[k]?.weight || 1;
            n += v * w;
            d += w;
          }
        }
        return d ? Math.round((n / d) * 10) / 10 : null;
      })()
    : null;
  const votes = last === 3
    ? st.seats.reduce((acc, k) => {
        const v = st.cards[3][k]?.parsed.vote || "endorse";
        acc[v] = (acc[v] || 0) + 1;
        return acc;
      }, {})
    : null;
  return { last, finalScores, recommended, spreadF, confidence, support, votes, optimization };
}
export function verdictSeats(st, last) {
  return st.seats.map((k) => ({
    key: k,
    weight: st.weights[k]?.weight || 1,
    stance: st.cards[last][k]?.parsed.vote || st.cards[2][k]?.parsed.stance,
    optionScores: st.cards[last][k]?.parsed.optionScores,
    pillar: st.cards[last][k]?.parsed.pillar ?? st.cards[2][k]?.parsed.pillar,
    moved: st.cards[2][k]?.parsed.moved,
    oneLine: st.cards[3][k]?.parsed.oneLine || st.cards[2][k]?.parsed.stance,
  }));
}
function writeAtomicSync(target, content) {
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, content, "utf8");
  fs.renameSync(tmp, target);
}
export function save(s) {
  try {
    const st = s.state || {};
    if (!st.options && !st.rounds?.length) return;
    const dir = s.dir || path.join(SESSIONS_DIR, `${s.id.slice(0, 10)}-${slugify(st.title || s.prompt)}`);
    fs.mkdirSync(dir, { recursive: true });
    s.dir = dir;
    if (st.options) {
      writeAtomicSync(
        path.join(dir, "council.json"),
        JSON.stringify(
          {
            title: st.title,
            decision: st.decision,
            mode: s.mode,
            options: st.options,
            weights: st.weights,
            seats: st.seats,
            brief: st.brief,
            assumptions: st.assumptions,
          },
          null,
          2
        ) + "\n"
      );
      const lines = [
        `# ${st.title}`,
        "",
        `Asked: ${s.prompt}`,
        "",
        st.brief,
        "",
        "Options:",
        ...st.options.map((o) => `- ${o.id}: ${o.label}`),
        "",
        "Assumptions:",
        ...(st.assumptions || []).map((a) => `- ${a}`),
        "",
        "| Seat | Weight | Reason |",
        "|---|---|---|",
        ...st.seats.map((k) => `| ${byKey[k]?.short || k} | ${st.weights[k]?.weight || 1} | ${st.weights[k]?.reason || ""} |`),
      ];
      writeAtomicSync(path.join(dir, "brief.md"), lines.join("\n") + "\n");
    }
    for (const r of st.rounds || []) {
      const body = (st.seats || [])
        .map((k) => `## ${byKey[k]?.name || k} (weight ${st.weights[k]?.weight || 1})\n\n${st.cards[r][k]?.text || ""}`)
        .join("\n\n");
      writeAtomicSync(path.join(dir, `round-${r}.md`), `# Round ${r}\n\n${body}\n`);
    }
    if (st.cruxes) {
      writeAtomicSync(path.join(dir, "cruxes.json"), JSON.stringify({ cruxes: st.cruxes }, null, 2) + "\n");
    }
    if (st.verdict) {
      writeAtomicSync(path.join(dir, "verdict.md"), verdictMarkdown(st));
      writeAtomicSync(path.join(dir, "verdict.json"), JSON.stringify(st.verdict, null, 2) + "\n");
    }
    if (st.businessPlan) {
      writeSessionPlanFiles(dir, st.businessPlan);
    }
    writeAtomicSync(
      path.join(dir, "events.json"),
      JSON.stringify(
        { id: s.id, prompt: s.prompt, mode: s.mode, status: s.status, title: st.title, events: s.events },
        null,
        1
      )
    );
  } catch (e) {
    console.error("save failed", e);
  }
}
function verdictMarkdown(st) {
  const v = st.verdict;
  const opt = (id) => st.options.find((o) => o.id === id)?.label || id;
  const L = [];
  L.push(
    `# Roast Room: ${st.title}`,
    "",
    `${new Date().toISOString().slice(0, 10)} · Seats: ${st.seats.map((k) => byKey[k]?.short || k).join(", ")} · Rounds: ${st.rounds.length} · Mode: ${st.mode}`,
    ""
  );
  L.push(`## Verdict: ${v.label} (Option ${v.recommended}: ${opt(v.recommended)})`, "", `**The call:** ${v.call}`, "");
  L.push(
    `Option scores: ${st.options.map((o) => `${o.id} ${v.scores[o.id]?.score ?? "-"}`).join(" · ")}${v.support != null ? ` · Support for the resolution ${v.support}/10` : ""} · Confidence ${v.confidence ?? "-"}/10 · Spread ${v.spread}`
  );
  if (v.override_note) L.push("", v.override_note);
  L.push("", "Math: " + st.options.map((o) => `${o.id} ${v.scores[o.id]?.math} = ${v.scores[o.id]?.score}`).join(" · "));
  if (v.optimization?.probBest) {
    L.push(
      `Monte Carlo win probability: ${Object.entries(v.optimization.probBest).map(([k, p]) => `${k} ${Math.round(p * 100)}%`).join(" · ")} | P10 downside: ${Object.entries(v.optimization.p10Downside || {}).map(([k, d]) => `${k} ${d}`).join(" · ")}`
    );
  }
  L.push("", "## Why the council landed here", "", ...v.why.map((w) => `- ${w.point} (${w.seat}, ${w.framework})`));
  L.push("", "## Where they fought", "", ...v.fights.map((f) => `- **${f.crux}** ${f.story}`));
  L.push("", "## Minority report", "", `${v.minority.seat}: "${v.minority.quote}" For this to be right: ${v.minority.would_have_to_be_true}`);
  if (v.amendments?.length) {
    L.push("", "## Amendments", "", ...v.amendments.map((a) => `- ${a.seat}: ${a.amendment} ${a.adopted ? "Adopted" : "Not adopted"}: ${a.reason}`));
  }
  L.push("", "## Conditions", "", ...v.conditions.map((c, i) => `${i + 1}. ${c}`));
  L.push("", "## What to do next", "", ...v.next_steps.map((n) => `- **${n.when}:** ${n.action}`));
  L.push("", `**Cheapest test:** ${v.cheapest_test}`, `**Kill criteria:** ${v.kill_criteria}`, `**Revisit:** ${v.revisit}`, "", "---", DISCLAIMER, "");
  return L.join("\n");
}
export function listSaved() {
  if (!fs.existsSync(SESSIONS_DIR)) return [];
  return fs
    .readdirSync(SESSIONS_DIR)
    .map((d) => path.join(SESSIONS_DIR, d, "events.json"))
    .filter((p) => fs.existsSync(p))
    .map((p) => {
      const j = JSON.parse(fs.readFileSync(p, "utf8"));
      return { id: j.id, title: j.title || (j.prompt || "").slice(0, 60), prompt: j.prompt, mode: j.mode, status: j.status, file: p };
    })
    .sort((a, b) => (a.id < b.id ? 1 : -1));
}
export function loadSaved(id) {
  const hit = listSaved().find((x) => x.id === id);
  return hit ? JSON.parse(fs.readFileSync(hit.file, "utf8")) : null;
}


