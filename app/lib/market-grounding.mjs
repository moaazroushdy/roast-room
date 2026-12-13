/** Domain- and geography-aware market grounding for Roast Room councils.
 *
 * Prevents out-of-domain benchmark pollution (e.g., injecting Egyptian factory
 * pricing into a US SaaS question) while providing concrete regional benchmarks
 * when the brief actually matches Egyptian/MENA industrial or B2B software.
 */
const EGYPTIAN_MARKET = {
  clusters: "10th of Ramadan, 6th of October, Sadat City, Alexandria (Borg El Arab), Suez",
  implementers: "Local ERPNext / Odoo implementers in Cairo and Alexandria",
  costs: { erpNextImplEGP: 150000, aiReportingMonthlyEGP: 30000 },
  pricing: { avgERPNextMonthlyUSD: 800, aiReportingPremiumUSD: 2500 },
  penetration: { erpPenetrationPercent: 12 },
  linkedIn: { factoryDecisionMakerPercent: 35 },
};
const SAAS_BENCHMARKS = [
  "- Target LTV:CAC >= 3:1 (6:1+ when sales/delivery are manual)",
  "- Payback target: 30-day cash >= 2x (CAC + COGS) for bootstrapped growth, or <= 12 months funded",
  "- Monthly logo churn: >5% indicates leaky bucket; <=2% indicates strong retention",
];
const SERVICES_BENCHMARKS = [
  "- Gross margin target for B2B services/implementation: >= 60% after delivery labor",
  "- Founder utilization cap: delivery hours must not consume > 50% of founder capacity",
  "- Pricing rule: price on quantified dollar/EGP value saved, never hourly cost-plus",
];
export function detectDomain(st) {
  const text = `${st?.decision || ""} ${st?.brief || ""} ${(st?.options || []).map((o) => o.label).join(" ")}`.toLowerCase();
  const isEgypt = /\begypt|egyptian|cairo|alexandria|ramadan|suez|\begp\b|\bmena\b/.test(text);
  const isManufacturing = /\bfactory|factories|erp|erpnext|manufactur|industrial|plant|warehouse/.test(text);
  const isSaas = /\bsaas|software|subscription|mrr|arr|churn|app|platform|ai tool/.test(text);
  return { isEgypt, isManufacturing, isSaas };
}
export function groundSession(st, marketData = null) {
  // Explicit custom marketData (used in tests or caller overrides)
  if (marketData) {
    const lines = [
      "",
      "=== EGYPTIAN MARKET CONTEXT (benchmark priors; verify per buyer) ===",
      `- Manufacturing clusters: ${marketData.clusters}`,
      `- ERPnext implementers: ${marketData.implementers}`,
      `- Typical ERPnext implementation cost: EGP ${marketData.costs.erpNextImplEGP.toLocaleString()}`,
      `- Typical AI reporting monthly fee: EGP ${marketData.costs.aiReportingMonthlyEGP.toLocaleString()}`,
      `- Benchmark ERPnext monthly price: $${marketData.pricing.avgERPNextMonthlyUSD}`,
      `- Benchmark AI reporting premium: $${marketData.pricing.aiReportingPremiumUSD}`,
      `- ERP penetration in Egyptian factories: ${marketData.penetration.erpPenetrationPercent}%`,
      `- Factory decision-makers on LinkedIn: ${marketData.linkedIn.factoryDecisionMakerPercent}%`,
      "=== END EGYPTIAN MARKET CONTEXT ===",
    ];
    return lines.join("\n");
  }
  const { isEgypt, isManufacturing, isSaas } = detectDomain(st);
  const lines = ["", "=== MARKET & QUANTITATIVE GROUNDING ==="];
  if (isEgypt && isManufacturing) {
    lines.push(
      "[BENCHMARK PRIORS - EGYPT MANUFACTURING & ERP (verify locally, not hard client facts)]:",
      `- Manufacturing clusters: ${EGYPTIAN_MARKET.clusters}`,
      `- Local competitors: ${EGYPTIAN_MARKET.implementers}`,
      `- Typical ERPNext implementation fee: ~EGP ${EGYPTIAN_MARKET.costs.erpNextImplEGP.toLocaleString()}–300,000`,
      `- Typical monthly reporting/support fee: ~EGP ${EGYPTIAN_MARKET.costs.aiReportingMonthlyEGP.toLocaleString()}–50,000`,
      `- Regional ERP+AI benchmark: ~$${EGYPTIAN_MARKET.pricing.avgERPNextMonthlyUSD}–$1,500/mo vs premium $${EGYPTIAN_MARKET.pricing.aiReportingPremiumUSD}/mo`,
      `- Estimated formal ERP penetration: ~${EGYPTIAN_MARKET.penetration.erpPenetrationPercent}%; LinkedIn decision-maker reach: ~${EGYPTIAN_MARKET.linkedIn.factoryDecisionMakerPercent}%`
    );
  } else if (isEgypt) {
    lines.push(
      "[BENCHMARK PRIORS - EGYPT / MENA MARKET]:",
      "- Price sensitivity in EGP vs USD currency risk; annual or milestone upfront cash beats uncollected monthly invoices.",
      "- Relationship/warm intro channels typically outperform cold digital outbound for mid-market decision makers."
    );
  } else if (isSaas) {
    lines.push("[SAAS UNIT-ECONOMICS BENCHMARKS]:", ...SAAS_BENCHMARKS);
  } else {
    lines.push("[OPERATING & UNIT-ECONOMICS BENCHMARKS]:", ...SERVICES_BENCHMARKS);
  }
  if (Array.isArray(st?.liveEvidence) && st.liveEvidence.length) {
    lines.push("", "[LIVE WEB EVIDENCE]:");
    for (const ev of st.liveEvidence.slice(0, 4)) {
      lines.push(`- ${ev.title} (${ev.url}): ${ev.snippet}`);
    }
  }
  lines.push(
    "- Tag any unverified numerical claim you introduce as [ASSUMPTION].",
    "- List missing hard metrics under MISSING DATA if needed before scaling.",
    "=== END GROUNDING ==="
  );
  return lines.join("\n");
}


