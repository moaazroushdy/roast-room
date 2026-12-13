import assert from "node:assert";
import {
  calcUnitEconomics,
  calcRunwayImpact,
  calcMonteCarloEV,
} from "../app/lib/tools.mjs";
// ---- calcUnitEconomics ----
const ue = calcUnitEconomics({ price: 49, cogs: 18, cac: 6, churnRate: 0.05, horizonMonths: 12 });
assert.ok(ue.grossProfitPerUnit === 31, `grossProfitPerUnit expected 31 got ${ue.grossProfitPerUnit}`);
assert.ok(ue.ltv > 0, `LTV should be positive, got ${ue.ltv}`);
assert.ok(Math.abs(ue.cacPaybackMonths - (6 / 31)) < 0.001, `cacPaybackMonths expected ~0.1935 got ${ue.cacPaybackMonths}`);
// 30-day cash rule: 30-day cash >= 2*(CAC+COGS) => 2*(6+18)=48, gross profit 31 < 48 => fails
assert.ok(ue.meets30DayCashRule === false, `meets30DayCashRule expected false at price 49`);
// At higher price it passes
const ue2 = calcUnitEconomics({ price: 80, cogs: 18, cac: 6, churnRate: 0.05, horizonMonths: 12 });
assert.ok(ue2.meets30DayCashRule === true, `meets30DayCashRule expected true at price 80`);
// ---- calcRunwayImpact ----
const ri = calcRunwayImpact({ cashOnHand: 40000, monthlyBurn: 8000, deltaRevenue: 0, deltaCost: 0, rampMonths: 1 });
assert.ok(ri.runwayMonths === 5, `runwayMonths expected 5 got ${ri.runwayMonths}`);
assert.ok(ri.cashFloorMonths === null || ri.cashFloorMonths === undefined, `no floor set => null`);
// delta cost eats runway
const ri2 = calcRunwayImpact({ cashOnHand: 40000, monthlyBurn: 8000, deltaRevenue: 0, deltaCost: 2000, rampMonths: 1 });
assert.ok(ri2.runwayMonths === 4, `runwayMonths with extra cost expected 4 got ${ri2.runwayMonths}`);
// ---- calcMonteCarloEV ----
const opts = [
  { id: "A", low: 4, base: 6, high: 8 },
  { id: "B", low: 2, base: 5, high: 9 },
];
const mc = calcMonteCarloEV({ options: opts, iterations: 2000, seed: 42 });
assert.ok(typeof mc.probBest === "object", `probBest should be object`);
assert.ok(mc.probBest.A + mc.probBest.B > 0.9, `probabilities should sum near 1, got ${mc.probBest.A + mc.probBest.B}`);
assert.ok(typeof mc.p10Downside === "object", `p10Downside should be object`);
assert.ok(typeof mc.flipThresholds === "object", `flipThresholds should be object`);
console.log("ALL TOOLS TESTS PASSED");



