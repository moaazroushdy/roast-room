# Fork notes

Fork of https://github.com/nateherkai/roast-room (MIT, see LICENSE;
copyright AI Automation Society). Advisors are simulations from public
work, not the people, and are not endorsed by them.

## What this fork adds
- `app/lib/decision-engine.mjs` — seat router (5-7 seats, red-team always,
  token budget), forced ranking with no ties, hedging penalty, one-way /
  two-way door, pre-mortem, base-rate tagging, confidence calibration,
  Chair verdict gate (one decision + owner + deadline + 48h actions +
  verbatim dissent + numeric kill criteria).
- `app/lib/marketing-output.mjs` — every verdict must emit a GTM artifact:
  ICP, painful problem, Hormozi value-equation score, unit economics
  (LTV, LTV:CAC, payback, break-even customers, break-even ROAS),
  channels ranked by underpriced attention, 7/30/60/90 roadmap with
  numeric goals, kill/pivot criteria.
- `test/decision-marketing.test.mjs` — node:test suite for the above.
- `docs/AUDIT.md` — keep/fix/drop audit of the local modified tree.
- `sessions/2026-12-13-todo-ai/verdict.md` — simulated test session.

## Rules kept from the modified tree
Anti-sycophancy lock; `[ASSUMPTION]` / `MISSING DATA` tagging; regional
seats (Egyptian industrialist, Middle East SaaS), quant auditor, red team.
Unverified regional statistics must be tagged `[ASSUMPTION]` or sourced.
Personal sessions and secrets never ship in this repo.

## Run the new tests
`node --test test/decision-marketing.test.mjs`

## Merge 2026-12-13 (user-approved after execution-risk alert)
KEEP merged: 16 seats (12 upstream edited with anti-sycophancy lock +
[ASSUMPTION]/MISSING DATA + 4 new: egyptian-industrialist,
middleeast-saas, quant-auditor, red-team, with brains, roster now 16),
app libs (market-grounding, optimizer, founder-memory, business-plan,
seat-cards, session-state, providers, schema, tools, verify_session,
memory), plan-export UI, GATES.md, 11 user test files.
Decision/marketing layers wired into app/lib/council.mjs: routing
attached to session state; tools route_seats, validate_chair_verdict,
forced_ranking, build_gtm_artifact, validate_gtm_artifact.
25 unsourced regional figures tagged [ASSUMPTION] in regional seats/brains.
Dropped from shipping: personal ERPNext sessions, .superpowers scratch,
compine-blank.py, plan_to_excute.md, duplicate vendor blob.
Tests (isolated, dummy keys): user tree alone 3/11 (roster.json missing
from dump); merged tree 12/12 test files pass; server boots HTTP 200;
quote-check example session 27 verified / 0 unverified.
