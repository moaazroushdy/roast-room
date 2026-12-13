import test from "node:test";
import assert from "node:assert/strict";
import { routeSeats, forcedRanking, hedgingPenalty, validateChairVerdict, doorType, calibrateConfidence, validateBaseRate } from "../app/lib/decision-engine.mjs";
import { valueEquation, unitEconomics, rankChannels, buildGtmArtifact } from "../app/lib/marketing-output.mjs";

test("router picks 5-7 seats, red-team always, never all 16", () => {
  const r = routeSeats("Should I build a todo app with AI for Egyptian SME owners, pricing and marketing?");
  assert.ok(r.seats.length >= 5 && r.seats.length <= 7);
  assert.ok(r.seats.includes("red-team"));
  assert.ok(r.seats.length < 16);
  assert.ok(r.seats.includes("egyptian-industrialist"));
});

test("forced ranking has no ties and is deterministic", () => {
  const options = [{id:"A",label:"a",ruinRisk:.2,reversibility:.9},{id:"B",label:"b",ruinRisk:.8,reversibility:.2}];
  const cards = [{seat:"x",weight:1,confidence:.8,scores:{A:7,B:7}}];
  const { ranking, winner } = forcedRanking(options, cards);
  assert.equal(winner.id, "A"); // tie broken by lower ruin
  assert.deepEqual(ranking.map(r=>r.rank), [1,2]);
});

test("hedging is penalized; numeric dated kill-aware card is not", () => {
  assert.ok(hedgingPenalty("maybe both are good, it depends").penalty >= 2);
  assert.equal(hedgingPenalty("Ship by 2026-12-20, target 5 paying, kill if CAC > 750").penalty, 0);
});

test("chair verdict gate rejects vague, accepts decisive", () => {
  assert.equal(validateChairVerdict({decision:"do A or B"}).valid, false);
  const ok = validateChairVerdict({ decision:"Pre-sell niche pilot, do not build generic app",
    owner:"Moaaz", deadline:"2026-12-27", first48h:["Interview 5 owners"],
    dissent:[{seat:"graham",verbatim:"Niche may be too small."}],
    killCriteria:[{metric:"<3 paid deposits",by:"2026-12-27"}] });
  assert.equal(ok.valid, true, ok.errors.join(";"));
});

test("door type and calibration and base-rate tagging", () => {
  assert.equal(doorType({cashAtRiskPct:40}).door, "one-way");
  assert.equal(doorType({cashAtRiskPct:5}).door, "two-way");
  assert.ok(calibrateConfidence(0.99, 0.3) < 0.99);
  assert.equal(validateBaseRate({claim:"x",rate:.1}).usableAsFact, false);
});

test("unit economics math", () => {
  const e = unitEconomics({priceMonthly:299,grossMarginPct:80,churnMonthlyPct:8,cac:750,fixedCostsMonthly:15000});
  assert.equal(e.grossPerMonth, 239.2);
  assert.equal(e.ltvGross, 2990);
  assert.equal(e.ltvToCac, 3.99);
  assert.equal(e.breakEvenCustomers, 63);
  assert.equal(e.breakEvenRoas, 1.25);
});

test("value equation + channel ranking + GTM artifact validation", () => {
  assert.ok(valueEquation({dreamOutcome:9,likelihood:7,timeDelay:3,effort:2}).score > 40);
  const ch = rankChannels([{name:"ads",attention:5,intent:5,costPerTest:100},{name:"direct",attention:8,intent:9,costPerTest:10}]);
  assert.equal(ch[0].name, "direct");
  const g = buildGtmArtifact({ icp:"Egyptian SME sales owners", painfulProblem:"follow-ups lost in WhatsApp",
    offer:"Arabic voice note to task + reminder", pricingAnchor:"299 EGP/mo [ASSUMPTION]",
    valueInputs:{dreamOutcome:8,likelihood:6,timeDelay:3,effort:2},
    economicsInputs:{priceMonthly:299,grossMarginPct:80,churnMonthlyPct:8,cac:750,fixedCostsMonthly:15000},
    channels:[{name:"direct WhatsApp outreach",attention:8,intent:9,costPerTest:10,firstTest:"20 owners",killMetric:"<3 deposits by 2026-12-27"}],
    roadmap:{day7:{goal:"10 interviews"},day30:{goal:"5 paying"},day60:{goal:"20 paying"},day90:{goal:"63 paying break-even"}},
    killCriteria:[{metric:"<3 paid deposits",by:"2026-12-27"}] });
  assert.equal(g.valid, true, g.errors.join(";"));
});
