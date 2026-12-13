# Audit: Moaaz modified tree vs upstream nateherkai/roast-room

Upstream: MIT (LICENSE kept, attribution in FORK_NOTES.md). Upstream ships
12 seats, app/lib/{anthropic,council,env,seats,watch}.mjs, no tests in repo root.
User dump: 236 file markers, 2.3MB. Audit was text-only; upstream/user code
was NOT executed in this pass (execution-risk check on cloned content).

## KEEP (genuinely better)
| Change | Evidence |
|---|---|
| Anti-sycophancy lock: scores move only for new numeric evidence / falsified premise | `.claude/agents/council-*.md` (12 mentions in dump) |
| `[ASSUMPTION]` + `MISSING DATA` tagging, no invented benchmarks | seat prompts (28 / 30 mentions) |
| 4 new seats: egyptian-industrialist, middleeast-saas, quant-auditor, red-team (+ brains) | `.claude/agents/council-{egyptian-industrialist,middleeast-saas,quant-auditor,red-team}.md` |
| market-grounding, optimizer, founder-memory, business-plan, seat-cards, session-state, providers, schema, tools, verify_session | `app/lib/*.mjs` (upstream has none of these) |
| Tests + gates discipline | `test/*.test.mjs` (11 files), `app/scripts/run-tests.mjs`, `GATES.md`, `.superpowers/sdd/.../test-*.mjs` |
| Plan/export surface | `app/public/plan-export.js`, `app/server.mjs` expansion |

## FIX (good idea, flawed execution)
| Issue | Evidence / fix |
|---|---|
| Unverified regional stats stated as fact: "~35% of Egyptian factory decision-makers on LinkedIn", "~12% ERP penetration", "factories pay 2,000-10,000 EGP/yr" | regional brains + ERPNext sessions. Fix: tag `[ASSUMPTION]` or source them; `validateBaseRate()` in `app/lib/decision-engine.mjs` now enforces this. |
| 16 seats available with no cost router: running all seats burns tokens and dilutes dissent | Fix: `routeSeats()` picks 5-7 by decision type, red-team always, per-seat token budget, `_hot.md` cache rule. |
| Verdicts could end hedged / multi-option, no owner/date/kill trigger | Fix: `validateChairVerdict()`, `forcedRanking()` (no ties), `hedgingPenalty()`. |
| Marketing advice not forced into numbers (CAC/LTV/ROAS/break-even) | Fix: `app/lib/marketing-output.mjs` GTM artifact gate. |
| Confidence stated raw, no calibration / base rates | Fix: `calibrateConfidence()`, `validateBaseRate()`. |
| `compine-blank.py` (typo name, dump-generator script) at repo root | Move to `scripts/` or drop from shipped tree; it is tooling, not product. |
| TODO markers remain (11 in dump) | Resolve or convert to tracked issues before calling it done. |

## DROP (do not ship in fork)
| Item | Why |
|---|---|
| `sessions/2026-12-02-erpnext-ai-*` (personal business sessions, pricing, bankroll) | Personal data; keep local/private, never push to public fork. |
| `app/public/vendor/jspdf.umd.min.js` re-vendored blob in dump | Upstream already bundles jsPDF (MIT); do not duplicate/bloat diff. |
| `.superpowers/sdd/**` progress/test scratch | Working notes; keep tests, drop scratch from shipped tree. |
| `plan_to_excute.md` as-is | Personal execution plan (typo name); fold durable parts into docs/, keep rest local. |
| Any `.env` / keys | Secret scan of dump: no provider-token patterns found; 1 api-key-shaped assignment (placeholder pattern) — verify before any push, never commit real keys. |

## Not verified
- User app/tests were not executed in this pass, so pass/fail of
  `app/scripts/run-tests.mjs` and `test/*.test.mjs` is UNKNOWN, not green.
- Regional seat brains have no `books.md` and thinner sourcing than upstream
  brains; quote-check them before trusting verbatim lines.
