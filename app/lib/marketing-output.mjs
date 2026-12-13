// Marketing output layer for Roast Room (fork addition, MIT).
// Every verdict emits a GTM artifact set. All inputs are founder-supplied
// or tagged [ASSUMPTION] by the caller; this module only does the math.

const r2 = n => Math.round(n * 100) / 100;

// Hormozi value equation: (Dream Outcome x Likelihood) / (Time Delay x Effort)
export function valueEquation({ dreamOutcome, likelihood, timeDelay, effort } = {}) {
  for (const [k, v] of Object.entries({ dreamOutcome, likelihood, timeDelay, effort }))
    if (!(v >= 1 && v <= 10)) throw new Error(`${k} must be 1..10`);
  const score = r2((dreamOutcome * likelihood) / (timeDelay * effort) * 10);
  return { score, band: score >= 40 ? "strong" : score >= 15 ? "workable" : "weak: cut time/effort or raise likelihood with proof" };
}

export function unitEconomics({ priceMonthly, grossMarginPct, churnMonthlyPct, cac,
                                fixedCostsMonthly = 0, adSpendMonthly = null } = {}) {
  if (!(priceMonthly > 0)) throw new Error("priceMonthly > 0 required");
  if (!(grossMarginPct > 0 && grossMarginPct <= 100)) throw new Error("grossMarginPct 1..100");
  if (!(churnMonthlyPct > 0 && churnMonthlyPct < 100)) throw new Error("churnMonthlyPct 1..99");
  const grossPerMonth = priceMonthly * grossMarginPct / 100;
  const ltvGross = grossPerMonth / (churnMonthlyPct / 100);
  const out = {
    grossPerMonth: r2(grossPerMonth),
    ltvGross: r2(ltvGross),
    maxCacFor3to1: r2(ltvGross / 3),
    breakEvenCustomers: fixedCostsMonthly > 0 ? Math.ceil(fixedCostsMonthly / grossPerMonth) : 0,
    breakEvenRoas: r2(100 / grossMarginPct), // revenue / ad spend needed to cover COGS
  };
  if (cac != null) {
    out.cac = cac;
    out.ltvToCac = cac > 0 ? r2(ltvGross / cac) : null;
    out.paybackMonths = cac > 0 ? r2(cac / grossPerMonth) : null;
    out.verdict = out.ltvToCac >= 3 && out.paybackMonths <= 6 ? "healthy [on stated assumptions]"
      : out.ltvToCac >= 1 ? "fragile: raise price/retention or cut CAC"
      : "losing money per customer: do not scale";
  }
  if (adSpendMonthly != null && cac > 0) out.customersFromAdSpend = Math.floor(adSpendMonthly / cac);
  return out;
}

// GaryVee lens: rank channels by underpriced attention = attention x intent / cost.
export function rankChannels(channels = []) {
  const rows = channels.map(c => ({
    name: c.name,
    score: r2((c.attention * c.intent) / Math.max(1, c.costPerTest)),
    firstTest: c.firstTest ?? "MISSING DATA: name the cheapest test",
    killMetric: c.killMetric ?? "MISSING DATA: numeric kill metric + date",
  })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

export function roadmap({ day7, day30, day60, day90 } = {}) {
  const phases = [["7", day7], ["30", day30], ["60", day60], ["90", day90]];
  const missing = phases.filter(([, v]) => !v?.goal || !/\d/.test(v.goal)).map(([d]) => `day${d}`);
  return { phases: phases.map(([d, v]) => ({ horizonDays: Number(d), goal: v?.goal ?? null, owner: v?.owner ?? null })),
           valid: missing.length === 0, missing,
           rule: "every horizon needs a numeric goal; no numeric goal = no plan" };
}

// Assemble + validate the full GTM artifact set a verdict must emit.
export function buildGtmArtifact(input = {}) {
  const errors = [];
  if (!input.icp) errors.push("icp required (one segment, not 'everyone')");
  if (!input.painfulProblem) errors.push("painfulProblem required");
  if (!input.offer) errors.push("offer required");
  let value = null, economics = null;
  try { value = valueEquation(input.valueInputs ?? {}); } catch (e) { errors.push(`valueEquation: ${e.message}`); }
  try { economics = unitEconomics(input.economicsInputs ?? {}); } catch (e) { errors.push(`unitEconomics: ${e.message}`); }
  const channels = rankChannels(input.channels ?? []);
  if (!channels.length) errors.push("at least one channel with a cheapest test required");
  const plan = roadmap(input.roadmap ?? {});
  if (!plan.valid) errors.push(`roadmap missing numeric goals: ${plan.missing.join(",")}`);
  if (!Array.isArray(input.killCriteria) || !input.killCriteria.length) errors.push("killCriteria required");
  return { valid: errors.length === 0, errors,
           artifact: { icp: input.icp, painfulProblem: input.painfulProblem, offer: input.offer,
                       pricingAnchor: input.pricingAnchor ?? "[ASSUMPTION] not supplied",
                       valueEquation: value, unitEconomics: economics,
                       channelsRanked: channels, roadmap: plan,
                       killCriteria: input.killCriteria ?? [],
                       assumptions: input.assumptions ?? ["[ASSUMPTION] all economics inputs are founder estimates until measured"] } };
}
