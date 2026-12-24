# Change Request CR-024 — The Coordinator is an agent of the plan

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-24 (21:01, 21:03 and 21:05 UTC); written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3, admin portal, after the test of part B1 on staging) |
| Date | 2026-12-24 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Coordinator:** you put it in a plan's list or leave it out, like every agent. It **counts as one agent**, and the customer chooses it or not.
> 2. **Without the Coordinator** a customer has no Today, Notes, Tasks and Reminders pages. Everything else works. In Telegram the customer must write
>    "@" and the agent's name in the first message. The page says this before the customer chooses.
> 3. **Nobody loses it now:** accounts that have the Coordinator today keep it.
> 4. **Trial plan:** it stays as it is, as you decided at 21:05 UTC.

## 1. What is wrong or missing
RULE-145 gives the Coordinator to every plan without counting it.

## 2. Why it matters (evidence)
Owner, 21:01 UTC, after using the Plans page on staging: "the coordinator isnt for all plans i have to choose it".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-002, RULE-043, RULE-067, RULE-145, RULE-146 | Coordinator always there, not counted | Notes; new RULE-148; EC-285..EC-289 |
| PRD, user stories, use cases, test cases | E-15 | As above | FR-165; US-146; TC-522..TC-524 |
| Impact analysis | §2 | None | R-44 |
| ADR-040, ADR-044 | Amendments | As above | One check for the Coordinator in the database |
| Data model, API documentation | Errors | None | `app.has_coordinator`; `COORDINATOR_NOT_AVAILABLE` |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | A customer cannot switch off a chosen Coordinator; its data is kept when it is lost, and missed reminders are not sent later; existing accounts keep it, also one above the number; plans with a list get it added and their number goes up by one |
| Customers | Nothing changes for existing accounts |
| Security | Checked on the server in every channel (as SEC-094) |
| Database | One migration, applied to staging only with the owner's yes, before the merge of the build PR |
| Not in this CR | Training files (CR-023 is approved and is built next) |

## 5. Affected IDs
BR-046 · FR-160, FR-161, FR-165 · RULE-002, 043, 067, 145, 146, RULE-148 · EC-285..EC-289 · US-146 · UC-046 ·
TC-522..TC-524 · API-026, 029, 205, 206 · ADR-040, ADR-044 · R-44

## 6. Decision (owner)
- 21:01 UTC: he wants to choose per plan whether the Coordinator belongs to it.
- 21:03 UTC, on a card: the Coordinator is in the list and counts as one agent (not a separate switch).
- 21:05 UTC: the trial plan stays as it is; it cannot be disabled (his first wish of 21:01 UTC is withdrawn).
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` and `gates/04-design.approved` to 20.
