// Decision sharpness layer for Roast Room (fork addition, MIT).
// Pure functions, zero dependencies. No invented stats: base rates must
// carry a source or be tagged [ASSUMPTION] by validateBaseRate().

export const SEATS = [
  "bezos","blakely","buffett","egyptian-industrialist","garyvee","graham",
  "hormozi","leila","martell","middleeast-saas","musk","naval",
  "quant-auditor","red-team","sanchez","wickman",
];

const ROUTES = {
  pricing:   ["hormozi","leila","garyvee","buffett","quant-auditor","red-team"],
  marketing: ["garyvee","hormozi","blakely","leila","sanchez","red-team"],
  product:   ["graham","bezos","musk","martell","naval","red-team"],
  regional:  ["egyptian-industrialist","middleeast-saas","hormozi","buffett","quant-auditor","red-team"],
  finance:   ["buffett","quant-auditor","sanchez","naval","bezos","red-team"],
  ops:       ["wickman","martell","leila","bezos","quant-auditor","red-team"],
  default:   ["bezos","graham","hormozi","buffett","quant-auditor","red-team"],
};

const KEYWORDS = {
  pricing: ["price","pricing","offer","charge","discount","package","سعر","تسعير","عرض"],
  marketing: ["marketing","ads","channel","content","brand","launch","gtm","تسويق","اعلان","قناة"],
  product: ["product","app","feature","build","mvp","startup","todo","منتج","تطبيق"],
  regional: ["egypt","egyptian","mena","gulf","saudi","arabic","مصر","الخليج","عربي"],
  finance: ["invest","cash","runway","buy","acquire","loan","استثمار","سيولة"],
  ops: ["hire","hiring","team","operations","process","توظيف","فريق","تشغيل"],
};

export function classifyDecision(text = "") {
  const t = String(text).toLowerCase();
  let best = "default", bestHits = 0;
  for (const [type, words] of Object.entries(KEYWORDS)) {
    const hits = words.filter(w => t.includes(w)).length;
    if (hits > bestHits) { best = type; bestHits = hits; }
  }
  return best;
}

// Efficiency: 5-7 relevant seats, red-team always, never all 16 by default.
export function routeSeats(text = "", { maxSeats = 7, tokenBudget = 120000 } = {}) {
  const type = classifyDecision(text);
  let seats = [...ROUTES[type]];
  // A regional signal inside any decision swaps in the regional seats first.
  if (/egypt|mena|gulf|arabic|مصر|الخليج|عربي/.test(String(text).toLowerCase())) {
    seats = [...new Set(["egyptian-industrialist","middleeast-saas",...seats])];
  }
  if (!seats.includes("red-team")) seats.push("red-team");
  seats = seats.slice(0, Math.max(5, Math.min(7, maxSeats)));
  if (!seats.includes("red-team")) seats[seats.length - 1] = "red-team";
  const perSeat = Math.floor(tokenBudget / seats.length);
  return { type, seats, tokenBudget, perSeatTokenBudget: perSeat,
           brainCache: "load _hot.md once per seat per session; cache by seat+sha" };
}

const HEDGES = ["maybe","perhaps","might","could possibly","it depends","on one hand",
  "both are good","either way","probably fine","synergy","leverage opportunities",
  "ربما","يمكن","على حسب","الاتنين كويسين"];

// Scoring penalizes hedging, missing numbers, missing deadline.
export function hedgingPenalty(cardText = "") {
  const t = String(cardText).toLowerCase();
  const hedgeHits = HEDGES.filter(h => t.includes(h)).length;
  const hasNumber = /\d/.test(t);
  const hasDeadline = /\b(20\d\d-\d\d-\d\d|day \d+|within \d+|by \w+day)\b/.test(t);
  const hasKill = /kill|pivot|stop if|اقتل|اوقف/.test(t);
  let penalty = Math.min(3, hedgeHits * 0.5);
  if (!hasNumber) penalty += 1;
  if (!hasDeadline) penalty += 0.5;
  if (!hasKill) penalty += 0.5;
  return { penalty: Math.round(penalty * 10) / 10, hedgeHits, hasNumber, hasDeadline, hasKill };
}

