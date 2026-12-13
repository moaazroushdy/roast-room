# Seats
`roster.json` (one folder up) is the source of truth: every seat, its key, pillar, question, and scorecard dimension, plus the default board and how the board is picked. The seven seats that ship with the Roast Room:
| Seat | Agent | Pillar | Owns the question | Failure-Mode Ownership | Brain |
|---|---|---|---|---|---|
| Bezos | `council-bezos` | Strategy and decisions | Is this the right bet, and how reversible is it? | One-way door traps, long-term customer erosion | `brains/jeff-bezos/` |
| Graham | `council-graham` | Product and startups | Is this something people actually want, and is it growing? | Premature scaling, building without pull | `brains/paul-graham/` |
| Hormozi | `council-hormozi` | Offers, pricing, and sales | Will people pay, how much, and how do we close? | Unit economics, offer elasticity, 30-day cash | `brains/alex-hormozi/` |
| Gary V | `council-garyvee` | Marketing and attention | Where does the attention come from, and is it underpriced? | Overpriced channels, weak creative | `brains/gary-vaynerchuk/` |
| Martell | `council-martell` | People, hiring, and founder time | Who does this, and what does it cost the founder's calendar? | Founder calendar bottleneck, premature COO | `brains/dan-martell/` |
| Wickman | `council-wickman` | Operations and scaling | Can the business run this without the founder holding it together? | Process collapse, missing ownership | `brains/gino-wickman/` |
| Buffett | `council-buffett` | Money and capital | What does it do to cash, risk, and long-term value? | Permanent capital loss, liquidity ruin | `brains/warren-buffett/` |
On-call specialist, adversarial, quantitative, and regional seats (in `roster.json`):
| Seat | Agent | Pillar | Owns the question | Failure-Mode Ownership | Brain |
|---|---|---|---|---|---|
| Naval | `council-naval` | Leverage and wealth | Does this build leverage and equity you own, or does it just rent out your time? | Time-renting traps, zero-leverage scaling | `brains/naval-ravikant/` |
| Codie | `council-sanchez` | Buying and owning small businesses | Should you build this, or buy something that already works? | Build-from-zero risk vs proven cash flow | `brains/codie-sanchez/` |
| Sara | `council-blakely` | Consumer product and brand from zero | Will customers love it enough to sell it for you, without outside money? | Weak product masked by paid ad spend | `brains/sara-blakely/` |
| Leila | `council-leila` | Leadership and scaling teams | Can your team and your leadership carry this, and who has to change? | Hiring ahead of lead flow, culture drift | `brains/leila-hormozi/` |
| Elon | `council-musk` | First principles and execution speed | What is the real constraint here, and can we cut steps and build it faster? | Optimizing dumb requirements, slow supply | `brains/elon-musk/` |
| Red Team | `council-red-team` | Adversarial Pre-Mortem | If this fails catastrophically in 6 months, why did it happen? | Unanimous blind spots, fragile assumption chains | `brains/red-team/` |
| Quant Auditor | `council-quant-auditor` | Unit Economics and Runway Audit | Do the unit economics and cash-trough math survive a P10 downside? | Cash troughs during ramp, unverified payback | `brains/quant-auditor/` |
| Industrialist | `council-egyptian-industrialist` | Egyptian manufacturing and ERP market | Will an Egyptian factory owner actually write a check for this, and at what price in EGP? | EGP purchasing ceiling, local implementer rivalry | `brains/egyptian-industrialist/` |
| ME SaaS | `council-middleeast-saas` | Middle East SaaS and regional B2B | Can a regional SaaS seller close Egyptian factories at this price, on these terms, in this sales cycle? | Annual upfront norms, 60–90 day buyer cycle | `brains/middleeast-saas/` |
## Relevance weights
| Weight | Meaning |
|---|---|
| 3 | This decision lives in the seat's pillar (1–2 seats max) |
| 2 | The pillar is materially affected |
| 1 | The pillar is touched at the edges |
## Cross-Seat Dependency Rules
- Whenever Hormozi proposes a higher price or faster sales scale, **Buffett** and **Quant Auditor** must challenge churn elasticity and ramp cash trough.
- Whenever Martell or Leila proposes a hire, **Wickman** and **Quant Auditor** must verify weekly leading KPIs and cash payback.
- Whenever Round 1 converges within 1 point across seats, **Red Team** (or the highest-risk dissenting seat) must argue the strongest counter-hypothesis in Round 2.
- For MENA / Egyptian B2B or factory decisions, include **Egyptian Industrialist** and **Middle East SaaS** so pricing and channel math stay grounded in local buyer reality.


