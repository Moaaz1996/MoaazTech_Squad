# Change Request CR-022 — Full admin portal: dashboard, agents, AI connections and the look of the user app

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-24 (16:14 and 16:18 UTC); written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3) |
| Date | 2026-12-24 |
| Affects approved phase(s) | 03, 04 (and the security review of CR-020) |
| Priority | High (the next portal build waits for it) |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. The admin portal gets the **same look and menu as the user app** and starts with a **dashboard** of the whole platform: users, active
>    accounts, running trials, agent answers, failed answers, most used agents and "Needs your attention".
> 2. **Agents:** you create and change agents in the portal and **test** them before customers get them.
> 3. **AI connections:** you connect your **own AI keys**, only for your tests and later your workspace. They can **never** pay for a customer. The
>    same page shows how customers' connections are doing, as totals.
> 4. **My workspace** (Chat, Coordinator, Daily report, Tracking, Meetings, Knowledge) comes as the last part, private to you.
> 5. What does not change: nobody at the platform sees customers' chats, files or keys. Only you can open customers' knowledge, with a
>    reason, and every look is logged.
> 6. **When Agents goes live, customers use the agents of the platform and can no longer create or change own agents.** You decided this on
>    2026-12-16 (Q-4); it now happens with this build.

## 1. What is wrong or missing
The approved portal has no start page with numbers, no way to try an agent, no AI connection of the platform and no features for the owner's own
work. FR-132 describes single staff pages, and ADR-031 says that no platform AI key exists. The owner expected a portal that looks and
works like the user app.

## 2. Why it matters (evidence)
- After the first sign-in on staging the owner asked where the dashboard is (2026-12-24, 16:10 UTC).
- Agents reach every customer. Without a test the first person to try a new instruction is a customer.
- A refused key or an empty balance of a customer is seen today only one account at a time.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | BR-045, BR-047, RULE-113..RULE-116 | Staff pages without start page; no platform AI key | New RULE-141 (dashboard, menu), RULE-142 (own AI connections), RULE-143 (agent test), RULE-144 (workspace); EC-264..EC-272; OQ-32 |
| PRD | FR-126, FR-127, FR-132 | As above | New FR-155..FR-159 |
| User stories, use cases, test cases | E-15 | As above | New US-138..US-141, UC-044, UC-045, TC-506..TC-513 |
| Impact analysis | §2 | None | New R-42 (the platform holds an own AI key) |
| ADR-043 (new); ADR-027, ADR-029, ADR-031 | Amendments | No platform AI key anywhere | Own table that customer code cannot read; totals function; test without tools and stored text |
| Architecture, data model | §2.12 | As above | `platform.ai_connection`, `platform.agent_test_usage`, two totals functions, one index |
| API documentation, OpenAPI, sequence diagrams | Admin | API-167..API-232 | New API-233..API-239 |
| Security review | SEC-092, SEC-093 (new) | None | Totals without leaks; theft and misuse of the platform's key |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Numbers at most 1 minute old; "today" in the viewer's time zone; one main and one backup connection, for chat; 20 messages in a test and 200 test messages a day; no web search or other tools in a test; test numbers kept 13 months |
| Cost | Tests are paid by the owner's own AI key. The owner should also set a spending limit at the AI provider |
| Customers | No change from the dashboard and AI connections. With Agents: the texts of today's built-in agents become the platform's agents; the owner's own agents stay available to the owner's account only (RULE-128) |
| Database | Two migrations, each applied to staging only with the owner's yes: the platform's AI connections and totals; the agent catalogue (M6 of CR-020, rehearsed first, stops on conflicts) |
| Not in this CR | The design of "My workspace" (own change request after OQ-32); income on the dashboard (with online payment) |

**Build order (owner, 16:18 UTC):**

| Part | Content |
|---|---|
| A | New menu, dashboard, AI connections. Until part B the most used agents are the built-in ones |
| B | Agents: catalogue, drafts, approval, test |
| then | Online payment (own change request), then teams and places (CR-021) |
| then | The rest of the portal: Usage, Plans, Error logs, Sub-admins, Audit log, and My workspace |

Trial-end reminder e-mails (TD-082) are built before the first automatic trial ends, whatever part is being built.

## 5. Affected IDs
BR-045, BR-046, BR-047 · FR-126, 127, 132, FR-155..FR-159 · RULE-113..RULE-116, RULE-141..RULE-144 · EC-264..EC-272 · US-138..US-141 · UC-044,
UC-045 · TC-506..TC-513 · API-233..API-239 · ADR-027, 029, 031, ADR-043 · R-42 · SEC-092, SEC-093 · OQ-32

## 6. Decision (owner)
- 16:14 UTC: the portal has a dashboard with the statistics of the whole platform, Agents, AI connections and the same features a user has.
- 16:18 UTC, on a card: first the change request for the whole portal; then Dashboard, Agents and AI connections with the new menu; then
  online payment; then the rest.
- Merging this CR PR = approval, including the proposed values of §4. OQ-32 stays open and blocks only the workspace. Gate files
  `revision:` bumped: `gates/03-analysis.approved` and `gates/04-design.approved` to 18.
