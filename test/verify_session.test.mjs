import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const { verifySession } = await import("../app/lib/verify_session.mjs");
// Build a synthetic session folder in a temp dir.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "roast-verify-"));
const session = path.join(tmp, "2026-01-01-test-decision");
fs.mkdirSync(session, { recursive: true });
fs.writeFileSync(path.join(session, "brief.md"), `# Brief\n**Decision:** Should we raise prices?\n**Options:** A, B, C\n`);
fs.writeFileSync(
  path.join(session, "council.json"),
  JSON.stringify({
    title: "Raise prices",
    decision: "Should we raise prices?",
    brief: "MRR $40k, growing 4% a month. Gross margin 82%. $180k in the bank.",
    options: [
      { id: "A", label: "Raise for everyone now" },
      { id: "B", label: "Raise for new clients only" },
      { id: "C", label: "Keep $2,000" },
    ],
    assumptions: ["close rate 50% (assumed)"],
    weights: { hormozi: { weight: 3, reason: "pricing" }, bezos: { weight: 2, reason: "strategy" } },
    seats: ["hormozi", "bezos"],
  }),
);
// Round 1: valid quote (S145 appears in brains), a consistent number ($40k MRR), valid schema.
fs.writeFileSync(
  path.join(session, "round-1.md"),
  `## HORMIZI\nSEAT: HORMIZI\nSTANCE: Conditional yes\nOPTION SCORES: A 7/10 · B 8/10 · C 4/10\nPILLAR SCORE: 8\nCONFIDENCE: 4\nRUIN RISK: possible\nDOOR: two-way\nTHE CALL: Raise for new clients only.\nWHY: 1. Value Equation (S145): raising price lifts LTV.\n"Once you cross the threshold of profitability, however low, your runway becomes infinite." (S145)\nMRR is $40k and growing 4% a month.\n## BEEZOS\nSEAT: BEEZOS\nSTANCE: Conditional yes\nOPTION SCORES: A 6/10 · B 7/10 · C 5/10\nPILLAR SCORE: 7\nCONFIDENCE: 3\nRUIN RISK: none\nDOOR: two-way\nTHE CALL: Pilot first.\nWHY: 1. Type 1 and Type 2 decisions (S080): this is a two-way door.\n`,
);
fs.writeFileSync(path.join(session, "verdict.md"), `# Verdict\n**Label:** GO WITH CONDITIONS\n**The call:** Pilot first.\n**Recommended:** B\nOption scores: A 6.5 · B 7.2 · C 4.8\n**Confidence:** 7/10\n**Cheapest test:** 10 homes, 14 days\n**Kill criteria:** Fewer than 7 of 10 homes show reduced visits\n`);
const report = verifySession(session);
console.log(JSON.stringify(report, null, 2));
// Tier 1: quote provenance — S145 exists in brains; S080 exists too.
assert.ok(report.tiers[0].ok, "tier 1 quotes should pass");
assert.ok(report.tiers[0].bad.length === 0, `no bad quotes, got ${JSON.stringify(report.tiers[0].bad)}`);
// Tier 2: numerical consistency — $40k MRR matches brief, no contradiction.
assert.ok(report.tiers[1].ok, "tier 2 numerical should pass");
// Tier 3: schema completeness — all scores in range, has rationale.
assert.ok(report.tiers[2].ok, "tier 3 schema should pass");
assert.ok(report.summary.verified, "overall verified");
console.log("ALL VERIFY_SESSION TESTS PASSED");



