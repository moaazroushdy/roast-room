import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SESSIONS_DIR, REPO_ROOT } from "../app/lib/env.mjs";
import {
  loadMemory,
  updateProfile,
  upsertProject,
  appendMemoryEntry,
  appendDecisionFromSession,
  retrieveFounderContext,
} from "../app/lib/founder-memory.mjs";
import {
  CONFIDENCE_PRINCIPLES,
  loadOrBuildSessionPlan,
  renderBusinessPlanHtml,
} from "../app/lib/business-plan.mjs";
import { createServer } from "../app/server.mjs";
import * as watch from "../app/lib/watch.mjs";
// ---- 1. Founder Memory (append-only + smart retrieval) ----
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "roast-mem-"));
const memPath = path.join(tmpDir, "founder-memory.json");
try {
  updateProfile(
    {
      name: "Soliman",
      role: "Solo AI & ERP Architect",
      bio: "Building manufacturing AI tools",
      goals: ["Reach $20k MRR", "Act consistently despite fear"],
      constraints: ["2 days/week available", "Preserve cash floor"],
      strengths: ["Systems engineering", "Fast execution"],
    },
    memPath
  );
  upsertProject(
    { name: "MaFin ERP AI", stage: "Live pilot", metrics: "$4k MRR", notes: "ERPNext AI reporting for Egyptian factories" },
    memPath
  );
  upsertProject(
    { name: "Newsletter Sidekick", stage: "Idea", metrics: "$0", notes: "Content curation experiment" },
    memPath
  );
  const a1 = appendMemoryEntry({ category: "goal", text: "Close 3 paying factories in 10th of Ramadan" }, memPath);
  const a2 = appendMemoryEntry({ category: "evidence", text: "Called 5 factory owners despite nerves and booked 2 demos" }, memPath);
  assert.strictEqual(a1.totalEntries, 1);
  assert.strictEqual(a2.totalEntries, 2);
  // Idempotent decision append
  const d1 = appendDecisionFromSession(
    { sessionId: "sess-1", title: "ERP Pricing", label: "GO", recommended: "B", call: "Pilot at EGP 30k/mo" },
    memPath
  );
  const d2 = appendDecisionFromSession(
    { sessionId: "sess-1", title: "ERP Pricing", label: "GO", recommended: "B", call: "Pilot at EGP 30k/mo" },
    memPath
  );
  assert.strictEqual(d1.deduplicated, false);
  assert.strictEqual(d2.deduplicated, true);
  assert.strictEqual(loadMemory(memPath).entries.length, 3);
  // Smart retrieval prioritizes matching project + keywords and caps length
  const ctx = retrieveFounderContext(loadMemory(memPath), "Egyptian factory ERPNext pricing in 10th of Ramadan", 1400);
  assert.ok(ctx.includes("Soliman"), "profile name present");
  assert.ok(ctx.includes("MaFin ERP AI"), "relevant project ranked first");
  assert.ok(ctx.includes("10th of Ramadan"), "relevant entry selected");
  assert.ok(ctx.length <= 1400, "context stays bounded");
  // ---- 2. Business Plan & Anti-Fear Engine ----
  assert.strictEqual(CONFIDENCE_PRINCIPLES.length, 5);
  const exampleDir = path.join(REPO_ROOT, "sessions", "2026-10-09-example-take-the-seed");
  const plan = loadOrBuildSessionPlan(exampleDir);
  assert.ok(plan.executive_summary.length > 20, "executive summary built");
  assert.ok(plan.marketing_plan?.tactics?.length >= 3, "marketing tactics included");
  assert.ok(plan.finance_plan?.capital_tips?.length >= 3, "finance tips included");
  assert.ok(plan.operator_tips?.length >= 1, "operator tips included");
  assert.strictEqual(plan.confidence_system.principles.length, 5, "all 5 anti-fear confidence principles present");
  const html = renderBusinessPlanHtml({ ...plan, title: "<script>alert(1)</script> Safe Plan" });
  assert.ok(html.includes("<!doctype html>"), "valid HTML5 doc");
  assert.ok(!html.includes("<script>alert(1)</script>"), "XSS payload escaped");
  assert.ok(html.includes("Confidence comes from evidence"), "principle 1 present");
  assert.ok(html.includes("Track your progress"), "principle 2 present");
  assert.ok(html.includes("Start with tiny tweaks"), "principle 3 present");
  assert.ok(html.includes("Emotion follows motion"), "principle 4 present");
  assert.ok(html.includes("Carry the fear"), "principle 5 present");
  // ---- 3. Server API Integration ----
  const realMemFile = path.join(SESSIONS_DIR, "founder-memory.json");
  const realMemBackup = fs.existsSync(realMemFile) ? fs.readFileSync(realMemFile, "utf8") : null;
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const profRes = await fetch(`${base}/api/memory/profile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Test Founder", goals: ["Ship v1 this week"] }),
    }).then((r) => r.json());
    assert.strictEqual(profRes.ok, true);
    assert.strictEqual(profRes.profile.name, "Test Founder");
    const appRes = await fetch(`${base}/api/memory/append`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: "evidence", text: "Sent first cold pitch despite fear" }),
    }).then((r) => r.json());
    assert.strictEqual(appRes.ok, true);
    const bpRes = await fetch(`${base}/api/sessions/2026-10-09-example-take-the-seed/business-plan`).then((r) => r.json());
    assert.strictEqual(bpRes.ok, true);
    assert.strictEqual(bpRes.plan.confidence_system.principles.length, 5);
    const htmlRes = await fetch(`${base}/api/sessions/2026-10-09-example-take-the-seed/business-plan.html`);
    assert.strictEqual(htmlRes.status, 200);
    const htmlBody = await htmlRes.text();
    assert.ok(htmlBody.includes("Action Confidence Engine"));
  } finally {
    if (realMemBackup !== null) fs.writeFileSync(realMemFile, realMemBackup, "utf8");
    else if (fs.existsSync(realMemFile)) fs.rmSync(realMemFile, { force: true });
    for (const f of ["business-plan.json", "business-plan.html", "plan-progress.json"]) {
      const fp = path.join(exampleDir, f);
      if (fs.existsSync(fp)) fs.rmSync(fp, { force: true });
    }
    watch.stopWatching();
    await new Promise((resolve) => server.close(resolve));
  }
  console.log("ALL BUSINESS PLAN AND MEMORY TESTS PASSED");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}


