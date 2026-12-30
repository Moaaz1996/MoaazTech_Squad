# ADR-047 — Price page from the plans of the portal, a recorded demo, and free or lifetime plans as a kind of period

| Field | Value |
|---|---|
| Status | **Proposed** (CR-033, 2026-12-30); accepted when CR-033 is merged. Amends [ADR-040](ADR-040-plans-and-trials.md) (plans and subscriptions) |
| Date | 2026-12-30 |
| Deciders | The owner (decisions of 2026-12-14 and 2026-12-29), solution-architect |
| Related | RULE-167..RULE-169, RULE-113, RULE-116, RULE-159, RULE-160, RULE-162; FR-184..FR-186; EC-338..EC-343; US-164..US-166; API-207; R-52; SEC-100 |

## Context
Plans, prices and discounts live in the portal. Visitors cannot see them. Special plans were planned for "after online payment" (ENH-039); the owner wants them now.

## Options

| Question | Option | For | Against |
|---|---|---|---|
| Price page | **A. A server page that reads one database function made for visitors** | Always the plans of the portal; nothing to publish; only chosen columns leave the database | One small query for each visit |
| | B. A page with typed prices | Fast | Differs from the portal sooner or later |
| Demo | **A. Recorded conversations in the text files of the app** | No AI key, no cost, no abuse, works in both languages | New samples need a release |
| | B. A live demo with a small quota | Impressive | Uses the owner's key (against RULE-113) and invites abuse |
| Free, lifetime | **A. Two more values of the period when a plan is given** | Plan, limits, audit and rights stay as they are; every paid plan can be given so | The period column of the request has four values |
| | B. Own plans with the kind "free" and "lifetime" | Visible as plans | The list of plans grows, and the price page would have to hide them |

## Decision
Option A for each question.

1. **Function `app.public_plans()`** (security definer, role `msq_global` only, like the contact address): for each plan that is not internal and not archived, and of the trials only the
   default one: names, kind, for whom, trial days, limits, names of the agents that can be chosen, prices with the running discount of the plan and its last day. No code, no id, no discount of a customer.
2. **Pages `/{locale}/prices` and `/{locale}/demo`** in the look of the landing page (design-system.md §11), open to everybody, listed by search engines only on the real address
   (DEV-265). If the function fails, the page shows "coming soon" (EC-338).
3. **Demo:** the conversations are texts in `messages/*.json`. The component gets no network function. With less motion everything is shown at once.
4. **API-207** takes `period` `month`, `year`, `free` or `lifetime`. `free` needs `endsAt`, `lifetime` refuses it; both refuse `expectedPriceMinor`. The database function checks again that the
   caller is the platform owner. The subscription keeps it as its period (`billing_period` gets the two values `free` and `lifetime`); the price is then 0, and `lifetime` has no end.

## Consequences
- Good: one source for plans and prices; no new service; no cost for visitors.
- Bad: a plan is public the moment it is saved; the page "New plan" says so (R-52).
- Security: **SEC-100** the public function gives away internal facts (customers, codes, discounts of one customer). Closed columns and a test (TC-560).
- Before production: VAT and currency wording (OQ-37, OQ-38).
