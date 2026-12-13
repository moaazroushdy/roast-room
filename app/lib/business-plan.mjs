/** Business Plan, Marketing Playbook, Finance Guardrails & Anti-Fear Engine.
 *
 * Produces a structured, decision-grounded business plan (`buildBusinessPlan`)
 * and renders a standalone, interactive, print-ready HTML document
 * (`renderBusinessPlanHtml`). Usable both as a library and as a CLI:
 *   node app/lib/business-plan.mjs <session-folder>
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { detectDomain, groundSession } from "./market-grounding.mjs";
import { loadMemory, retrieveFounderContext } from "./founder-memory.mjs";
import { loadRoster, byKey, parseCard, seatIn, SEATS } from "./seats.mjs";
import { runOptimization, buildOptimizationInput } from "./optimizer.mjs";
export const CONFIDENCE_PRINCIPLES = [
  {
    id: "evidence",
    title: "Confidence comes from evidence",
    text: "Your brain gathers data from your actions. Once you successfully do something, even if you were terrified, your brain realizes you survived and can handle it again.",
  },
  {
    id: "track",
    title: "Track your progress",
    text: "To fight negative narratives, maintain a system that tracks your actions, not just your moods. Objective data helps you see progress that isn't always obvious day-to-day.",
  },
  {
    id: "tiny_tweaks",
    title: "Start with tiny tweaks",
    text: "Avoid burnout and self-doubt by breaking big goals into tasks so small they are impossible to fail. Consistent small wins build the momentum needed for larger achievements.",
  },
  {
    id: "motion",
    title: "Emotion follows motion",
    text: "Do not wait for fear to vanish before starting. Accept that your brain is wired for survival, not comfort. By being willing to remain uncomfortable while taking action, you prove to yourself that you can move forward despite fear.",
  },
  {
    id: "carry_fear",
    title: "Carry the fear",
    text: "Instead of trying to eliminate fear, treat it as something you can carry with you while you do the hard things anyway.",
  },
];
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
function cleanText(t) {
  return String(t ?? "")
    .replace(/\s*\((?:S\d+|source[^)]*)[^)]*\)/gi, "")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function collectSeatTips(st, verdict, lastRound) {
  const cards = st.cards?.[lastRound] || st.cards?.[2] || st.cards?.[1] || {};
  const seats = st.seats || [];
  const marketing = [];
  const finance = [];
  const operator = [];
  for (const k of seats) {
    const c = cards[k]?.parsed || st.cards?.[1]?.[k]?.parsed;
    if (!c) continue;
    const label = byKey[k]?.short || k;
    const action = cleanText(c.thisWeek || c.oneLine || c.call);
    const risk = cleanText(c.risk);
    if (["garyvee", "hormozi", "blakely", "middleeast-saas", "egyptian-industrialist"].includes(k)) {
      if (action) marketing.push(`${label}: ${action}`);
    } else if (["buffett", "quant-auditor", "sanchez", "naval"].includes(k)) {
      if (action || risk) finance.push(`${label}: ${action || risk}`);
    } else {
      if (action || risk) operator.push(`${label}: ${action || risk}`);
    }
  }
  if (!marketing.length && verdict?.why?.length) {
    marketing.push(...verdict.why.slice(0, 2).map((w) => `${w.seat}: ${cleanText(w.point)}`));
  }
  return { marketing, finance, operator };
}
function buildDefaultMarketing(st, verdict, domain, seatTips) {
  const optLabel =
    (st.options || []).find((o) => o.id === verdict?.recommended)?.label ||
    verdict?.recommended ||
    "the chosen path";
  if (domain.isEgypt && domain.isManufacturing) {
    return {
      core_channel: "Warm introductions via local Cairo/Alexandria ERPNext implementers and industrial cluster peers (10th of Ramadan, 6th of October, Alexandria, Suez), backed by a 30-to-60 day single-line pilot.",
      positioning_hook: `Quantified cost visibility and scrap/delay reduction in EGP before asking for an annual upfront contract (${optLabel}).`,
      cadence: "5 direct warm partner/factory owner conversations per week + 1 documented before/after EGP ROI case study per pilot.",
      tactics: [
        "Price and present ROI in EGP (target EGP 20,000–50,000/mo reporting or annual bundle aligned to local budgets).",
        "Treat LinkedIn (~35% decision-maker coverage) as credibility proof, not the primary closing channel.",
        "Offer a 30–60 day single-production-line pilot with a clear cash-saved kill gate before annual commitment.",
        ...seatTips.marketing.slice(0, 3),
      ],
    };
  }
  if (domain.isSaas) {
    return {
      core_channel: "Founder-led proof content, customer referrals, and high-intent direct outreach around the sharpest customer pain.",
      positioning_hook: `Lead with the measurable customer outcome behind "${optLabel}" — sell the result, not software features.`,
      cadence: "Daily organic proof posts from real customer conversations; amplify only pieces that over-index organically.",
      tactics: [
        "Tag every new lead by source from Day 1 so acquisition spend follows proven conversion.",
        "Collect annual prepay or onboarding fees up front to fund CAC within 30 days.",
        "Talk to churned or lost prospects weekly and turn their exact objections into your landing-page copy.",
        ...seatTips.marketing.slice(0, 3),
      ],
    };
  }
  return {
    core_channel: "Direct founder outreach + proof-driven organic distribution where your buyers already gather.",
    positioning_hook: `Anchor the offer around "${optLabel}" with clear before-and-after proof and low friction to say yes.`,
    cadence: "100 primary outreach or content actions over the next 14 days; double down only on messages that earn replies.",
    tactics: [
      "Give away your sharpest diagnostic or checklist free as a narrow lead magnet that reveals the core paid problem.",
      "Do not discount the core price; change terms (payment timing, scope, guarantee) to close.",
      "Ask satisfied customers for one named referral right after their biggest win.",
      ...seatTips.marketing.slice(0, 3),
    ],
  };
}
function buildDefaultFinance(verdict, domain, seatTips) {
  const opt = verdict?.optimization || {};
  const p10Text = opt.p10Downside
    ? Object.entries(opt.p10Downside).map(([k, v]) => `${k}: ${v}/10`).join(" · ")
    : "Stress-test every new fixed cost against a 30% revenue dip.";
  return {
    runway_rule: "Maintain a strict cash floor (at least 6–12 months of core operating burn) before committing to irreversible fixed overhead.",
    unit_economics_target: domain.isSaas
      ? "LTV:CAC >= 3:1 (6:1+ if sales/onboarding are manual), 30-day gross cash >= 2x (CAC + COGS), and monthly logo churn <= 2%."
      : "Gross margin >= 60% after delivery labor, cash collected up front or in milestone tranches, and payback inside 30–90 days.",
    capital_tips: [
      `P10 Downside Guardrail: ${p10Text}`,
      "Separate bank-verified baseline numbers from [ASSUMPTION] projections before hiring or spending on ads.",
      "Treat annual prepay or deposits as pulled-forward obligations—reserve fulfillment cash rather than spending it like profit.",
      "Never discount without a trade (annual commitment, testimonial, case study, or reduced scope).",
      ...seatTips.finance.slice(0, 3),
    ],
  };
}
function buildTinyTweaks(verdict) {
  const steps = Array.isArray(verdict?.next_steps) ? verdict.next_steps : [];
  const tweaks = steps.slice(0, 4).map((s, idx) => ({
    id: `tweak-${idx + 1}`,
    step: `${s.when ? `[${s.when}] ` : ""}${cleanText(s.action)}`,
    why_tiny: "Small, concrete, time-boxed action you can finish today or this week to generate real-world evidence.",
    evidence_metric: "Mark complete + log one sentence of real feedback in Founder Memory.",
  }));
  if (verdict?.cheapest_test) {
    tweaks.unshift({
      id: "tweak-test",
      step: `Run the cheapest 7-day test: ${cleanText(verdict.cheapest_test)}`,
      why_tiny: "Reversible, zero-regret experiment that replaces guessing with hard evidence.",
      evidence_metric: "Record exact count (calls made, yeses, objections) regardless of outcome.",
    });
  }
  if (!tweaks.length) {
    tweaks.push({
      id: "tweak-1",
      step: "Spend 15 minutes writing the single riskiest assumption on paper and design one conversation to test it today.",
      why_tiny: "Impossible to fail in 15 minutes; motion breaks analysis paralysis.",
      evidence_metric: "Log the outcome in your action tracker.",
    });
  }
  return tweaks;
}
/** Build a complete, schema-stable Business Plan object from session state + verdict + optional AI enhancement. */
export function buildBusinessPlan({ st, verdict, aiPlan = null, memory = null, sessionId = "" }) {
  const mem = memory || loadMemory();
  const domain = detectDomain(st || {});
  const lastRound = st.rounds?.at(-1) || 2;
  const seatTips = collectSeatTips(st, verdict, lastRound);
  const optObj = (st.options || []).find((o) => o.id === verdict?.recommended);
  const recName = optObj ? `Option ${optObj.id}: ${optObj.label}` : `Option ${verdict?.recommended || "A"}`;
  const defaultMkt = buildDefaultMarketing(st, verdict, domain, seatTips);
  const defaultFin = buildDefaultFinance(verdict, domain, seatTips);
  const defaultTweaks = buildTinyTweaks(verdict);
  const rawOpTips = [
    ...(seatTips.operator || []),
    ...(verdict?.conditions || []).slice(0, 3).map((c) => `Gate condition: ${cleanText(c)}`),
    verdict?.kill_criteria ? `Kill criterion: ${cleanText(verdict.kill_criteria)}` : "",
  ].filter(Boolean);
  const milestones = Array.isArray(aiPlan?.milestones) && aiPlan.milestones.length
    ? aiPlan.milestones
    : [
        {
          window: "Days 1–7",
          goal: cleanText(verdict?.cheapest_test || verdict?.next_steps?.[0]?.action || "Validate the core assumption"),
          owner: mem.profile?.name || "Founder",
          metric: "Logged test results & customer feedback",
        },
        {
          window: "Days 8–30",
          goal: cleanText(verdict?.conditions?.[0] || verdict?.next_steps?.[1]?.action || "Clear primary readiness gate"),
          owner: mem.profile?.name || "Founder",
          metric: "Cash floor preserved & conversion baseline verified",
        },
        {
          window: "Days 31–90",
          goal: cleanText(verdict?.revisit || "Review unit economics and scale only if gates hold"),
          owner: mem.profile?.name || "Founder",
          metric: "Positive payback & retention above threshold",
        },
      ];
  const tinyTweaks = Array.isArray(aiPlan?.tiny_tweaks) && aiPlan.tiny_tweaks.length
    ? aiPlan.tiny_tweaks.map((t, i) => ({ id: `tweak-${i + 1}`, ...t }))
    : defaultTweaks;
  const founderBrief = retrieveFounderContext(mem, `${st.decision || ""} ${st.title || ""}`, 900);
  return {
    version: 1,
    sessionId: sessionId || st.id || "",
    generatedAt: new Date().toISOString(),
    title: st.title || "Roast Room Business Plan",
    decision: st.decision || st.prompt || "",
    recommendedOption: verdict?.recommended || "",
    recommendedLabel: recName,
    verdictLabel: verdict?.label || "GO WITH CONDITIONS",
    executive_summary:
      cleanText(aiPlan?.executive_summary) ||
      `${verdict?.label || "Decision"} — ${cleanText(verdict?.call)} Built for ${recName} with council confidence ${verdict?.confidence ?? "-"}/10 and spread ${verdict?.spread ?? "-"}.`,
    value_proposition:
      cleanText(aiPlan?.value_proposition) ||
      `Focus on what customers will still want in 10 years: deliver measurable value on "${recName}" without diluting focus or risking ruin.`,
    target_customer:
      cleanText(aiPlan?.target_customer) ||
      (domain.isEgypt && domain.isManufacturing
        ? "Egyptian factory owners and operations/finance leaders in industrial clusters (10th of Ramadan, 6th of October, Alexandria, Suez)."
        : "Your highest-pain, highest-retention core customer segment defined in the council brief."),
    pricing_and_offer:
      cleanText(aiPlan?.pricing_and_offer) ||
      "Price on quantified value delivered, prefer upfront or annual commitments, and never discount without changing terms.",
    marketing_plan: {
      core_channel: cleanText(aiPlan?.marketing_plan?.core_channel) || defaultMkt.core_channel,
      positioning_hook: cleanText(aiPlan?.marketing_plan?.positioning_hook) || defaultMkt.positioning_hook,
      cadence: cleanText(aiPlan?.marketing_plan?.cadence) || defaultMkt.cadence,
      tactics: (aiPlan?.marketing_plan?.tactics?.length ? aiPlan.marketing_plan.tactics : defaultMkt.tactics).map(cleanText),
    },
    finance_plan: {
      runway_rule: cleanText(aiPlan?.finance_plan?.runway_rule) || defaultFin.runway_rule,
      unit_economics_target: cleanText(aiPlan?.finance_plan?.unit_economics_target) || defaultFin.unit_economics_target,
      capital_tips: (aiPlan?.finance_plan?.capital_tips?.length ? aiPlan.finance_plan.capital_tips : defaultFin.capital_tips).map(cleanText),
    },
    operator_tips: (aiPlan?.operator_tips?.length ? aiPlan.operator_tips : rawOpTips).map(cleanText),
    milestones,
    conditions: (verdict?.conditions || []).map(cleanText),
    cheapest_test: cleanText(verdict?.cheapest_test || ""),
    kill_criteria: cleanText(verdict?.kill_criteria || ""),
    revisit: cleanText(verdict?.revisit || ""),
    scores: verdict?.scores || {},
    optimization: verdict?.optimization || null,
    confidence_system: {
      personal_note:
        cleanText(aiPlan?.personal_motivation_note) ||
        "You already did the hard work of stress-testing this decision against world-class operators. Now your only job is the next tiny physical action—not waiting for fear to disappear.",
      principles: CONFIDENCE_PRINCIPLES,
      tiny_tweaks: tinyTweaks,
    },
    founder_context_used: founderBrief,
    market_grounding: groundSession(st),
    options: st.options || [],
    seats: st.seats || [],
    why: verdict?.why || [],
    minority: verdict?.minority || null,
  };
}
/** Render a standalone, responsive, print-ready HTML Business Plan with an interactive progress tracker. */
export function renderBusinessPlanHtml(plan) {
  const scoresRows = (plan.options || [])
    .map((o) => {
      const sc = plan.scores?.[o.id]?.score ?? "-";
      const prob = plan.optimization?.probBest?.[o.id];
      const p10 = plan.optimization?.p10Downside?.[o.id];
      const isLead = o.id === plan.recommendedOption;
      return `<tr class="${isLead ? "lead" : ""}">
        <td><strong>${esc(o.id)}</strong></td>
        <td>${esc(o.label)}</td>
        <td class="num"><strong>${esc(sc)}</strong>/10</td>
        <td class="num">${prob != null ? `${Math.round(prob * 100)}%` : "-"}</td>
        <td class="num">${p10 != null ? esc(p10) : "-"}</td>
      </tr>`;
    })
    .join("");
  const tweaksHtml = (plan.confidence_system?.tiny_tweaks || [])
    .map(
      (t, i) => `
      <label class="tweak-item" data-id="${esc(t.id || `tweak-${i}`)}">
        <input type="checkbox" class="tweak-check" data-tweak-id="${esc(t.id || `tweak-${i}`)}" />
        <div>
          <div class="tweak-step">${esc(t.step)}</div>
          <div class="tweak-meta"><b>Why tiny:</b> ${esc(t.why_tiny)} · <b>Track:</b> ${esc(t.evidence_metric)}</div>
        </div>
      </label>`
    )
    .join("");
  const principlesHtml = (plan.confidence_system?.principles || CONFIDENCE_PRINCIPLES)
    .map(
      (p) => `
      <div class="principle">
        <h4>${esc(p.title)}</h4>
        <p>${esc(p.text)}</p>
      </div>`
    )
    .join("");
  const storageKey = `roast-plan-${String(plan.sessionId || plan.title).replace(/[^a-z0-9_-]/gi, "")}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Business Plan · ${esc(plan.title)}</title>
  <style>
    :root {
      --bg: #07121c; --card: #0b1b29; --card2: #0f2436; --line: rgba(255,255,255,.10);
      --ink: #ffffff; --soft: #c9d1dc; --mute: #8fa0b5; --accent: #37bdf8; --go: #3fcf8e; --warn: #ff9025;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font: 400 15px/1.6 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--soft); }
    .wrap { max-width: 980px; margin: 0 auto; padding: 36px 22px 64px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; align-items: flex-end; border-bottom: 1px solid var(--line); padding-bottom: 20px; margin-bottom: 26px; }
    .kicker { font-size: 11px; text-transform: uppercase; letter-spacing: .14em; color: var(--accent); font-weight: 700; }
    h1 { margin: 6px 0 4px; color: var(--ink); font-size: clamp(24px, 3vw, 34px); line-height: 1.15; }
    .sub { color: var(--mute); font-size: 13px; margin: 0; }
    .badge { display: inline-block; padding: 8px 16px; border-radius: 10px; font-weight: 800; font-size: 14px; background: var(--go); color: #051b11; }
    .badge.warn { background: var(--warn); color: #1c1002; }
    .btn { background: #fff; color: #07121c; border: 0; border-radius: 999px; padding: 8px 16px; font-weight: 700; cursor: pointer; font-size: 13px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 20px; }
    .card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 20px 22px; margin-bottom: 18px; }
    .card h2 { margin: 0 0 12px; color: var(--ink); font-size: 18px; }
    .card h3 { margin: 14px 0 6px; color: var(--ink); font-size: 14px; text-transform: uppercase; letter-spacing: .06em; color: var(--accent); }
    ul, ol { margin: 0; padding-left: 20px; }
    li { margin-bottom: 7px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 9px 8px; border-bottom: 1px solid var(--line); text-align: left; }
    th { color: var(--mute); font-size: 11.5px; text-transform: uppercase; letter-spacing: .08em; }
    td.num, th.num { text-align: right; }
    tr.lead td { color: var(--ink); background: rgba(55,189,248,.07); }
    .principles { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-top: 12px; }
    .principle { background: var(--card2); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
    .principle h4 { margin: 0 0 6px; color: var(--accent); font-size: 14px; }
    .principle p { margin: 0; font-size: 13.5px; }
    .tweak-item { display: flex; gap: 12px; align-items: flex-start; background: var(--card2); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; cursor: pointer; }
    .tweak-item input { width: 18px; height: 18px; margin-top: 3px; accent-color: var(--go); }
    .tweak-item.done { opacity: .72; border-color: rgba(63,207,142,.45); }
    .tweak-item.done .tweak-step { text-decoration: line-through; color: var(--mute); }
    .tweak-step { font-weight: 600; color: var(--ink); }
    .tweak-meta { font-size: 12.5px; color: var(--mute); margin-top: 3px; }
    .prog-wrap { display: flex; align-items: center; gap: 12px; margin: 10px 0 14px; }
    .prog-bar { flex: 1; height: 8px; background: rgba(255,255,255,.08); border-radius: 999px; overflow: hidden; }
    .prog-bar i { display: block; height: 100%; width: 0%; background: var(--go); transition: width .25s ease; }
    .note-box { background: rgba(55,189,248,.08); border-left: 3px solid var(--accent); padding: 12px 14px; border-radius: 8px; color: var(--ink); margin-bottom: 14px; }
    footer { margin-top: 28px; font-size: 12px; color: var(--mute); text-align: center; border-top: 1px solid var(--line); padding-top: 16px; }
    @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } }
    @media print {
      body { background: #fff; color: #1f2937; }
      .card, .principle, .tweak-item { background: #fff; border-color: #d1d5db; color: #1f2937; }
      h1, h2, .tweak-step, tr.lead td { color: #111827; }
      .btn { display: none; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <div class="kicker">Roast Room · Decision &amp; Business Plan</div>
        <h1>${esc(plan.title)}</h1>
        <p class="sub">Generated ${esc((plan.generatedAt || "").slice(0, 10))} · ${esc(plan.recommendedLabel)}</p>
      </div>
      <div style="display:flex;gap:10px;align-items:center;">
        <span class="badge ${/RESHAPE|WAIT|DON'T/.test(plan.verdictLabel) ? "warn" : ""}">${esc(plan.verdictLabel)}</span>
        <button class="btn" onclick="window.print()">Print / Save PDF</button>
      </div>
    </header>
    <section class="card">
      <h2>1. Executive Decision &amp; Business Plan Summary</h2>
      <div class="note-box">${esc(plan.executive_summary)}</div>
      <div class="grid">
        <div>
          <h3>Core Value Proposition</h3>
          <p>${esc(plan.value_proposition)}</p>
          <h3>Target Customer</h3>
          <p>${esc(plan.target_customer)}</p>
        </div>
        <div>
          <h3>Offer &amp; Pricing Model</h3>
          <p>${esc(plan.pricing_and_offer)}</p>
          <h3>Cheapest 7-Day Validation Test</h3>
          <p>${esc(plan.cheapest_test || "Run a reversible 7-day validation test before scaling spend.")}</p>
        </div>
      </div>
      <table>
        <thead><tr><th>Opt</th><th>Option Description</th><th class="num">Weighted Score</th><th class="num">Monte Carlo Win %</th><th class="num">P10 Downside</th></tr></thead>
        <tbody>${scoresRows}</tbody>
      </table>
    </section>
    <div class="grid">
      <section class="card">
        <h2>2. Marketing Playbook for This Decision</h2>
        <h3>Primary Channel</h3>
        <p>${esc(plan.marketing_plan?.core_channel)}</p>
        <h3>Positioning Hook</h3>
        <p>${esc(plan.marketing_plan?.positioning_hook)}</p>
        <h3>Execution Cadence</h3>
        <p>${esc(plan.marketing_plan?.cadence)}</p>
        <h3>Marketing Actions</h3>
        <ul>${(plan.marketing_plan?.tactics || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      </section>
      <section class="card">
        <h2>3. Finance &amp; Capital Guardrails</h2>
        <h3>Runway &amp; Cash Floor</h3>
        <p>${esc(plan.finance_plan?.runway_rule)}</p>
        <h3>Unit Economics Target</h3>
        <p>${esc(plan.finance_plan?.unit_economics_target)}</p>
        <h3>Finance &amp; Pricing Rules</h3>
        <ul>${(plan.finance_plan?.capital_tips || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      </section>
    </div>
    <div class="grid">
      <section class="card">
        <h2>4. 30 / 60 / 90-Day Milestones</h2>
        <ul>${(plan.milestones || []).map((m) => `<li><b>${esc(m.window)}:</b> ${esc(m.goal)} <span class="sub">(${esc(m.owner)} · Metric: ${esc(m.metric)})</span></li>`).join("")}</ul>
        <h3>Hard Conditions</h3>
        <ol>${(plan.conditions || []).map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
      </section>
      <section class="card">
        <h2>5. Operator Tips, Blind Spots &amp; Kill Criteria</h2>
        <ul>${(plan.operator_tips || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        <h3>Kill Criteria</h3>
        <p>${esc(plan.kill_criteria || "Stop or pivot immediately if the 7-day test fails its threshold.")}</p>
        <h3>Revisit Trigger</h3>
        <p>${esc(plan.revisit || "Review after 30 days with objective scorecard numbers.")}</p>
      </section>
    </div>
    <section class="card">
      <h2>6. Action Confidence Engine (Move Forward Without Waiting for Fear to Vanish)</h2>
      <div class="note-box">${esc(plan.confidence_system?.personal_note)}</div>
      <div class="principles">${principlesHtml}</div>
      <h3 style="margin-top:20px;">Tiny Tweaks &amp; Evidence Tracker (Progress Saved Locally)</h3>
      <div class="prog-wrap">
        <span id="progText" style="font-weight:700;color:#fff;">0% complete</span>
        <div class="prog-bar"><i id="progFill"></i></div>
      </div>
      <div id="tweakList">${tweaksHtml}</div>
    </section>
    <footer>
      Simulated council advisors built from public work. They are not the people and do not speak for them.
    </footer>
  </div>
  <script>
    (function(){
      var key = ${JSON.stringify(storageKey)};
      var saved = {};
      try { saved = JSON.parse(localStorage.getItem(key) || "{}"); } catch(e) {}
      var checks = Array.prototype.slice.call(document.querySelectorAll(".tweak-check"));
      function refresh() {
        var done = 0;
        checks.forEach(function(cb) {
          var id = cb.getAttribute("data-tweak-id");
          cb.checked = !!saved[id];
          cb.closest(".tweak-item").classList.toggle("done", cb.checked);
          if (cb.checked) done++;
        });
        var pct = checks.length ? Math.round((done / checks.length) * 100) : 0;
        document.getElementById("progText").textContent = done + " of " + checks.length + " actions done (" + pct + "%) — Evidence logged";
        document.getElementById("progFill").style.width = pct + "%";
      }
      checks.forEach(function(cb) {
        cb.addEventListener("change", function() {
          saved[cb.getAttribute("data-tweak-id")] = cb.checked;
          try { localStorage.setItem(key, JSON.stringify(saved)); } catch(e) {}
          refresh();
        });
      });
      refresh();
    })();
  </script>
</body>
</html>`;
}
/** Build or load the Business Plan directly from a session folder on disk (used by CLI & HTTP API). */
export function loadOrBuildSessionPlan(sessionDir) {
  const dir = path.resolve(sessionDir);
  const jsonPath = path.join(dir, "business-plan.json");
  if (fs.existsSync(jsonPath)) {
    try {
      return JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    } catch { /* fall through and rebuild */ }
  }
  loadRoster();
  let st = { title: path.basename(dir), decision: "", brief: "", options: [], weights: {}, seats: [], rounds: [], cards: { 1: {}, 2: {}, 3: {} } };
  let verdict = null;
  const eventsPath = path.join(dir, "events.json");
  if (fs.existsSync(eventsPath)) {
    try {
      const ej = JSON.parse(fs.readFileSync(eventsPath, "utf8"));
      const setupEv = (ej.events || []).find((e) => e.type === "setup");
      const verdictEv = [...(ej.events || [])].reverse().find((e) => e.type === "verdict");
      if (setupEv) {
        st.title = setupEv.title || ej.title || st.title;
        st.decision = setupEv.decision || ej.prompt || "";
        st.brief = setupEv.brief || "";
        st.options = setupEv.options || [];
        st.weights = setupEv.weights || {};
        st.seats = setupEv.seats || [];
      }
      for (const ev of ej.events || []) {
        if (ev.type === "seat_done" && ev.round && ev.seat) {
          st.cards[ev.round] = st.cards[ev.round] || {};
          st.cards[ev.round][ev.seat] = { text: ev.text || "", parsed: ev.parsed || parseCard(ev.text || "", st.options.map((o) => o.id)) };
          if (!st.rounds.includes(ev.round)) st.rounds.push(ev.round);
        }
      }
      if (verdictEv?.verdict) verdict = verdictEv.verdict;
    } catch {}
  }
  const councilPath = path.join(dir, "council.json");
  if (!st.options.length && fs.existsSync(councilPath)) {
    const c = JSON.parse(fs.readFileSync(councilPath, "utf8"));
    st.title = c.title || st.title;
    st.decision = c.decision || st.decision;
    st.brief = c.brief || st.brief;
    st.options = c.options || [];
    st.weights = c.weights || {};
    st.seats = c.seats || [];
  }
  const briefPath = path.join(dir, "brief.md");
  if (!st.options.length && fs.existsSync(briefPath)) {
    const md = fs.readFileSync(briefPath, "utf8");
    st.title = (md.match(/^#\s+(.+)$/m) || [])[1]?.trim() || st.title;
    st.decision = (md.match(/^Asked:\s*(.+)$/m) || md.match(/\*\*Decision:\*\*\s*(.+)$/m) || [])[1]?.trim() || st.title;
    st.brief = md.slice(0, 600);
    st.options = [...md.matchAll(/^-\s*([A-D]):\s*(.+)$/gm)].map((m) => ({ id: m[1], label: m[2].trim() }));
    for (const m of md.matchAll(/^\|\s*([^|\n]+?)\s*\|\s*(\d+)\s*\|\s*([^|\n]*)\|/gm)) {
      if (/^seat$/i.test(m[1].trim()) || /^-+$/.test(m[1].trim())) continue;
      const s = seatIn(m[1].trim());
      if (s) {
        st.seats.push(s.key);
        st.weights[s.key] = { weight: Number(m[2]), reason: m[3].trim() };
      }
    }
  }
  const optIds = st.options.map((o) => o.id);
  for (const n of [1, 2, 3]) {
    const rf = path.join(dir, `round-${n}.md`);
    if (!fs.existsSync(rf)) continue;
    const md = fs.readFileSync(rf, "utf8");
    const heads = [...md.matchAll(/^#{2,3}[ \t]+(.+)$/gm)];
    for (let i = 0; i < heads.length; i++) {
      if (/chair/i.test(heads[i][1])) continue;
      const seat = seatIn(heads[i][1]);
      if (!seat) continue;
      const start = heads[i].index + heads[i][0].length;
      const end = heads[i + 1] ? heads[i + 1].index : md.length;
      const text = md.slice(start, end).trim();
      st.cards[n] = st.cards[n] || {};
      if (!st.cards[n][seat.key]) {
        st.cards[n][seat.key] = { text, parsed: parseCard(text, optIds) };
      }
    }
    if (Object.keys(st.cards[n] || {}).length && !st.rounds.includes(n)) st.rounds.push(n);
  }
  st.rounds.sort((a, b) => a - b);
  const verdictJsonPath = path.join(dir, "verdict.json");
  if (!verdict && fs.existsSync(verdictJsonPath)) {
    try { verdict = JSON.parse(fs.readFileSync(verdictJsonPath, "utf8")); } catch {}
  }
  if (!verdict && st.options.length && st.rounds.length) {
    const optRes = runOptimization(buildOptimizationInput(st, st.rounds.at(-1)));
    const scores = Object.fromEntries((optRes.scores || []).map((x) => [x.id, { score: x.score, math: x.math }]));
    verdict = {
      label: optRes.band,
      call: `Recommended Option ${optRes.recommended}.`,
      recommended: optRes.recommended,
      scores,
      confidence: optRes.confidence,
      spread: optRes.spread,
      conditions: [],
      next_steps: [],
      cheapest_test: "",
      kill_criteria: "",
      revisit: "",
      optimization: {
        probBest: optRes.probBest,
        p10Downside: optRes.p10Downside,
        sensitivity: optRes.sensitivity,
        ruinVetoed: optRes.ruinVetoed,
      },
    };
  }
  // Merge progress state if present
  const plan = buildBusinessPlan({ st, verdict: verdict || {}, sessionId: path.basename(dir) });
  const progPath = path.join(dir, "plan-progress.json");
  if (fs.existsSync(progPath)) {
    try { plan.progress = JSON.parse(fs.readFileSync(progPath, "utf8")); } catch {}
  }
  return plan;
}
export function writeSessionPlanFiles(dir, plan) {
  fs.mkdirSync(dir, { recursive: true });
  const jsonTarget = path.join(dir, "business-plan.json");
  const htmlTarget = path.join(dir, "business-plan.html");
  const tmpJson = `${jsonTarget}.tmp`;
  fs.writeFileSync(tmpJson, JSON.stringify(plan, null, 2) + "\n", "utf8");
  fs.renameSync(tmpJson, jsonTarget);
  const tmpHtml = `${htmlTarget}.tmp`;
  fs.writeFileSync(tmpHtml, renderBusinessPlanHtml(plan), "utf8");
  fs.renameSync(tmpHtml, htmlTarget);
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const target = process.argv[2];
  if (!target) {
    console.error("usage: node app/lib/business-plan.mjs <session-folder>");
    process.exit(2);
  }
  const dir = path.resolve(target);
  const plan = loadOrBuildSessionPlan(dir);
  writeSessionPlanFiles(dir, plan);
  console.log(JSON.stringify({ ok: true, dir, title: plan.title, html: path.join(dir, "business-plan.html") }, null, 2));
}


