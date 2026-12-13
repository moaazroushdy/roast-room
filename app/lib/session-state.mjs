import fs from "node:fs";
import path from "node:path";
import { SESSIONS_DIR } from "./env.mjs";
const STALL_MS = 60000;
function stateDir(sessionId, dir) {
  return dir || SESSIONS_DIR;
}
function statePath(sessionId, dir) {
  return path.join(stateDir(sessionId, dir), sessionId, "session_state.json");
}
function atomicWriteSync(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, p);
}
export async function writeState(sessionId, state, dir) {
  const p = statePath(sessionId, dir);
  atomicWriteSync(p, { ...state, updatedAt: Date.now() });
}
export async function readState(sessionId, dir) {
  const p = statePath(sessionId, dir);
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}
export async function markSeatStarted(sessionId, round, key, dir) {
  const st = (await readState(sessionId, dir)) || { round, seats: {} };
  st.round = round;
  st.seats = st.seats || {};
  st.seats[key] = { done: false, at: Date.now() };
  await writeState(sessionId, st, dir);
}
export async function markSeatDone(sessionId, round, key, dir) {
  const st = (await readState(sessionId, dir)) || { round, seats: {} };
  st.round = round;
  st.seats = st.seats || {};
  st.seats[key] = { done: true, at: Date.now() };
  await writeState(sessionId, st, dir);
}
export async function seatIsDone(sessionId, round, key, dir) {
  const st = await readState(sessionId, dir);
  return Boolean(st?.seats?.[key]?.done);
}
export async function retryStalled(sessionId, dir) {
  const st = await readState(sessionId, dir);
  if (!st || !st.seats) return [];
  const now = Date.now();
  return Object.entries(st.seats)
    .filter(([, v]) => !v.done || now - (v.at || 0) > STALL_MS)
    .map(([k]) => k);
}


