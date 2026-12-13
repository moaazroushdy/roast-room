import assert from "node:assert";
import {
  validateBrief,
  validateSeatCard,
  validateCrux,
  validateVerdict,
} from "../app/lib/schema.mjs";
// ---- validateBrief ----
const goodBrief = {
  title: "Raise prices?",
  decision: "Should I raise prices?",
  brief: "A coaching business at $30k/month wants to raise prices.",
  options: [
    { id: "A", label: "Raise for everyone now" },
    { id: "B", label: "Raise for new clients only" },
    { id: "C", label: "Keep $2,000" },
  ],
  assumptions: ["close rate 50% (assumed)"],
  weights: {
    bezos: { weight: 3, reason: "strategy" },
    graham: { weight: 2, reason: "product" },
  },
  seats: ["bezos", "graham"],
};
const r1 = validateBrief(goodBrief);
assert.ok(r1.valid, `valid brief should pass: ${JSON.stringify(r1.errors)}`);
const badBrief = { title: "x" }; // missing required fields
const r2 = validateBrief(badBrief);
assert.ok(!r2.valid, `invalid brief should fail`);
assert.ok(Array.isArray(r2.errors) && r2.errors.length > 0, `should report errors`);
// option id out of enum A-D
const badOpt = { ...goodBrief, options: [{ id: "Z", label: "nope" }] };
const r3 = validateBrief(badOpt);
assert.ok(!r3.valid, `option id Z should fail`);
// weight 0 out of range 1-3
const badW = { ...goodBrief, weights: { bezos: { weight: 0, reason: "x" } } };
const r4 = validateBrief(badW);
assert.ok(!r4.valid, `weight 0 should fail`);
// weight seat not in roster-ish: just check range enforcement already covered
// ---- validateSeatCard ----
const goodCard = {
  seat: "HORMOZI",
  stance: "Conditional yes",
  optionScores: { A: 7, B: 8, C: 4 },
  pillarScore: 8,
  confidence: 4,
  ruinRisk: "possible",
  door: "two-way",
  theCall: "Raise for new clients only.",
  why: [{ arg: "Value Equation", source: "S014" }],
};
const r5 = validateSeatCard(goodCard, ["A", "B", "C"]);
assert.ok(r5.valid, `valid card should pass: ${JSON.stringify(r5.errors)}`);
const badCard = { seat: "HORMOZI", optionScores: { A: 7, B: 8, C: 4 } };
const r6 = validateSeatCard(badCard, ["A", "B", "C"]);
assert.ok(!r6.valid, `card missing stance should fail`);
// option score out of range 0-10
const badScore = { ...goodCard, optionScores: { A: 11, B: 8, C: 4 } };
const r7 = validateSeatCard(badScore, ["A", "B", "C"]);
assert.ok(!r7.valid, `score 11 should fail`);
// ---- validateCrux ----
const goodCrux = {
  question: "Does the prototype work?",
  sides: [
    { position: "Yes, prove it first", seats: ["bezos", "buffett"] },
    { position: "Pilot is how we find out", seats: ["hormozi", "garyvee"] },
  ],
};
const r8 = validateCrux(goodCrux);
assert.ok(r8.valid, `valid crux should pass`);
const badCrux = { question: "x", sides: "not an array" };
const r9 = validateCrux(badCrux);
assert.ok(!r9.valid, `sides not array should fail`);
// ---- validateVerdict ----
const goodVerdict = {
  label: "GO WITH CONDITIONS",
  call: "Pilot first in one city.",
  recommended: "B",
  scores: { A: { score: 5.5, math: "(3x5+2x6)/5" }, B: { score: 7.2, math: "(3x7+2x8)/5" }, C: { score: 4.1, math: "(3x4+2x4)/5" } },
  confidence: 7,
  why: [{ point: "Unit economics", seat: "Hormozi", framework: "Value Equation" }],
  conditions: ["Efficacy gate passes"],
  next_steps: [{ when: "Week 1", action: "Run field test" }],
  cheapest_test: "10 homes, 14 days",
  kill_criteria: "Fewer than 7 of 10 homes show reduced visits",
};
const r10 = validateVerdict(goodVerdict, ["A", "B", "C"]);
assert.ok(r10.valid, `valid verdict should pass: ${JSON.stringify(r10.errors)}`);
const badVerdict = { label: "MAYBE", call: "x", recommended: "B", scores: {} };
const r11 = validateVerdict(badVerdict, ["A", "B", "C"]);
assert.ok(!r11.valid, `invalid label MAYBE should fail`);
console.log("ALL SCHEMA TESTS PASSED");



