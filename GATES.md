# GATES.md - Roast Room Repair & Phase 1 Execution
Acceptance ledger for making the repo work as intended and executing Phase 1 (Deterministic Core & Contracts) of the architectural plan. One observable outcome per gate. Runnable gates carry `CHECK:` / `EXPECT:`; manual gates require human evidence.
## Gate G1 — Server starts and responds (BUG FIX VERIFIED)
Root cause: `app/lib/watch.mjs` crashed at startup when a session's `cruxes.json` wrote `sides` as an object `{pro:[],con:[]}` instead of an array. Fixed by adding `normalizeSides()`.
- [ ] G1a: `node app/server.mjs` starts without crashing and logs "Roast Room on http://localhost:4730"
  CHECK: start server, capture stdout, grep for "Roast Room on"
  EXPECT: exit 0, stdout contains "Roast Room on http://localhost:4730"
- [ ] G1b: `GET /api/seats` returns 12 seats, board default = 7, runner = viewer
  CHECK: curl http://localhost:4730/api/seats, parse JSON
  EXPECT: seats.length === 12, board.default.length === 7, runner === "viewer"
- [ ] G1c: `GET /api/sessions` lists saved sessions without crashing
  CHECK: curl http://localhost:4730/api/sessions, parse JSON
  EXPECT: exit 0, sessions is an array
## Gate G2 — normalizeSides unit test (TDD RED→GREEN)
- [ ] G2: `node test/normalize-sides.test.mjs` passes (array form, object {pro/con} form, display-name→key mapping, null/undefined/empty)
  CHECK: node test/normalize-sides.test.mjs
  EXPECT: "ALL TESTS PASSED", exit 0
## Gate G3 — Phase 1: app/lib/tools.mjs deterministic calculators
- [ ] G3a: `app/lib/tools.mjs` exports calcUnitEconomics, calcRunwayImpact, calcMonteCarloEV
  CHECK: node -e "import('./app/lib/tools.mjs').then(m=>console.log(typeof m.calcUnitEconomics, typeof m.calcRunwayImpact, typeof m.calcMonteCarloEV))"
  EXPECT: "function function function", exit 0
- [ ] G3b: unit test for tools.mjs passes (known values, edge cases)
  CHECK: node test/tools.test.mjs
  EXPECT: all assertions pass, exit 0
## Gate G4 — Phase 1: app/lib/schema.mjs runtime validator
- [ ] G4a: `app/lib/schema.mjs` exports validateBrief, validateSeatCard, validateCrux, validateVerdict
  CHECK: node -e "import('./app/lib/schema.mjs').then(m=>console.log(Object.keys(m).join(',')))"
  EXPECT: contains validateBrief,validateSeatCard,validateCrux,validateVerdict, exit 0
- [ ] G4b: unit test for schema.mjs passes (valid + invalid cases)
  CHECK: node test/schema.test.mjs
  EXPECT: all assertions pass, exit 0
## Gate G5 — Phase 1: app/lib/optimizer.mjs decision engine
- [ ] G5a: `app/lib/optimizer.mjs` exports runOptimization (Monte Carlo + sensitivity + ruin veto)
  CHECK: node -e "import('./app/lib/optimizer.mjs').then(m=>console.log(typeof m.runOptimization))"
  EXPECT: "function", exit 0
- [ ] G5b: unit test for optimizer.mjs passes (deterministic scores, variance, flip thresholds)
  CHECK: node test/optimizer.test.mjs
  EXPECT: all assertions pass, exit 0
## Gate G6 — Phase 1: scoring.md & SKILL.md delegate math to optimizer
- [ ] G6a: scoring.md references optimizer.mjs as the source of truth for option scores/verdict bands
  CHECK: grep -i "optimizer" .claude/skills/roast-room/references/scoring.md
  EXPECT: at least one match, exit 0
- [ ] G6b: SKILL.md instructs Chair to delegate scoring math to `app/lib/optimizer.mjs`
  CHECK: grep -i "optimizer" .claude/skills/roast-room/SKILL.md
  EXPECT: at least one match, exit 0
## Gate G8 — Phase 2: 3-tier claim & quote verifier
- [ ] G8a: `app/lib/verify_session.mjs` exports verifySession
  CHECK: node -e "import('./app/lib/verify_session.mjs').then(m=>console.log(typeof m.verifySession))"
  EXPECT: "function", exit 0
- [ ] G8b: unit test passes (synthetic session: valid quote S145, consistent numbers, valid schema)
  CHECK: node test/verify_session.test.mjs
  EXPECT: "ALL VERIFY_SESSION TESTS PASSED", exit 0
- [ ] G8c: verifier passes on the real example session (quotes + schema clean; tier2 best-effort)
  CHECK: node -e "import('./app/lib/verify_session.mjs').then(m=>m.verifySession('sessions/2026-10-09-example-take-the-seed')).then(r=>{console.log('quotes:'+r.tiers[0].bad.length+' schema:'+r.tiers[2].bad.length); process.exit(r.tiers[0].bad.length||r.tiers[2].bad.length?1:0)})"
  EXPECT: exit 0, quotes=0, schema=0
