import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// RED: atomicWrite / atomicJson do not exist yet in watch.mjs
import { atomicJson } from "../app/lib/watch.mjs";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roast-watch-"));
const target = path.join(dir, "atomic.json");
// G11b: atomic write creates the target, leaves no .tmp behind, and content parses
await atomicJson(target, { a: 1, b: [2, 3] });
assert.ok(fs.existsSync(target), "target file must exist after atomicJson");
assert.ok(!fs.existsSync(target + ".tmp"), "no .tmp file left behind");
const content = JSON.parse(fs.readFileSync(target, "utf8"));
assert.deepStrictEqual(content, { a: 1, b: [2, 3] });
// idempotent re-write
await atomicJson(target, { a: 9 });
assert.deepStrictEqual(JSON.parse(fs.readFileSync(target, "utf8")), { a: 9 });
console.log("ALL WATCH ATOMIC TESTS PASSED");



