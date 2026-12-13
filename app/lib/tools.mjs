/** Deterministic sandboxed calculators + optional web grounding exposed to seats and UI.
 *
 * No external dependencies, deterministic seeded Monte Carlo, safe offline fallbacks.
 */
import { env } from "./env.mjs";
/** Unit economics for one unit sold.
 *
 * @param {Object} p
 * @param {number} p.price - retail price per unit
 * @param {number} p.cogs - cost of goods sold per unit
 * @param {number} p.cac - customer acquisition cost per unit
 * @param {number} p.churnRate - monthly churn (0..1)
 * @param {number} p.horizonMonths - LTV horizon in months
 * @returns {Object} grossProfitPerUnit, ltv, cacPaybackMonths, ltvToCac, meets30DayCashRule
 */
export function calcUnitEconomics({ price, cogs, cac, churnRate = 0.05, horizonMonths = 12 }) {
  const p = Number(price) || 0;
  const cg = Number(cogs) || 0;
  const c = Number(cac) || 0;
  const ch = Math.max(0, Math.min(1, Number(churnRate) || 0));
  const h = Math.max(1, Number(horizonMonths) || 12);
  const grossProfitPerUnit = p - cg;
  const ltv = grossProfitPerUnit * (1 - ch) ** h;
  const cacPaybackMonths = grossProfitPerUnit > 0 ? c / grossProfitPerUnit : null;
  const ltvToCac = c > 0 ? ltv / c : null;
  // Hormozi 30-day cash rule: 30-day cash >= 2*(CAC + COGS)
  const meets30DayCashRule = grossProfitPerUnit >= 2 * (c + cg);
  return { grossProfitPerUnit, ltv, cacPaybackMonths, ltvToCac, meets30DayCashRule };
}
/** Cash runway impact of a decision. */
export function calcRunwayImpact({
  cashOnHand,
  monthlyBurn,
  deltaRevenue = 0,
  deltaCost = 0,
  rampMonths = 1,
}) {
  const cash = Number(cashOnHand) || 0;
  const burn = Number(monthlyBurn) || 0;
  const dRev = Number(deltaRevenue) || 0;
  const dCost = Number(deltaCost) || 0;
  const ramp = Math.max(1, Number(rampMonths) || 1);
  const netMonthlyBurn = burn + dCost - dRev;
  const runwayMonths = netMonthlyBurn > 0 ? cash / netMonthlyBurn : Infinity;
  // During ramp (assuming revenue lags by rampMonths while costs start immediately)
  const rampBurn = burn + dCost;
  const cashAfterRamp = cash - rampBurn * ramp;
  return {
    runwayMonths,
    netMonthlyBurn,
    cashAfterRamp,
    monthsUntilFloor: null,
  };
}
/** Monte Carlo / triangular-distribution expected-value engine. */
export function calcMonteCarloEV({ options, iterations = 5000, seed = 42 }) {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
  const triangular = (low, base, high) => {
    const lo = Math.min(low, base, high);
    const hi = Math.max(low, base, high);
    const b = Math.max(lo, Math.min(hi, base));
    if (hi === lo) return b;
    const u = rand();
    const c = (b - lo) / (hi - lo);
    if (u < c) return lo + Math.sqrt(u * (hi - lo) * (b - lo));
    return hi - Math.sqrt((1 - u) * (hi - lo) * (hi - b));
  };
  const wins = {};
  const p10 = {};
  const samples = {};
  for (const o of options) {
    wins[o.id] = 0;
    samples[o.id] = [];
  }
  for (let i = 0; i < iterations; i++) {
    let bestId = null;
    let bestScore = -Infinity;
    for (const o of options) {
      const s = triangular(o.low, o.base, o.high);
      samples[o.id].push(s);
      if (s > bestScore) {
        bestScore = s;
        bestId = o.id;
      }
    }
    if (bestId) wins[bestId]++;
  }
  const probBest = {};
  for (const o of options) {
    probBest[o.id] = wins[o.id] / iterations;
    const sorted = [...samples[o.id]].sort((a, b) => a - b);
    p10[o.id] = sorted[Math.floor(0.1 * iterations)];
  }
  const ranked = Object.entries(probBest).sort((a, b) => b[1] - a[1]);
  const leaderId = ranked[0]?.[0];
  const runnerId = ranked[1]?.[0] || null;
  let flipThreshold = null;
  if (leaderId && runnerId) {
    const l = options.find((o) => o.id === leaderId);
    const r = options.find((o) => o.id === runnerId);
    flipThreshold = {
      from: leaderId,
      to: runnerId,
      leaderBaseMustDropTo: Math.max(r.base, l.low),
      gap: l.base - r.base,
    };
  }
  return { probBest, p10Downside: p10, flipThresholds: flipThreshold };
}
/** Optional live market search using Tavily or Brave if API keys exist in .env.
 * Safe offline fallback: returns { ok: false, results: [] } without throwing. */
export async function searchMarketEvidence(query, limit = 4) {
  const q = String(query || "").trim();
  if (!q) return { ok: false, provider: null, results: [] };
  const tavily = env("TAVILY_API_KEY");
  if (tavily && tavily.length > 8) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ api_key: tavily, query: q, max_results: limit, search_depth: "basic" }),
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const j = await res.json();
        return {
          ok: true,
          provider: "tavily",
          results: (j.results || []).slice(0, limit).map((r) => ({
            title: r.title || "",
            url: r.url || "",
            snippet: (r.content || "").slice(0, 280),
          })),
        };
      }
    } catch { /* fall through */ }
  }
  const brave = env("BRAVE_API_KEY");
  if (brave && brave.length > 8) {
    try {
      const res = await fetch(
        `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${limit}`,
        {
          headers: { Accept: "application/json", "X-Subscription-Token": brave },
          signal: AbortSignal.timeout(12000),
        }
      );
      if (res.ok) {
        const j = await res.json();
        return {
          ok: true,
          provider: "brave",
          results: (j.web?.results || []).slice(0, limit).map((r) => ({
            title: r.title || "",
            url: r.url || "",
            snippet: (r.description || "").slice(0, 280),
          })),
        };
      }
    } catch { /* fall through */ }
  }
  return { ok: false, provider: null, results: [] };
}


