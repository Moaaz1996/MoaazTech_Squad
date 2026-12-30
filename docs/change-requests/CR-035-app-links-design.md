# Change Request CR-035 — Design of the links to calendars, mail, OneDrive and Google Drive

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-29 22:51 UTC ("work for all", point 3); written up by the solution-architect and security-reviewer |
| Raised in phase | 05 |
| Date | 2026-12-30 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Your rules of 24 December stay:** own accounts, agents only prepare, the customer confirms each time, no limit on connections, only with an active plan.
> 2. **New at Google:** from 1 February 2027 AI agents may read Google calendars and mail only through Google's new service for agents. The design uses it
>    from the start, so nothing has to be rebuilt.
> 3. **New at Google:** when a customer disconnects Google, the files copied from Google Drive must be deleted here too. The page says this before.
>    Files from OneDrive stay.
> 4. **An answer uses the web or the calendar and mail, never both.** So private text can never get into a web search.
> 5. **Built and tested with test accounts of our own making.** Before customers can use it you need two free registrations (Microsoft, Google) and their review
>    of your company.

## 1. What is wrong or missing
CR-025 has the rules but no design, and it put the build after online payment. Google changed its terms for AI tools on 24 November and 21 December 2026.

## 2. Why it matters (evidence)
Owner, 2026-12-29 22:51 UTC: "can you work for all please", with point 3 "Links to calendars, mail, OneDrive and Google Drive". Sources of the provider rules: ADR-049, Context.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | §6.20, §7, §12 | Built after online payment | Built now; notes on RULE-149, RULE-150, RULE-156; EC-348..EC-351; OQ-39 |
| PRD, test cases | §5.4 | No design | TC-569..TC-571 |
| ADR-049 | New | None | Adapters, connections, tools, confirm cards, plans, interfaces, security review |
| Data model, API documentation, OpenAPI | — | None | Change with each step of the build (API-257..API-268) |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Files from Google Drive are deleted when Google is disconnected; own page for choosing OneDrive files; web or apps in one answer |
| Database | Additive migrations, one for each step, applied to staging only with the owner's yes |
| Cost | None for Microsoft. Google: free up to a daily quota for the whole platform (R-54) |
| Not in this CR | Other apps, sending without Confirm, reading in the background |

## 5. Affected IDs
BR-054 · FR-166..FR-172 · RULE-149..RULE-156 · EC-290..EC-306, EC-348..EC-351 · US-147..US-153 · TC-525..TC-534, TC-569..TC-571 · API-257..API-268 · ADR-049 · R-45, R-46, R-54 ·
SEC-101..SEC-104 · OQ-34..OQ-36, OQ-39

## 6. Decision (owner)
- 2026-12-29 22:51 UTC: build the links now.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 31 and `gates/04-design.approved` to 30.
