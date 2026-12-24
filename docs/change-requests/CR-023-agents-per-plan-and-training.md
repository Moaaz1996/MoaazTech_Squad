# Change Request CR-023 — Agents per plan, the customer's choice, and training an agent

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-24 (16:50, 16:51, 18:58, 19:07 and 19:09 UTC); written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3, admin portal part B) |
| Date | 2026-12-24 |
| Affects approved phase(s) | 03, 04 (and the security review of CR-020) |
| Priority | High (the Agents page waits for it) |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Agents per plan:** for each plan you choose the **list of agents** and the **number** a customer may use. A new agent goes to nobody until
>    you add it to a plan.
> 2. **The customer chooses** that many agents from the list. **The choice is final:** a chosen agent cannot be changed for another one, and more
>    agents need a bigger plan. **Only you, or a sub-admin you give the permission, can swap**
>    a customer's agent if needed, with a reason; the customer is told. The Coordinator is always included and does not count.
> 3. **Training:** each agent has its own knowledge base. You add files and texts, test the agent, and publish. You can go back to the
>    older version, or withdraw a file at once.
> 4. **Customers never see or download your training files.** But an agent can quote what it learned, and the matching parts go to the customer's
>    own AI provider. So do not put secrets in them.
> 5. **Bigger plan:** the chosen agents stay and the customer chooses the extra ones. **Smaller plan:** the agents chosen first stay, the others are
>    switched off. Nothing is deleted.
> 6. Existing plans start with "all agents", so nothing changes until you set the lists. The **Plans page** is built together with Agents.

## 1. What is wrong or missing
RULE-114 gives every enabled agent to every account, and leaves limits by plan for Wave D. "Expertise knowledge" is named there, but no rule or
design says how an agent is trained.

## 2. Why it matters (evidence)
- Owner, 16:50 UTC: the agents he adds are not for all customers; it depends on how many agents a plan has; each agent has the knowledge
  base he trains it with.
- The Agents page (portal part B) cannot be built without these rules.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | BR-014, BR-046, RULE-114, RULE-124 | Every agent for every account | New RULE-145 (list and number), RULE-146 (customer's choice), RULE-147 (training); EC-273..EC-284; OQ-33 |
| PRD | FR-127, FR-128 | As above | New FR-160..FR-164 |
| User stories, use cases, test cases | E-15 | As above | New US-142..US-145, UC-046, UC-047, TC-514..TC-521 |
| Impact analysis | §2 | None | New R-43 (content of training files) |
| ADR-044 (new); ADR-027, ADR-029, ADR-040, ADR-043 | Amendments | Expertise "attaches later" | Plan lists; one database check for every channel; knowledge that belongs to a version; own tables customers cannot read |
| Architecture, data model | §2.12 | As above | `platform.plan_agent`, three knowledge tables, three functions, `agent.chosen_at` |
| API documentation, OpenAPI, sequence diagrams | API-026, API-029, API-205, API-206, API-212, API-228 | As above | New fields; new API-240..API-246 |
| Security review | SEC-094, SEC-095 (new) | None | Agents outside the plan; leaks and harmful content in training files |
| Gate 04 | Deliverables | ADR-042 and ADR-043 missing in the list | Both and ADR-044 added |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Coordinator not counted; if the number covers the whole list, all its agents are on; one new choice at the first paid plan after the trial; a deleted agent frees its place; a swap only to another agent of the plan's list; the swap permission is in no default role; an extra agent for chosen accounts counts in their number; 25 MB a file, 20,000 characters a text, 100 items and 200 MB per version; no images or audio; up to 1,500 tokens of expertise in an answer |
| Customers | Nothing changes until the lists are set. Then an account keeps the agents that are on; they count as chosen |
| Cost | Up to 1,500 more tokens per answer on the customer's key; a little storage for the platform |
| Database | In the catalogue migration of part B (M6), applied to staging only with the owner's yes |
| Not in this CR | Selling extra agents, prices, search by meaning in training files |

## 5. Affected IDs
BR-014, BR-046 · FR-127, FR-128, FR-160..FR-164 · RULE-114, RULE-115, RULE-124, RULE-145..RULE-147 · EC-273..EC-284 · US-142..US-145 · UC-046, UC-047 ·
TC-514..TC-521 · API-026, 029, 205, 206, 212, 228, API-240..API-246 · ADR-027, 029, 040, 043, ADR-044 · R-43 · SEC-094, SEC-095 · OQ-33

## 6. Decision (owner)
- 16:50 UTC: agents are given by plan, not to every customer; the admin creates and shares agents and trains each one with its knowledge base.
- 16:51 UTC, on a card: both a list per plan, chosen by the owner, and a number; the customer picks that many from the list.
- 18:58 UTC: the choice is final; the customer cannot change chosen agents and can upgrade the plan to get extra agents (OQ-33 decided).
- 19:07 UTC: only the platform owner can swap between a customer's agents if needed.
- 19:09 UTC: sub-admins can do it too when they have the permission.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` and `gates/04-design.approved` to 19.
