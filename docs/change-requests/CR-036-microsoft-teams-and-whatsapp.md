# Change Request CR-036 — Microsoft Teams now, WhatsApp when Meta allows it

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-29 22:51 UTC ("work for all", point 2) and 23:00 UTC (answer 7: no accounts at Microsoft 365 and Meta now); ENH-035, ENH-036; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2026-12-30 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Microsoft Teams:** customers chat with their agents in a private chat in Teams, as on Telegram. The company's IT administrator installs the app once; each
>    person links with a code.
> 2. **WhatsApp cannot be offered in Saudi Arabia now.** Meta forbids AI assistants on WhatsApp for businesses and ends such numbers. There are exceptions only for phone
>    numbers from Europe, the United Kingdom, Türkiye and Brazil.
> 3. **My proposal:** build Teams now and wait with WhatsApp. If you want WhatsApp for customers from those countries already, tell me; it is question OQ-40.
> 4. Teams costs you nothing for messages. Before customers can use it you need a free registration at Microsoft and one company account for a real test.

## 1. What is wrong or missing
Customers can chat with agents outside the web app only on Telegram.

## 2. Why it matters (evidence)
Owner, 2026-12-29 22:51 UTC: "WhatsApp and Microsoft Teams, to chat with the agents there". On 2026-11-21 the owner did not accept the risk that Meta blocks the number (CR-002); since then Meta
has started to do it (sources: ADR-050).

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Rules, edge cases, questions | RULE-039..RULE-041 (WhatsApp in v2) | RULE-173, RULE-174; EC-352..EC-356; OQ-40; notes on RULE-040, RULE-042, RULE-043, RULE-045 |
| PRD, user stories, test cases | New epic E-20 | FR-046, FR-089 deferred | FR-192; US-171, US-172; TC-572..TC-575 |
| ADR-050 | New | None | Own small client, one core for both channels, security review |
| Data model, API documentation, OpenAPI | Channels | Telegram only | Change with the build (API-269..API-271) |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Private chat only; no files and voice in Teams at first; package for the administrator first, store later; expert agents in Teams on at first; WhatsApp waits |
| Database | One additive migration, applied to staging only with the owner's yes |
| Library | `jose` for checking signatures |
| Not in this CR | WhatsApp, group chats, the listing in Microsoft's store |

## 5. Affected IDs
BR-035 · FR-044, FR-046, FR-089, FR-090, FR-192 · RULE-039..RULE-045, RULE-105, RULE-152, RULE-173, RULE-174 · EC-352..EC-356 · US-042, US-171, US-172 · TC-134..TC-139, TC-572..TC-575 ·
API-269..API-271 · ADR-012, ADR-015, ADR-050 · R-55 · SEC-105, SEC-106 · OQ-40

## 6. Decision (owner)
- 2026-12-29 22:51 and 23:00 UTC: build it, with test doubles until there are real accounts.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 32 and `gates/04-design.approved` to 31.
