import { byKey } from "./seats.mjs";
import { groundSession } from "./market-grounding.mjs";
import { retrieveFounderContext } from "./founder-memory.mjs";
/** Short single-turn seat prompt templates for the Roast Room council.
 *
 * Kept under ~320 words so agents stay well within turn limits.
 * Supports scalar or 3-point range scores: `A 7/10 (5-8) · B 4/10 (3-6)`.
 */
export function optLine(st) {
  return st.options.map((o) => `${o.id} n/10 (low-high)`).join(" · ");
}
export function round1Prompt(st, seat) {
  const w = st.weights[seat.key] || { weight: 1, reason: "pillar relevance" };
  const marketCtx = groundSession(st);
  const founderCtx =
    st.founderMemory ||
    retrieveFounderContext(null, `${st.decision || ""} ${st.brief || ""}`, 1200);
  const memoryBlock = founderCtx ? `\n${founderCtx}\n` : "";
  const interventions = (st.interventions || []).length
    ? `\nFOUNDER UPDATES:\n${st.interventions.map((x) => `- ${x}`).join("\n")}\n`
    : "";
  return `ROAST ROOM COUNCIL, ROUND 1 OF 3: OPENING POSITION
You hold the ${seat.short.toUpperCase()} seat (${seat.pillar}).
THE BRIEF
${st.decision}
OPTIONS: ${st.options.map((o) => `(${o.id}) ${o.label}`).join(", ")}
${st.brief}
${memoryBlock}${interventions}${marketCtx}
Your weight: ${w.weight}/3 (${w.reason}).
Answer in your seat's voice, first person, plain text, under 300 words:
SEAT: ${seat.short.toUpperCase()} (${seat.pillar})
STANCE: Strong yes | Yes | Conditional yes | No | Strong no   (on the option you recommend)
OPTION SCORES: ${optLine(st)}
PILLAR SCORE: n/10   (${seat.dimension}: the option you recommend, judged on your pillar alone)
CONFIDENCE: n/5
RUIN RISK: none | possible | likely
DOOR: one-way | two-way
THE CALL: one sentence, naming the option.
WHY: 1-3 arguments, each naming the framework or principle and its source id, e.g. (Value Equation, S014)
THE RISK I SEE: the single biggest thing that goes wrong.
WHAT WOULD CHANGE MY MIND: a concrete fact or number.
WHAT I'D DO THIS WEEK: one action.
QUESTION FOR THE FOUNDER: the one question you would ask before signing off.
MISSING DATA: concrete hard numbers missing from the brief (or "none").
Rules: argue from your pillar first. Tag unproven claims as [ASSUMPTION]. Quote only verbatim lines from your brain with source id.`;
}
export function round2Prompt(st, seat) {
  const cr = st.cruxes
    .map((c, i) => `${i + 1}. ${c.question} (${c.sides.map((x) => `${x.position}: ${x.seats.join(", ")}`).join("; ")})`)
    .join("\n");
  const push = st.pressure?.[seat.key] ? `\nFor you specifically: ${st.pressure[seat.key]}\n` : "";
  const interventions = (st.interventions || []).length
    ? `\nFOUNDER CLARIFICATIONS SINCE ROUND 1:\n${st.interventions.map((x) => `- ${x}`).join("\n")}\n`
    : "";
  return `ROAST ROOM COUNCIL, ROUND 2 OF 3: THE DEBATE
You hold the ${seat.short.toUpperCase()} seat.
THE CRUXES
${cr}
${push}${interventions}
PREVIOUS ROUND CARDS
${st.seats.map((k) => `${byKey[k]?.short || k}: ${st.cards[1][k]?.text || "(no card)"}`).join("\n\n")}
Answer in your seat's voice, under 280 words:
SEAT: ${seat.short.toUpperCase()}
I DISAGREE MOST WITH: seat name + their argument + your rebuttal.
I CONCEDE: strongest point against you + what it changes.
ON THE CRUXES: your answer to each crux.
STANCE: Strong yes | Yes | Conditional yes | No | Strong no
OPTION SCORES: ${optLine(st)}
PILLAR SCORE: n/10
CONFIDENCE: n/5
RUIN RISK: none | possible | likely
DOOR: one-way | two-way
MOVED: no | yes, from X to Y, because ... (only move if citing new math, a founder clarification, or a falsified premise)
MY CONDITIONS FOR YES: up to three, concrete and checkable.
Quote only verbatim lines from your brain, with source id.`;
}
export function round3Prompt(st, seat) {
  const d = st.draft;
  return `ROAST ROOM COUNCIL, ROUND 3 OF 3: VOTE ON THE DRAFT
You hold the ${seat.short.toUpperCase()} seat.
DRAFT RESOLUTION: ${d.label} on option ${d.option}. ${d.recommendation}
YOUR ROUND 2 CARD
${st.cards[2][seat.key]?.text || ""}
Answer in your seat's voice, under 140 words:
SEAT: ${seat.short.toUpperCase()}
VOTE: Endorse | Endorse with amendment | Dissent
OPTION SCORES: ${optLine(st)}   (given the resolution's conditions)
FINAL SCORE: n/10
FINAL PILLAR SCORE: n/10
AMENDMENT OR DISSENT: one or two sentences. Blank if you endorse.
ONE LINE FOR THE FOUNDER: the thing from your pillar they must not forget.`;
}


