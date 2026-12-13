# Todo app with AI — council verdict (SIMULATED run, 2026-12-13)

> Simulated faithfully by the agent using the seat lenses + the new
> decision/marketing layers. The live app was NOT run (no LLM key used;
> cloned/user code not executed in this pass). Scores below were computed
> by `forcedRanking()` / `buildGtmArtifact()`; seat scores are simulated.

## Brief [assumptions stated]
Solo builder in Egypt, limited budget, wants revenue not vanity.
Idea as pitched: "Todo app with AI" — capture tasks, AI prioritizes/reminds.
Options: A generic global consumer AI todo freemium; B niche Arabic
WhatsApp voice-to-task/follow-up for SME owners, pre-sell pilot first;
C done-for-you automation consulting wedge, productize later;
D kill it, audience/content first.
Door: two-way IF capped at a 14-day pre-sell test; one-way if months are
spent building A first (cash + morale burn).

## Seat cards (concise, simulated)
- Graham: A is a vitamin in a graveyard category; B has a specific user
  with a daily pain. Do things that don't scale: onboard pilots manually.
- Hormozi: A has no offer. B can charge because follow-up = money.
  Price on value, guarantee setup, never discount the pilot.
- GaryVee: Distribution is the product. Arabic demo content + direct
  outreach beats Product Hunt for this buyer.
- Egyptian Industrialist: Owner trusts WhatsApp and relationships, not a
  new app login. Sell the outcome (no lost quote), in Arabic, in person.
- MiddleEast SaaS: Egypt proves pain, Gulf pays. Same product, two price
  anchors [ASSUMPTION]. Watch churn: SMB tools die without weekly habit.
- Buffett: C pays sooner and risks less cash. B only with deposits first.
- Red Team: WhatsApp access/policy + Arabic transcription quality can
  kill B. No deposits = hobby. Generic todo A is dead on arrival.

## Forced ranking (computed, no ties)
1. B niche pre-sell pilot — 6.86
2. C consulting wedge — 6.44 (margin 0.42: close, so C is the named fallback)
3. D kill/audience first — 4.45
4. A generic AI todo — 2.46

## Dissent (verbatim, preserved)
- buffett: "Consulting wedge (C) pays sooner; B still risks building before cash."
- red-team: "WhatsApp access/policy and Arabic transcription quality can kill B; deposits or it is a hobby."

## Chair decision (ONE decision)
Pre-sell Option B niche pilot; do not build generic AI todo.
Owner: Moaaz. Deadline: 2026-12-27.
First 48h (by 2026-12-15): list 30 SME owners; message 10 for problem
interviews; record 1 Arabic demo (voice note -> task -> reminder).
Pre-mortem failure modes: (1) owners won't pay -> signal: interviews praise
but no deposits -> kill trigger below; (2) transcription/WhatsApp access
fails -> signal: pilot setup >2h/customer -> pivot to C; (3) no weekly
habit -> signal: <40% pilots active week 2 -> reshape or kill.

## Marketing artifact set [all economics = ASSUMPTION until measured]
- ICP: owner-led Egyptian/Gulf SME, 5-50 staff, owner/1-3 reps lose
  follow-ups inside WhatsApp.
- Pain: promised callbacks/quotes die in chat; typing tasks is friction.
- Offer: Arabic voice note on WhatsApp -> task, owner, due date, reminder,
  daily follow-up list; done-for-you setup in pilot.
- Value equation: dream 8 x likelihood 6 / (time 3 x effort 2) = 80 (strong).
- Pricing anchor: 299 EGP/mo Egypt, 19 USD/mo Gulf [ASSUMPTION price test].
- Unit economics [ASSUMPTION inputs]: gross/mo 239.2 EGP; LTV gross
  2,990 EGP at 8%/mo churn; max CAC for 3:1 = 996.67 EGP; at CAC 750 EGP
  LTV:CAC 3.99, payback 3.14 mo; break-even 63 customers at 15,000 EGP/mo
  fixed; break-even ROAS 1.25.
- Channels ranked (underpriced attention): 1 direct WhatsApp/phone
  outreach, 2 Facebook SME groups, 3 Arabic short demos, 4 partners
  (accountants/ERP-POS resellers), 5 LinkedIn Gulf, 6 Product Hunt (defer).

## 7/30/60/90
- Day 7 (2026-12-20): 10 problem interviews, 7 demos published.
- Day 30 (2027-01-12): 5 paying pilots, measured CAC <= 750 EGP.
- Day 60 (2027-02-11): 20 paying, >=60% weekly active.
- Day 90 (2027-03-13): 63 paying = break-even [on stated assumptions].

## Kill / pivot criteria
- <3 paid deposits by 2026-12-27 -> kill B, pivot to C consulting wedge.
- <5 paying pilots by 2027-01-12 -> kill/pivot, do not build more features.
- CAC > 750 EGP sustained by 2027-01-12 -> stop paid acquisition, fix offer/channel.
