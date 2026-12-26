# Change Request CR-027 — Monthly and yearly prices and discounts for the plans

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-25 (22:38 UTC, answers 1, 5 and 6); written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3, Plans page) |
| Date | 2026-12-26 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Prices:** on the Plans page you type two prices for each paid plan, for a month and for a year, in US dollars. The page shows what
>    a year saves. Dollars are the only currency, for add-ons too.
> 2. **A discount for a plan:** a percentage with a first and a last day, for the monthly price, the yearly price or both. Everybody who takes the plan in
>    these days gets it. Then the normal price comes back by itself.
> 3. **A discount for one customer:** a percentage with a first and a last day, only for this account.
> 4. **Both at once:** the better one counts. They are never added together.
> 5. **What is agreed stays:** a customer keeps the price of the running month or year when you change the plan.
> 6. **Only you** change prices and discounts, with a reason, and everything is in the audit log.
> 7. **Until online payment works** you give the plan by hand and the portal writes down the price. Discount codes come with online payment.

## 1. What is wrong or missing
The Plans page has the features of a plan but no price (ADR-040 §1 left prices to Wave D). Discounts are not described anywhere.

## 2. Why it matters (evidence)
Owner, 2026-12-25 23:21 UTC: "lets fix it Dollar to be the main price and currency no other currencies". 22:38 UTC: "agree and i need it configurable in admin portal with new page
called plans [...] the ability to create plans with the predefined features and allow discounts too"; on online payment: "let's skip this part now till we confirm".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Plans | No prices | RULE-159, RULE-160; EC-315..EC-319 |
| PRD, user stories, test cases | E-15 | None | FR-176, FR-177; US-156, US-157; TC-541..TC-543 |
| Impact analysis | §2 | None | R-48 |
| ADR-040 | New §10 (amendment) | Prices are Wave D | Prices, discounts and the price kept with the subscription |
| Data model, API documentation, OpenAPI | Plans, subscriptions | No prices | Change with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Percentage from 1 to 100; first and last day are required; the better discount counts; a discount is for the period that starts while it runs; a warning when a year saves nothing; the account owner sees the own price in Settings |
| Customers | Nothing changes for running trials and plans; they have no price |
| Security | Prices and discounts only by the platform owner, checked on the server and in the database; no price is accepted from a request |
| Database | One additive migration, applied to staging only with the owner's yes, before the merge of the build PR |
| Not in this CR | Online payment, discount codes, invoices, VAT, renewals, refunds |

## 5. Open questions
| ID | Question | Needed before |
|---|---|---|
| OQ-37 | Do the prices include VAT, and does the platform owner have to charge it in Saudi Arabia and in the EU? For the accountant or lawyer. Until then a price is the whole amount the customer pays | The first real sale |
| OQ-38 | Is it allowed to show prices only in US dollars to customers in Saudi Arabia and in the EU? For the lawyer | The first real sale |

## 6. Affected IDs
BR-044, BR-049 · FR-146, FR-176, FR-177 · RULE-117, RULE-132, RULE-159, RULE-160 · EC-315..EC-319 · US-127, US-156, US-157 · TC-541..TC-543 · API-172, API-204..API-207, API-248 ·
ADR-040 · R-48 · OQ-37, OQ-38

## 7. Decision (owner)
- 23:21 UTC: US dollars are the only currency (replaces the answers of 22:38 and 23:16 UTC, riyals or euros by the customer's place).
- 22:38 UTC: monthly and yearly plans; prices and discounts are set in the admin portal; online payment waits.
- 23:21 UTC, on a card: discounts for a plan and for one customer; codes later, with online payment.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 23 and `gates/04-design.approved` to 22.
