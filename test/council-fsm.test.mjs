import assert from "node:assert";
import fs from "node:fs";
import { startCouncil, cardsBlock, finalNumbers, MODELS } from "../app/lib/council.mjs";
const s = startCouncil("Should I raise prices to $3,500 for everyone?", "full");
assert.strictEqual(typeof s.pause, "function", "session must expose pause()");
assert.strictEqual(typeof s.resume, "function", "session must expose resume()");
assert.strictEqual(typeof s.intervene, "function", "session must expose intervene()");
assert.ok(s.state, "session must hold state");
assert.ok(Array.isArray(s.state.rounds), "state.rounds must be an array");
assert.ok(MODELS.seat && MODELS.chair, "MODELS must be configured");
// Verify intervention mutates state cleanly
const list = s.intervene("Gross margin is 75% and cash is $50k");
assert.strictEqual(list.length, 1);
// Verify cardsBlock + finalNumbers work deterministically with optimizer.mjs
const mockSt = {
  options: [{ id: "A", label: "Opt A" }, { id: "B", label: "Opt B" }],
  seats: ["bezos", "hormozi"],
  weights: { bezos: { weight: 2, reason: "strat" }, hormozi: { weight: 3, reason: "price" } },
  rounds: [1, 2],
  scores: {},
  cards: {
    1: {
      bezos: { text: "r1", parsed: { optionScores: { A: 5, B: 7 }, confidence: 4, ruin: "none", door: "two-way" } },
      hormozi: { text: "r1", parsed: { optionScores: { A: 4, B: 8 }, confidence: 5, ruin: "none", door: "two-way" } },
    },
    2: {
      bezos: { text: "r2", parsed: { optionScores: { A: 5, B: 7 }, optionRanges: { A: { low: 4, base: 5, high: 6 }, B: { low: 6, base: 7, high: 8 } }, confidence: 4, ruin: "none", door: "two-way" } },
      hormozi: { text: "r2", parsed: { optionScores: { A: 4, B: 9 }, optionRanges: { A: { low: 3, base: 4, high: 5 }, B: { low: 8, base: 9, high: 10 } }, confidence: 5, ruin: "none", door: "two-way" } },
    },
  },
};
const block = cardsBlock(mockSt, 2);
assert.ok(block.includes("Bezos") && block.includes("Hormozi"), "cardsBlock formats all seats");
const fn = finalNumbers(mockSt);
assert.strictEqual(fn.recommended, "B");
assert.ok(fn.optimization && fn.optimization.probBest.B > 0.9, "finalNumbers runs optimizer Monte Carlo");
// Allow async missing-key failure to settle and ensure no junk folder remains
await new Promise((r) => setTimeout(r, 60));
if (s.dir && fs.existsSync(s.dir)) fs.rmSync(s.dir, { recursive: true, force: true });
console.log("ALL COUNCIL FSM TESTS PASSED");


