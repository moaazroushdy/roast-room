import assert from "node:assert";
import { runOptimization } from "../app/lib/optimizer.mjs";
// options: each seat scores each option [low, base, high]; seats have weights
const result = runOptimization({
  options: [
    { id: "A", label: "Raise for everyone now" },
    { id: "B", label: "Raise for new clients only" },
    { id: "C", label: "Keep $2,000" },
  ],
  seats: [
    { key: "bezos", weight: 3, scores: { A: { low: 4, base: 6, high: 8 }, B: { low: 5, base: 7, high: 9 }, C: { low: 2, base: 3, high: 5 } } },
    { key: "graham", weight: 2, scores: { A: { low: 3, base: 5, high: 7 }, B: { low: 6, base: 8, high: 9 }, C: { low: 4, base: 5, high: 6 } } },
    { key: "hormozi", weight: 3, scores: { A: { low: 5, base: 6, high: 8 }, B: { low: 7, base: 8, high: 9 }, C: { low: 1, base: 2, high: 4 } } },
  ],
  ruinRisk: { bezos: "none", graham: "none", hormozi: "none" },
  iterations: 2000,
  seed: 42,
});
// ---- structure ----
assert.ok(typeof result.recommended === "string", `recommended should be string, got ${JSON.stringify(result.recommended)}`);
assert.ok(["A", "B", "C"].includes(result.recommended), `recommended should be a valid option, got ${result.recommended}`);
assert.ok(typeof result.band === "string", `band should be string`);
assert.ok(["GO", "GO WITH CONDITIONS", "RESHAPE", "WAIT", "DON'T DO IT"].includes(result.band), `band should be a valid label, got ${result.band}`);
assert.ok(typeof result.probBest === "object", `probBest should be object`);
assert.ok(typeof result.p10Downside === "object", `p10Downside should be object`);
assert.ok(Array.isArray(result.sensitivity), `sensitivity should be array`);
// probabilities sum to ~1
const sum = Object.values(result.probBest).reduce((a, b) => a + b, 0);
assert.ok(Math.abs(sum - 1) < 0.05, `probBest should sum ~1, got ${sum}`);
// ---- determinism ----
const result2 = runOptimization({
  options: [
    { id: "A", label: "A" },
    { id: "B", label: "B" },
  ],
  seats: [
    { key: "s1", weight: 1, scores: { A: { low: 4, base: 6, high: 8 }, B: { low: 2, base: 5, high: 9 } } },
  ],
  ruinRisk: { s1: "none" },
  iterations: 2000,
  seed: 42,
});
const result3 = runOptimization({
  options: [
    { id: "A", label: "A" },
    { id: "B", label: "B" },
  ],
  seats: [
    { key: "s1", weight: 1, scores: { A: { low: 4, base: 6, high: 8 }, B: { low: 2, base: 5, high: 9 } } },
  ],
  ruinRisk: { s1: "none" },
  iterations: 2000,
  seed: 42,
});
assert.deepStrictEqual(result2, result3, `same seed must give identical results`);
// ---- ruin veto: a seat at "likely" caps at RESHAPE regardless of score ----
const ruined = runOptimization({
  options: [{ id: "A", label: "A" }, { id: "B", label: "B" }],
  seats: [
    { key: "s1", weight: 3, scores: { A: { low: 8, base: 9, high: 10 }, B: { low: 1, base: 2, high: 3 } } },
    { key: "s2", weight: 1, scores: { A: { low: 8, base: 9, high: 10 }, B: { low: 1, base: 2, high: 3 } } },
  ],
  ruinRisk: { s1: "likely", s2: "none" },
  iterations: 2000,
  seed: 1,
});
assert.ok(ruined.band === "RESHAPE" || ruined.overrideNote, `ruin risk likely should cap band at RESHAPE or add override note, got band=${ruined.band} note=${ruined.overrideNote}`);
// ---- spread and confidence present ----
assert.ok(typeof result.spread === "number", `spread should be number`);
assert.ok(typeof result.confidence === "number", `confidence should be number`);
console.log("ALL OPTIMIZER TESTS PASSED");



