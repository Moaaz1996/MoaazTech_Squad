# Change Request CR-033 — Price page, demo, free and lifetime plans

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-29 22:51 UTC ("work for all", point 4) and 23:00 UTC (answers 3 and 4); ENH-027, ENH-039; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2026-12-30 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Price page:** visitors see every plan you make in the portal, at once and without another step. Now that is your free trial only.
> 2. The button of every plan is "Start free trial". A paid plan starts after a message to your contact address, until online payment works.
> 3. **Demo:** visitors open ready sample conversations. They are marked "Example". No AI runs, so it costs you nothing.
> 4. **Free and lifetime plans:** when you give a customer a plan, you can also choose "Free until a day" or "For life". Only you can do this, not your sub-admins.
> 5. **Please know:** a plan is public the moment you save it. If you make a plan only to try something, archive it afterwards.

## 1. What is wrong or missing
A visitor cannot see what the product costs or how an agent answers. The platform owner cannot give a partner a plan without a price or an end.

## 2. Why it matters (evidence)
Owner, 2026-12-29 22:51 UTC: "a public price page, a demo for visitors, a business presentation, and free or lifetime plans"; 23:00 UTC: "display whatever i add please, from my side i will only add
the free trial"; free and lifetime plans "ok" (only the owner, by hand).

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Rules, edge cases | None | RULE-167, RULE-168, RULE-169; EC-338..EC-343; notes on RULE-120, RULE-159, RULE-162 ("no prices until online payment" ends) |
| PRD, user stories, test cases | New epic E-18 | None | FR-184..FR-186; US-164..US-166; TC-559..TC-562 |
| ADR-047 | New | None | Public function, recorded demo, two more periods |
| Data model, API documentation, OpenAPI | Plans | None | Change with the build (API-207) |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Only the trial that new accounts get is shown; "Price on request" without a price; a payment outside the platform is written in the reason; an archived plan that is held for life goes on |
| Database | One additive migration, applied to staging only with the owner's yes, before the merge of the build PR |
| Legal | Before production: VAT and prices only in dollars (OQ-37, OQ-38) |
| Not in this CR | The presentations (documents, no change of the product), online payment, discount codes |

## 5. Affected IDs
BR-030, BR-049 · FR-184..FR-186 · RULE-113, RULE-116, RULE-117, RULE-120, RULE-159, RULE-160, RULE-162, RULE-167..RULE-169 · EC-338..EC-343 · US-164..US-166 · TC-559..TC-562 · API-207 · ADR-040,
ADR-047 · R-52 · SEC-100

## 6. Decision (owner)
- 2026-12-29 22:51 and 23:00 UTC: build it, with the answers above.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 29 and `gates/04-design.approved` to 28.
