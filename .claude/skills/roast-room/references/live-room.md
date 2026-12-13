# Live room files
The Roast Room (http://localhost:4730) watches `sessions/` via per-session subdirectory `fs.watch` and streams live events as files land. Write JSON files cleanly (atomic `.tmp` → rename preferred, no comments, no trailing commas).
## Order
| When | File |
|---|---|
| Step 2, with `brief.md` | `council.json` |
| Round 1 cards back | `round-1.md` (one `## <Seat>` heading per card, cards verbatim, `## Chair notes` last) |
| After the Round 1 Chair notes | `cruxes.json` |
| Round 2 cards back | `round-2.md` |
| With `draft-resolution.md` | `draft.json` (skip in quick mode when Round 3 is skipped) |
| Round 3 cards back | `round-3.md` |
| Step 7, before `verdict.json` | `business-plan.json` (optional; if absent, `watch.mjs` synthesizes it automatically) |
| Last, after `verdict.md` | `verdict.json` (triggers `watch.mjs` to emit final verdict, `business-plan.html`, and persist `events.json`) |
## council.json
```json
{
  "title": "Raise coaching price to $3,500",
  "decision": "Raise the price from $2,000 to $3,500, and for whom.",
  "mode": "full",
  "options": [
    { "id": "A", "label": "Raise to $3,500 for everyone now" },
    { "id": "B", "label": "Raise for new clients only" },
    { "id": "C", "label": "Keep $2,000" }
  ],
  "weights": {
    "hormozi": { "weight": 3, "reason": "Pricing is his pillar" },
    "buffett": { "weight": 2, "reason": "Cash risk of losing clients" }
  },
  "seats": ["bezos", "graham", "hormozi", "garyvee", "martell", "wickman", "buffett"],
  "brief": "Two or three sentences.",
  "assumptions": ["Close rate holds at 50% (assumed)"]
}
```
## cruxes.json
```json
{
  "cruxes": [
    {
      "question": "Is customer cash enough to fund the next two hires?",
      "sides": [
        { "position": "Yes, prepay covers it", "seats": ["Hormozi", "Martell"] },
        { "position": "No, prepay is pulled-forward revenue", "seats": ["Graham", "Bezos"] }
      ]
    }
  ],
  "unanimous": false,
  "note": "One plain sentence on what the room is fighting about."
}
```
## draft.json
```json
{
  "option": "B",
  "label": "GO WITH CONDITIONS",
  "recommendation": "One or two sentences.",
  "conditions": ["Checkable condition"],
  "next_steps": ["Step with a date"],
  "cheapest_test": "One line.",
  "kill_criteria": "One line."
}
```
## business-plan.json (optional custom enrichment)
```json
{
  "executive_summary": "Two or three sentences summarizing the business move.",
  "value_proposition": "Core customer outcome.",
  "target_customer": "Sharpest initial buyer.",
  "pricing_and_offer": "Price, terms, and guarantee structure.",
  "marketing_plan": {
    "core_channel": "Where attention comes from.",
    "positioning_hook": "Headline message.",
    "cadence": "Weekly execution rhythm.",
    "tactics": ["Concrete action 1", "Concrete action 2"]
  },
  "finance_plan": {
    "runway_rule": "Cash floor rule.",
    "unit_economics_target": "LTV:CAC and payback target.",
    "capital_tips": ["Tip 1", "Tip 2"]
  },
  "operator_tips": ["Tip 1", "Tip 2"],
  "milestones": [{ "window": "Days 1-7", "goal": "...", "owner": "Founder", "metric": "..." }],
  "tiny_tweaks": [{ "step": "...", "why_tiny": "...", "evidence_metric": "..." }],
  "personal_motivation_note": "Action-oriented encouragement."
}
```
## verdict.json
```json
{
  "label": "GO WITH CONDITIONS",
  "call": "One or two sentences the founder can act on, naming the option.",
  "recommended": "B",
  "why": [
    { "point": "One line.", "seat": "Graham", "framework": "Startup = Growth" }
  ],
  "minority": { "seat": "Martell", "quote": "The seat's own words, copied from a card.", "would_have_to_be_true": "One line." },
  "next_steps": [ { "when": "This week", "action": "One line." } ],
  "kill_criteria": "One line.",
  "conditions": ["Checkable condition"],
  "fights": [ { "crux": "The question", "story": "Who was on each side, who moved, how it resolved." } ],
  "amendments": [ { "seat": "Buffett", "amendment": "One line.", "adopted": true, "reason": "One line." } ],
  "cheapest_test": "One line.",
  "revisit": "When and with what numbers.",
  "override_note": ""
}
```
The room automatically runs `optimizer.mjs` over the cards to populate weighted option scores, Monte Carlo `probBest`, `p10Downside`, `sensitivity` flip thresholds, `spread`, `confidence`, and `votes`, generates `business-plan.html`, appends the decision to `sessions/founder-memory.json`, and persists `events.json` atomically once `verdict.json` lands.