## Gate G9 — Phase 2: scoring.md & SKILL.md wire in the 3-tier verification
- [ ] G9a: scoring.md names verify_session.mjs as the verification gate
  CHECK: grep -i "verify_session\|verify session\|3-tier\|tier" .claude/skills/roast-room/references/scoring.md
  EXPECT: at least one match, exit 0
- [ ] G9b: SKILL.md instructs running verify_session before verdict
  CHECK: grep -i "verify_session\|verify session\|3-tier\|tier" .claude/skills/roast-room/SKILL.md
  EXPECT: at least one match, exit 0
## Gate G7 — Full suite green (no regressions)
- [ ] G7: run every test file; all pass together
  CHECK: for f in test/*.test.mjs; do node "$f" || exit 1; done
  EXPECT: every test file prints its pass message, exit 0
## Gate G10 — Phase 3: multi-provider env + providers.mjs
- [ ] G10a: `app/lib/env.mjs` reads OPENAI_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, TAVILY_API_KEY, BRAVE_API_KEY, MAX_BUDGET_USD, TOKEN_CAP
  CHECK: node -e "import('./app/lib/env.mjs').then(e=>console.log(JSON.stringify({openai:!!e.env('OPENAI_API_KEY'),gemini:!!e.env('GEMINI_API_KEY'),openrouter:!!e.env('OPENROUTER_API_KEY'),tavily:!!e.env('TAVILY_API_KEY'),brave:!!e.env('BRAVE_API_KEY'),maxBudget:e.env('MAX_BUDGET_USD'),tokenCap:e.env('TOKEN_CAP')})))"
  EXPECT: exit 0, all keys present as booleans/strings
- [ ] G10b: `app/lib/providers.mjs` exports chat supporting anthropic/openai/gemini providers
  CHECK: node -e "import('./app/lib/providers.mjs').then(p=>console.log(Object.keys(p).sort().join(', ')))"
  EXPECT: includes chat, exit 0
- [ ] G10c: provider unit test passes (anthropic path hits correct URL/headers; openai path transforms messages; gemini path transforms contents)
  CHECK: node test/providers.test.mjs
  EXPECT: all assertions pass, exit 0
## Gate G11 — Phase 3: watch.mjs replaces disk polling with fs.watch + events.jsonl
- [ ] G11a: `app/lib/watch.mjs` exports startWatching using fs.watch (no setInterval(scan,1000) polling loop remains)
  CHECK: node -e "import('./app/lib/watch.mjs').then(w=>console.log(typeof w.startWatching, Object.keys(w).sort().join(', ')))"
  EXPECT: startWatching is function; no 'setInterval' string in watch.mjs source
- [ ] G11b: atomic write helper writes .tmp then renames; no partial reads
  CHECK: node test/watch-atomic.test.mjs
  EXPECT: all assertions pass, exit 0
## Gate G12 — Phase 3: council.mjs pauseable FSM + tool loop + adaptive skip
- [ ] G12a: `app/lib/council.mjs` exports council state machine with pause/resume + runTool
  CHECK: node -e "import('./app/lib/council.mjs').then(c=>console.log(Object.keys(c).sort().join(', ')))"
  EXPECT: includes pause/resume/tool execution symbols, exit 0
---
ABANDON: none
Ruling: Session data loss (iron-supplement-egypt, stray-dog-repellent-egypt, mafin sessions) — these were untracked local files (gitignored `sessions/*`) and are not recoverable from git. Tracked example sessions restored via `git restore`. Surfaced as required handoff; no code can restore them without user backups.
Ruling: Session data loss (iron-supplement-egypt, stray-dog-repellent-egypt, mafin sessions) — these were untracked local files (gitignored `sessions/*`) and are not recoverable from git. Tracked example sessions restored via `git restore`. This is surfaced as a required handoff; no code can restore them without user backups.

<!-- incomplete-list-open-loop:v1 -->
## Incomplete-List Open Loop (owner order 2026-12-19)
Where a list/table/checklist genuinely fits, consider the empty-table
retention pattern (`skills/incomplete-list-open-loop/SKILL.md`): Frame 0
shows a titled incomplete table/list/scale with named rows, muted-readable
(topic + stakes + open question in 2s, presentation-opening and
process-first compatible); rows fill one by one on beats, strongest/verdict
row last, completed table held at the end. Adaptation here: criteria/evidence board fills toward the verdict.
Declare row count + fill times in the brief/plan; every promised row paid
off, no fake/padded rows, safe-zone/168px readability, SFX or deliberate
silence per row fill. Bounded hill-climb tournament on list title, row
order, fill timing; measure stayed/VVSA, APV/completion, rewatch, share/save
vs comparable work, one variable per test. Evidence: Logan Forsyth breakdown
(8.3M -> 43.9M creator-reported repost example, not controlled proof).
