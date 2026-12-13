# Report template (the Chair's verdict)
Written by the Chair in plain English. No em dashes. No AI filler: state each point once, no tee-ups, no "here's the thing". Seat quotes keep their own voice. Keep the whole report under about 1,000 words; the round files hold the detail.
```markdown
# Roast Room: [decision in a few words]
[date] · Seats: [list] · Rounds: [n] · Mode: [full | quick | named seats]
## Verdict: [GO | GO WITH CONDITIONS | RESHAPE | WAIT | DON'T DO IT] (Option [X])
**The call:** [one or two sentences the founder can act on, naming the option]
Option scores: A x.x · B x.x · C x.x · Support for the resolution x.x/10 · Confidence n/10 · Spread n · Vote: [n] endorse, [n] amend, [n] dissent
[Any override applied from optimizer.mjs, in one line, or omit]
## Scorecard
| Seat | Weight | Final stance | A | B | C | Pillar score | Moved? | Their line |
|---|---|---|---|---|---|---|---|---|
| Buffett (money) | 3 | ... | 1 | 6 | 7 | 8 | gated B to C default | "[their one line for the founder]" |
Math: [one line per option, exact optimizer output]
Monte Carlo win probability: [A xx% · B yy%] · P10 downside: [A x.x · B y.y]
## Sensitivity Matrix (What Would Have to Be True)
- [Exact flip threshold from `optimizer.mjs`, e.g. "Option B leads Option A by 1.2 weighted points (flips if Hormozi shifts by 3.6 pts)."]
- [Top rejected option(s) and why they lost or failed hard constraints.]
## Why the council landed here
[3 to 5 bullets: the arguments that carried the room, each tagged with the seat and framework, e.g. (Hormozi, Value Equation)]
## Where they fought
[One short block per crux: the question, who was on each side, who moved and why, how it resolved or why it did not]
## Pre-Mortem & Minority Report
[The strongest dissent or pre-mortem failure scenario, in the seat's words, and what would have to be true for them to be right.]
## Conditions
[Each checkable: a number, a date, or a test result. Say which must clear before the irreversible step.]
## 7-Day Validation & Action Plan
1. This week: [action] (owner)
2. [Next milestone with date]
3. [Decision date]
**Cheapest test:** [the smallest reversible VoI test that checks the riskiest assumption before committing]
**Kill criteria:** [the exact signal that means abort/pivot, and what happens then]
**Revisit:** [when to bring this back to the council, and with which numbers]
---
Simulated advisors built from each person's public work. They are not the people and do not speak for them.
```


