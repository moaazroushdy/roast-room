/** Decision memory & calibration ledger (`sessions/calibration.json`).
 *
 * Records predicted option scores, confidence, and actual real-world 30/90-day
 * outcomes so founders can audit which seats over- or under-predicted.
 */
import fs from "node:fs";
import path from "node:path";
import { SESSIONS_DIR } from "./env.mjs";
const LEDGER = () => path.join(SESSIONS_DIR, "calibration.json");
function readLedger() {
  try {
    return JSON.parse(fs.readFileSync(LEDGER(), "utf8"));
  } catch {
    return { outcomes: [] };
  }
}
function writeLedger(data) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  const p = LEDGER();
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, p);
}
export function recordOutcome(sessionId, { chosenOption, actualSuccess, metricDelta = "", notes = "", horizonDays = 30 }) {
  if (!sessionId) throw new Error("sessionId required");
  const ledger = readLedger();
  const entry = {
    sessionId,
    chosenOption: String(chosenOption || "").toUpperCase(),
    actualSuccess: Boolean(actualSuccess),
    metricDelta: String(metricDelta || ""),
    notes: String(notes || ""),
    horizonDays: Number(horizonDays) || 30,
    recordedAt: new Date().toISOString(),
  };
  const idx = ledger.outcomes.findIndex((o) => o.sessionId === sessionId);
  if (idx >= 0) ledger.outcomes[idx] = entry;
  else ledger.outcomes.push(entry);
  writeLedger(ledger);
  return entry;
}
export function listOutcomes() {
  return readLedger().outcomes;
}


