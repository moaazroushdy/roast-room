import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { SESSIONS_DIR } from "../app/lib/env.mjs";
import { createServer } from "../app/server.mjs";
import * as watch from "../app/lib/watch.mjs";
const server = createServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
const calPath = path.join(SESSIONS_DIR, "calibration.json");
const calBackup = fs.existsSync(calPath) ? fs.readFileSync(calPath, "utf8") : null;
try {
  const health = await fetch(`${base}/api/health`).then((r) => r.json());
  assert.strictEqual(health.ok, true);
  const seats = await fetch(`${base}/api/seats`).then((r) => r.json());
  assert.ok(Array.isArray(seats.seats) && seats.seats.length >= 12);
  const sim = await fetch(`${base}/api/council/test-id/simulate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      options: [{ id: "A", label: "High" }, { id: "B", label: "Mid" }],
      seats: [
        { key: "hormozi", weight: 3, scores: { A: { low: 7, base: 8, high: 9 }, B: { low: 3, base: 4, high: 5 } } },
        { key: "buffett", weight: 2, scores: { A: { low: 5, base: 6, high: 7 }, B: { low: 4, base: 5, high: 6 } } },
      ],
      ruinRisk: { hormozi: "none", buffett: "none" },
    }),
  }).then((r) => r.json());
  assert.strictEqual(sim.recommended, "A");
  assert.ok(sim.probBest.A > 0.9);
  const audit = await fetch(`${base}/api/sessions/2026-10-09-example-take-the-seed/audit`).then((r) => r.json());
  assert.strictEqual(audit.tiers[0].ok, true, "Tier 1 quotes pass on example session");
  assert.strictEqual(audit.tiers[2].ok, true, "Tier 3 schema passes on example session");
  const out = await fetch(`${base}/api/sessions/test-outcome-id/outcome`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chosenOption: "A", actualSuccess: true, metricDelta: "+20% MRR" }),
  }).then((r) => r.json());
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.outcome.chosenOption, "A");
  console.log("ALL SERVER API TESTS PASSED");
} finally {
  if (calBackup !== null) fs.writeFileSync(calPath, calBackup, "utf8");
  else if (fs.existsSync(calPath)) fs.rmSync(calPath, { force: true });
  watch.stopWatching();
  await new Promise((resolve) => server.close(resolve));
}


