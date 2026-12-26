# Change Request CR-028 — My workspace in the admin portal, first version

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-24 (23:58 UTC) and 2026-12-25 (22:38 UTC, answer 4); written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3, last part of the portal) |
| Date | 2026-12-26 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium |
| Status | Proposed; approved when this PR is merged. Contains CR-027, so merge CR-027 first |

> **Summary for the owner**
>
> 1. "My workspace" in the portal menu gets **Chat, Knowledge and Coordinator** (agenda, notes, tasks, reminders). They look and work like the user app.
> 2. It **starts empty** and has nothing to do with your customer account, also when both use the same e-mail address.
> 3. You can use **every published agent** there. No plan is needed.
> 4. Answers use **your own AI connection** of the portal, so they are on your AI bill.
> 5. **Only you** can open it. Sub-admins and customers cannot, and it is in no list and no number of the portal.
> 6. Reminders come in the portal and to your portal e-mail address. Telegram is not linked in the first version.
> 7. Daily report, Tracking and Meetings can follow later.

## 1. What is wrong or missing
RULE-144 and FR-159 are approved as a wish without a design (CR-022).

## 2. Why it matters (evidence)
Owner, 2026-12-24 16:14 UTC: the portal should have the same features as a user has. Card, 23:58 UTC: "Start empty". 2026-12-25 22:38 UTC: start with Chat,
Knowledge and Coordinator: "agree".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-144, OQ-32 | A wish; question open | RULE-161; EC-320..EC-323; OQ-32 answered |
| PRD, user stories, test cases | E-15 | FR-159, US-141, TC-513 | FR-178; US-158; TC-544..TC-546 |
| Impact analysis | §2 | None | R-49 |
| ADR-045 | New | ADR-043 §5: open | An account of its own type behind the staff session |
| Data model, API documentation, OpenAPI | Accounts, API-249 | None | Change with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Every published agent; 5 GB and 300 platform searches a month; no Telegram; deletion 30 days after another person becomes platform owner |
| Customers | None |
| Security | Some customer addresses are served on the portal's host for the platform owner only: closed list, own test for every address (TC-545) |
| Database | One additive migration, applied to staging only with the owner's yes, before the merge of the build PR |
| Not in this CR | Daily report, Tracking, Meetings, Telegram, export |

## 5. Affected IDs
BR-047 · FR-159, FR-178 · RULE-137, RULE-142, RULE-144, RULE-161 · EC-271, EC-320..EC-323 · US-141, US-158 · TC-513, TC-544..TC-546 · API-249 · ADR-038, ADR-043, ADR-045 · R-49 · OQ-32

## 6. Decision (owner)
- 2026-12-24 23:58 UTC, on a card: start empty.
- 2026-12-25 22:38 UTC: Chat, Knowledge and Coordinator first.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 24 and `gates/04-design.approved` to 23.
