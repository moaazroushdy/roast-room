/** Persistent, append-only Founder Memory for the Roast Room.
 *
 * Stores core profile (identity, goals, constraints, strengths), active projects,
 * and an append-only chronological log of updates, council decisions, and
 * completed action evidence ("Confidence comes from evidence").
 *
 * Retrieval (`retrieveFounderContext`) ranks entries by keyword relevance,
 * category priority, and recency so prompts stay compact and focused.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { SESSIONS_DIR } from "./env.mjs";
const DEFAULT_MEMORY_PATH = () => path.join(SESSIONS_DIR, "founder-memory.json");
const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "have", "should",
  "would", "could", "about", "into", "more", "than", "what", "when", "where",
  "which", "will", "just", "they", "them", "been", "being", "some", "only",
  "very", "make", "much", "also", "then", "does", "not", "are", "but", "you",
]);
function emptyMemory() {
  return {
    version: 1,
    profile: {
      name: "",
      role: "",
      bio: "",
      goals: [],
      constraints: [],
      strengths: [],
      updatedAt: "",
    },
    projects: [],
    entries: [],
  };
}
function normalizeList(val) {
  if (Array.isArray(val)) return val.map((x) => String(x || "").trim()).filter(Boolean);
  if (typeof val === "string") {
    return val
      .split(/\r?\n|;/)
      .map((x) => x.replace(/^[-*•\d.)\s]+/, "").trim())
      .filter(Boolean);
  }
  return [];
}
function writeAtomicSync(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, filePath);
}
export function loadMemory(filePath = DEFAULT_MEMORY_PATH()) {
  try {
    if (!fs.existsSync(filePath)) return emptyMemory();
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const base = emptyMemory();
    return {
      version: 1,
      profile: {
        ...base.profile,
        ...(raw.profile || {}),
        goals: normalizeList(raw.profile?.goals),
        constraints: normalizeList(raw.profile?.constraints),
        strengths: normalizeList(raw.profile?.strengths),
      },
      projects: Array.isArray(raw.projects) ? raw.projects : [],
      entries: Array.isArray(raw.entries) ? raw.entries : [],
    };
  } catch {
    return emptyMemory();
  }
}
export function updateProfile(patch = {}, filePath = DEFAULT_MEMORY_PATH()) {
  const mem = loadMemory(filePath);
  const next = { ...mem.profile };
  if (typeof patch.name === "string") next.name = patch.name.trim();
  if (typeof patch.role === "string") next.role = patch.role.trim();
  if (typeof patch.bio === "string") next.bio = patch.bio.trim();
  if (patch.goals !== undefined) next.goals = normalizeList(patch.goals);
  if (patch.constraints !== undefined) next.constraints = normalizeList(patch.constraints);
  if (patch.strengths !== undefined) next.strengths = normalizeList(patch.strengths);
  next.updatedAt = new Date().toISOString();
  mem.profile = next;
  writeAtomicSync(filePath, mem);
  return mem;
}
export function upsertProject(project = {}, filePath = DEFAULT_MEMORY_PATH()) {
  const name = String(project.name || "").trim();
  if (!name) throw new Error("project name is required");
  const mem = loadMemory(filePath);
  const slug =
    String(project.id || "").trim() ||
    name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) ||
    `proj-${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const idx = mem.projects.findIndex((p) => p.id === slug || p.name.toLowerCase() === name.toLowerCase());
  const record = {
    id: idx >= 0 ? mem.projects[idx].id : slug,
    name,
    stage: String(project.stage ?? (idx >= 0 ? mem.projects[idx].stage : "active")).trim(),
    status: String(project.status ?? (idx >= 0 ? mem.projects[idx].status : "active")).trim(),
    metrics: String(project.metrics ?? (idx >= 0 ? mem.projects[idx].metrics : "")).trim(),
    notes: String(project.notes ?? (idx >= 0 ? mem.projects[idx].notes : "")).trim(),
    createdAt: idx >= 0 ? mem.projects[idx].createdAt : now,
    updatedAt: now,
  };
  if (idx >= 0) mem.projects[idx] = record;
  else mem.projects.push(record);
  writeAtomicSync(filePath, mem);
  return { project: record, projects: mem.projects };
}
/** Append-only log: never mutates or deletes existing entries. */
export function appendMemoryEntry(input = {}, filePath = DEFAULT_MEMORY_PATH()) {
  const text = String(input.text || "").trim();
  if (!text) throw new Error("memory entry text is required");
  const allowed = new Set(["goal", "self", "project", "evidence", "decision"]);
  const category = allowed.has(input.category) ? input.category : "self";
  const mem = loadMemory(filePath);
  // Idempotency guard for automated session decision/outcome logs
  if (input.sessionId && (category === "decision" || input.dedupeKey)) {
    const existing = mem.entries.find(
      (e) =>
        e.sessionId === input.sessionId &&
        e.category === category &&
        (!input.dedupeKey || e.dedupeKey === input.dedupeKey)
    );
    if (existing) return { entry: existing, deduplicated: true, totalEntries: mem.entries.length };
  }
  const entry = {
    id: `mem-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp: new Date().toISOString(),
    category,
    text: text.slice(0, 1200),
    projectId: input.projectId ? String(input.projectId).trim() : "",
    sessionId: input.sessionId ? String(input.sessionId).trim() : "",
    dedupeKey: input.dedupeKey ? String(input.dedupeKey).trim() : "",
    tags: normalizeList(input.tags).slice(0, 10),
  };
  mem.entries.push(entry);
  writeAtomicSync(filePath, mem);
  return { entry, deduplicated: false, totalEntries: mem.entries.length };
}
export function appendDecisionFromSession(
  { sessionId, title, decision, label, recommended, call },
  filePath = DEFAULT_MEMORY_PATH()
) {
  if (!sessionId || !title) return null;
  const summary = `Council "${title}": verdict ${label || "DONE"} (Option ${recommended || "-"}). ${call || decision || ""}`.trim();
  return appendMemoryEntry(
    {
      category: "decision",
      sessionId,
      dedupeKey: `verdict:${sessionId}`,
      text: summary,
      tags: ["council", label || "verdict"],
    },
    filePath
  );
}
function tokenize(text) {
  return [...new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
  )];
}
function overlapScore(tokens, haystack) {
  if (!tokens.length || !haystack) return 0;
  const h = haystack.toLowerCase();
  let hits = 0;
  for (const t of tokens) if (h.includes(t)) hits++;
  return hits;
}
/** Smart context selector: always includes core self/goals + highest-relevance
 * projects and append-only entries, capped to `maxChars` so prompts stay fast. */
export function retrieveFounderContext(memOrPath, queryText = "", maxChars = 1800) {
  const mem = typeof memOrPath === "string" || !memOrPath ? loadMemory(memOrPath) : memOrPath;
  const p = mem.profile || {};
  const hasProfile =
    Boolean(p.name || p.role || p.bio) ||
    (p.goals || []).length > 0 ||
    (p.constraints || []).length > 0 ||
    (p.strengths || []).length > 0;
  const hasData = hasProfile || mem.projects.length > 0 || mem.entries.length > 0;
  if (!hasData) return "";
  const tokens = tokenize(queryText);
  const lines = ["=== FOUNDER MEMORY (persistent profile, goals, projects & evidence) ==="];
  if (p.name || p.role) lines.push(`Founder: ${[p.name, p.role].filter(Boolean).join(" — ")}`);
  if (p.bio) lines.push(`Background: ${p.bio}`);
  if (p.goals?.length) lines.push(`Core goals: ${p.goals.join(" | ")}`);
  if (p.constraints?.length) lines.push(`Constraints: ${p.constraints.join(" | ")}`);
  if (p.strengths?.length) lines.push(`Strengths: ${p.strengths.join(" | ")}`);
  if (mem.projects.length) {
    const scoredProjects = mem.projects
      .map((pr) => {
        const hay = `${pr.name} ${pr.stage} ${pr.metrics} ${pr.notes}`;
        const activeBoost = /active|building|live/i.test(pr.status || "") ? 2 : 0;
        const score = overlapScore(tokens, hay) * 3 + activeBoost;
        return { pr, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    lines.push("Active projects:");
    for (const { pr } of scoredProjects) {
      const parts = [pr.name, pr.stage && `[${pr.stage}]`, pr.metrics, pr.notes].filter(Boolean);
      lines.push(`- ${parts.join(" — ").slice(0, 220)}`);
    }
  }
  if (mem.entries.length) {
    const catWeight = { goal: 2.4, self: 2.0, project: 1.8, evidence: 1.8, decision: 1.2 };
    const now = Date.now();
    const scored = mem.entries
      .map((e) => {
        const ageDays = Math.max(0, (now - Date.parse(e.timestamp || now)) / 86400000);
        const recency = 1 / (1 + ageDays / 30);
        const hay = `${e.text} ${(e.tags || []).join(" ")} ${e.projectId || ""}`;
        const rel = overlapScore(tokens, hay) * 3.5;
        const score = rel + (catWeight[e.category] || 1) + recency;
        return { e, score };
      })
      .sort((a, b) => b.score - a.score);
    const picked = [];
    let runningLen = lines.join("\n").length;
    for (const { e } of scored) {
      const dateStr = (e.timestamp || "").slice(0, 10);
      const line = `- [${e.category}${dateStr ? ` ${dateStr}` : ""}] ${e.text}`;
      if (runningLen + line.length + 45 > maxChars) break;
      picked.push(line);
      runningLen += line.length + 1;
      if (picked.length >= 10) break;
    }
    if (picked.length) {
      lines.push("Recent & relevant memory notes:");
      lines.push(...picked);
    }
  }
  lines.push("=== END FOUNDER MEMORY ===");
  return lines.join("\n").slice(0, maxChars);
}
export function memorySummary(filePath = DEFAULT_MEMORY_PATH()) {
  const mem = loadMemory(filePath);
  const evidenceWins = mem.entries.filter((e) => e.category === "evidence").length;
  return {
    ...mem,
    stats: {
      totalEntries: mem.entries.length,
      evidenceWins,
      projectsCount: mem.projects.length,
    },
  };
}


