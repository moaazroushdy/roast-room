# Roast Room
This project is the Roast Room: a council of simulated advisors that debates a founder's business decision. Advisors live in `.claude/skills/roast-room/roster.json` (7 default seats plus specialist, quantitative, red-team, and regional seats). Before each council the Chair recommends a board for the question and the user confirms it.
- When the user brings a decision ("should I...", pricing, hiring, raising money, a new product, a pivot), run `/roast-room`. For a quick question to one advisor, use `/roast-room ask <seat> ...`.
- **Zero `.env` API key needed in Claude Code:** Inside Claude Code (terminal or VS Code), the Chair spawns sub-agents via Claude Code's built-in `Agent` tool (`general-purpose` reading `.claude/agents/council-<key>.md`). NEVER run `app/lib/council.mjs` or ask for an `.env` API key during `/roast-room`.
- Every advisor and the default board live in `.claude/skills/roast-room/roster.json`. When the user wants to add an advisor ("add Naval", "I want X on my board"), run `/newroaster`. When they want to change who sits at the table by default, run `/roast-room board`.
- To open the live visual room (`http://localhost:4730`), check `curl -s http://localhost:4730/api/health` first; only run `npm start` in the background if it is not already running. (Optionally set `COUNCIL_RUNNER=cli` to convene directly from the web UI using your local `claude` CLI without an `.env` key.)
- Councils are saved in `sessions/<date>-<decision>/`. Follow `.claude/skills/roast-room/references/live-room.md` strictly and always finish by writing `verdict.md`, `business-plan.json`, `business-plan.html`, and `verdict.json`.
- Persistent Founder Memory lives in `sessions/founder-memory.json` (`app/lib/founder-memory.mjs`): smartly retrieved in Round 1 and updated append-only with goals, projects, council decisions, and completed action evidence.
- The seats are simulations built from public work. Never present a seat's line as something the real person said unless it is a verbatim quote with a source id from that seat's brain.
- Write the Chair's parts in plain English: short sentences, no hype, no filler. Keep the verdict in chat short enough to decide from at a glance; full detail goes in `verdict.md` and `business-plan.html`, and both **Download HTML** and **Download PDF** are ready in the room.

<!-- bounded-hill-climbing:v1 -->
## Bounded Hill Climbing — every stage + final whole

Core: [skills/bounded-hill-climbing/SKILL.md](skills/bounded-hill-climbing/SKILL.md). This repo uses bounded
candidate tournaments at every meaningful stage and again on the final whole:
diverse candidates → frozen objective + hard gates → cheap screening → diverse
beam/Pareto → one-lever refinement → keep only measured improvement above noise →
ledger → final-whole climb. Micro budget = 3 candidates/beam 2/1+1 rounds.
Standard = 5–8 screened to beam 3, max 2 refinement rounds/stage + max 3 final
rounds. Deep only by explicit owner order. Stop on target, 2 no-keep rounds,
marginal gain/noise, evaluator disagreement, or cap — never very long loops.

- **Domain:** decision
- **Stage map:** question framing → council seats → advisor brain quality → verdict candidates → final roast whole
- **Every existing skill** carries a skill-specific Bounded Hill-Climb Contract.
- **Ledger:** `docs/hill-climb-ledger.md`.
