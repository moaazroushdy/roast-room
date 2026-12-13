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
