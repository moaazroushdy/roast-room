#!/usr/bin/env node
/** Cross-platform test runner for PowerShell, CMD, and Unix shells.
 * Usage: node app/scripts/run-tests.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { REPO_ROOT } from "../lib/env.mjs";
const testDir = path.join(REPO_ROOT, "test");
if (!fs.existsSync(testDir)) {
  console.error(`Test directory not found: ${testDir}`);
  process.exit(1);
}
const files = fs
  .readdirSync(testDir)
  .filter((f) => f.endsWith(".test.mjs"))
  .sort();
let failed = 0;
for (const f of files) {
  const full = path.join(testDir, f);
  console.log(`\n=== test/${f} ===`);
  const res = spawnSync(process.execPath, [full], { cwd: REPO_ROOT, stdio: "inherit" });
  if (res.status !== 0) {
    failed++;
    console.error(`FAILED: test/${f} (exit ${res.status})`);
  }
}
console.log(`\n=== SUMMARY: ${files.length - failed}/${files.length} test files passed ===`);
process.exit(failed > 0 ? 1 : 0);