// Forced ranking: no ties in output. Tie-break: lower ruin, then more
// reversible, then higher worst-seat score, then option id (deterministic).
export function forcedRanking(options, seatCards) {
  // options: [{id,label,ruinRisk:0..1,reversibility:0..1}]
  // seatCards: [{seat,weight,confidence:0..1,scores:{optionId:0..10},text}]
  const rows = options.map(o => {
    let num = 0, den = 0, worst = 10, spreadScores = [];
    for (const c of seatCards) {
      const s = c.scores?.[o.id];
      if (typeof s !== "number") continue;
      const w = (c.weight ?? 1) * (0.5 + 0.5 * (c.confidence ?? 0.5));
      num += w * s; den += w; worst = Math.min(worst, s); spreadScores.push(s);
    }
    const raw = den ? num / den : 0;
    const spread = spreadScores.length ? Math.max(...spreadScores) - Math.min(...spreadScores) : 0;
    return { id: o.id, label: o.label, score: Math.round(raw * 100) / 100,
             worst, spread, ruinRisk: o.ruinRisk ?? 0.5, reversibility: o.reversibility ?? 0.5 };
  });
  rows.sort((a, b) =>
    b.score - a.score || a.ruinRisk - b.ruinRisk ||
    b.reversibility - a.reversibility || b.worst - a.worst ||
    String(a.id).localeCompare(String(b.id)));
  rows.forEach((r, i) => { r.rank = i + 1; });
  const margin = rows.length > 1 ? Math.round((rows[0].score - rows[1].score) * 100) / 100 : null;
  return { ranking: rows, winner: rows[0] ?? null, margin,
           decisive: margin !== null && margin >= 0.5 };
}

export function doorType({ reversible = true, cashAtRiskPct = 0, reputationAtRisk = false, keyHire = false } = {}) {
  const oneWay = !reversible || cashAtRiskPct >= 25 || reputationAtRisk || keyHire;
  return { door: oneWay ? "one-way" : "two-way",
           speed: oneWay ? "slow down, cheapest test first, pre-mortem required"
                         : "decide at ~70% information, move now, review on date" };
}

export function validateBaseRate({ claim, rate, source } = {}) {
  const tagged = typeof source === "string" && source.trim().length > 0;
  return { claim, rate, source: tagged ? source : "[ASSUMPTION] no source supplied",
           usableAsFact: tagged && !/assumption/i.test(source) };
}

// Shrink extreme confidence toward the base rate (calibration, not bravado).
export function calibrateConfidence(confidence, baseRate = 0.5) {
  const c = Math.min(0.99, Math.max(0.01, confidence));
  const b = Math.min(0.99, Math.max(0.01, baseRate));
  return Math.round((0.7 * c + 0.3 * b) * 1000) / 1000;
}

export function preMortem(decision, failureModes = []) {
  return {
    decision,
    prompt: `It is 90 days later and "${decision}" failed. Write the autopsy before spending.`,
    failureModes: failureModes.map(f => ({
      mode: f.mode, earlySignal: f.earlySignal ?? "MISSING DATA",
      killTrigger: f.killTrigger ?? "MISSING DATA: numeric trigger + date required",
    })),
    valid: failureModes.length >= 3 && failureModes.every(f => f.earlySignal && f.killTrigger),
  };
}

// Chair verdict gate: ONE decision, owner, deadline, 48h actions, dissent verbatim.
export function validateChairVerdict(v = {}) {
  const errors = [];
  if (!v.decision || / or | either /i.test(v.decision)) errors.push("decision must be ONE choice, no 'or/either'");
  if (!v.owner) errors.push("owner required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.deadline ?? "")) errors.push("deadline must be YYYY-MM-DD");
  if (!Array.isArray(v.first48h) || v.first48h.length < 1) errors.push("first48h actions required");
  if (!Array.isArray(v.dissent)) errors.push("dissent array required (may be empty only if unanimous)");
  if (Array.isArray(v.dissent) && v.dissent.some(d => !d.seat || !d.verbatim)) errors.push("dissent must be {seat, verbatim}");
  if (!Array.isArray(v.killCriteria) || !v.killCriteria.length) errors.push("killCriteria required");
  if (Array.isArray(v.killCriteria) && v.killCriteria.some(k => !/\d/.test(k.metric ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(k.by ?? "")))
    errors.push("each kill criterion needs a numeric metric and a by-date");
  return { valid: errors.length === 0, errors };
}
