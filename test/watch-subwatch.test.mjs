import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { SESSIONS_DIR } from "../app/lib/env.mjs";
import * as watch from "../app/lib/watch.mjs";
const id = `9999-12-31-subwatch-${Date.now().toString(36)}`;
const dir = path.join(SESSIONS_DIR, id);
try {
  fs.mkdirSync(dir, { recursive: true });
  watch.startWatching();
  fs.writeFileSync(path.join(dir, "council.json"), JSON.stringify({
    title: "Subwatch test",
    decision: "Test subfolder watcher",
    mode: "quick",
    options: [{ id: "A", label: "Do A" }, { id: "B", label: "Do B" }],
    weights: { bezos: { weight: 2, reason: "strat" }, hormozi: { weight: 3, reason: "price" } },
    seats: ["bezos", "hormozi"],
    brief: "Test brief.",
    assumptions: [],
  }));
  fs.writeFileSync(path.join(dir, "round-1.md"), `
## 1. Bezos
SEAT: BEZOS
STANCE: Yes
### WHY
1. Type 1 and Type 2 decisions (S063).
OPTION SCORES: A 7/10 · B 4/10
PILLAR SCORE: 7/10
CONFIDENCE: 4/5
RUIN RISK: none
DOOR: two-way
THE CALL: Do A.
## 2. Hormozi
SEAT: HORMOZI
STANCE: Yes
### WHY
1. Value Equation (S115).
OPTION SCORES: A 8/10 · B 3/10
PILLAR SCORE: 8/10
CONFIDENCE: 5/5
RUIN RISK: none
DOOR: two-way
THE CALL: Do A.
`);
  await new Promise((r) => setTimeout(r, 250));
  watch.scan();
  const live = watch.getLive(id);
  assert.ok(live, "live session must be detected");
  assert.ok(live.events.some((e) => e.type === "setup"), "setup event must be emitted");
  assert.ok(live.events.some((e) => e.type === "round_done" && e.round === 1), "round 1 must complete even with internal ### WHY headings");
  // Verify progression advances past skipped cruxes.json when round-2.md + verdict.json land
  fs.writeFileSync(path.join(dir, "round-2.md"), `
## Bezos
SEAT: BEZOS
I DISAGREE MOST WITH: Hormozi.
STANCE: Yes
OPTION SCORES: A 8/10 · B 3/10
PILLAR SCORE: 8/10
CONFIDENCE: 4/5
RUIN RISK: none
DOOR: two-way
## Hormozi
SEAT: HORMOZI
I DISAGREE MOST WITH: Bezos.
STANCE: Yes
OPTION SCORES: A 8/10 · B 3/10
PILLAR SCORE: 8/10
CONFIDENCE: 5/5
RUIN RISK: none
DOOR: two-way
`);
  fs.writeFileSync(path.join(dir, "verdict.md"), `# Verdict\n## Verdict: GO (Option A)\n**The call:** Execute A.\n`);
  fs.writeFileSync(path.join(dir, "verdict.json"), JSON.stringify({
    label: "GO",
    call: "Execute A.",
    recommended: "A",
    why: [{ point: "Clear margin.", seat: "Hormozi", framework: "Value Equation" }],
    minority: { seat: "Bezos", quote: "Watch downside.", would_have_to_be_true: "Low demand." },
    next_steps: [{ when: "This week", action: "Launch test." }],
    conditions: ["Cap burn"],
    fights: [],
    amendments: [],
    cheapest_test: "5 calls",
    kill_criteria: "<20% close",
    revisit: "Day 14",
  }));
  await new Promise((r) => setTimeout(r, 250));
  watch.scan();
  assert.ok(fs.existsSync(path.join(dir, "events.json")), "events.json must finalize cleanly");
  assert.ok(fs.existsSync(path.join(dir, "business-plan.html")), "business-plan.html must be generated automatically");
  const { parseOptionScores, parseOptionRanges } = await import("../app/lib/seats.mjs");
  assert.deepStrictEqual(parseOptionScores("OPTION SCORES: [A] 7/10 · [B] 4", ["A", "B"]), { A: 7, B: 4 });
  assert.deepStrictEqual(parseOptionRanges("OPTION SCORES: A 7/10 (5-8) · B 4/10", ["A", "B"]), {
    A: { low: 5, base: 7, high: 8 },
    B: { low: 3, base: 4, high: 5 },
  });
  console.log("ALL WATCH SUBWATCH TESTS PASSED");
} finally {
  watch.stopWatching();
  fs.rmSync(dir, { recursive: true, force: true });
}
