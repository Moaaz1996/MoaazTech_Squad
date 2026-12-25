# Change Request CR-026 — The team owner divides the plan's limits; everybody has own knowledge

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-25 (16:40, 17:13, 17:14, 17:24, 17:30 and 17:38 UTC); written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3, teams, after the first look on staging) |
| Date | 2026-12-25 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **You make only the team plan:** how many people, which agents and how many, and the totals for the whole team, for example 1,500 web searches a
>    month and 25 tracking tasks. The separate member plan ("Basic") goes away.
> 2. **The team owner divides the totals** between the members. All parts together can never be more than the total, also when parts are moved during the month.
> 3. **At the start everybody has an equal part**, 300 of 1,500 for 5 people. If the team owner gives Sara 600, the other four have 225 each.
> 4. **Agents:** the team owner or an admin chooses them from your plan (works today) and gives each agent to everybody or only to chosen members (new).
> 5. **AI tokens** are not part of your plan. The team owner can set a token limit for a member, to protect the own AI bill.
> 6. **Buying the plan, and add-ons that members buy,** come with online payment. A member's add-on comes on top of the own part.
> 7. **The team owner is one of the people in the team plan** and uses the own part of it until the plan ends. Members cannot buy plans.
> 8. **One set of chats:** creating a team turns the person's own account into the team. Chats, files and agents stay, and stay private. Built with
>    online payment, because the payment creates the team.
> 9. **Knowledge:** everybody has own knowledge for each agent. Nobody else sees it until the person shares it by hand.
> 10. **A removed agent:** its knowledge is kept, and the person can choose to delete it.
> 11. **Two places** exist only for a person who had an own account and joins somebody else's team. In Telegram this person sees the name of the place and
>     a "Switch" button.

## 1. What is wrong or missing
RULE-139 gives every place a member plan with fixed limits that the platform owner sets. The team owner can only lower the token limit.
"Chosen members" for an agent (RULE-114) is approved but not built (DEV-239). In a team only the owner and admins can add knowledge, and it is for
everybody at once (DEV-211). RULE-138 gives the team owner a second, empty account next to the personal one.

## 2. Why it matters (evidence)
Owner, 16:40 UTC: "the customer will decide each member limits [...] he has the right to split the limits not me". 17:13 UTC: "if i gave for example
1500 searches then he decide how much for each but not exceed 1500 in total members". 17:30 UTC: "either he is in team or alone he uses own chat no need
to double it". 17:38 UTC: "the knowledge base for each member is for own not for all except when you add knowledge base then you can share with your team
manually".

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-139 and related rules | A member plan for each place | Notes; new RULE-157; EC-307..EC-311 |
| BRD | RULE-111, 126, 138, 105 | Team next to the personal account; shared knowledge only by admins | RULE-111 comes back, changed; new RULE-158; EC-312..EC-314; name of the place and Switch in Telegram |
| PRD, user stories, test cases | E-15 | As above | FR-173..FR-175; US-154, US-155; TC-535..TC-540 |
| Impact analysis | §2 | None | R-47 |
| ADR-040 | New §9 (amendment) | Member plans (§8) | Totals of the team, parts of the places, two checks in the database |
| ADR-030 | Amendment | Members cannot share | Private first, shared by its creator |
| Data model, API documentation, OpenAPI | Places, plans | `member_plan_id`, API-232 | `search_part`, `task_part`; API-230 and API-231 extended; API-232 withdrawn. The schemas change with the build |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | Only the team owner changes parts, admins see them; free places have a part too; with a smaller plan, parts set by hand that no longer fit become equal again; a token limit for a member has no upper limit from the plan; owner and admins can stop the sharing of knowledge or delete shared knowledge; others cannot change it; knowledge that a team has today stays shared; name of the place and Switch in Telegram |
| Customers | No team has bought a plan yet. The test organization on staging keeps its places |
| Security | Parts are checked on the server and in the database, also for simultaneous requests; only numbers are shown (as SEC-091). Privacy of knowledge is checked in the database, in search and with marker texts (TC-538) |
| Order of the build | (1) limits and agents for chosen members, (2) own knowledge and sharing, (3) Telegram with two places; each its own PR. The account that becomes a team comes with online payment |
| Database | One migration for (1) and one for (2), applied to staging only with the owner's yes, before the merge of the build PR |
| Not in this CR | Online payment, "Create a team" for customers and buying add-ons (RULE-138, RULE-140) |

## 5. Affected IDs
BR-044 · FR-123, 128, 139, 145, 149, 153, FR-125, 140, 152, FR-173..FR-175 · RULE-105, 108, 111, 114, 124, 126, 131, 135, 138, 139, 145, RULE-157, RULE-158 · EC-307..EC-314 ·
US-109, 112, 120, 137, US-154, US-155 ·
TC-502, TC-503, TC-535..TC-540 · API-153, 161, 162, 163, 230, 231, 232 · ADR-023, ADR-029, ADR-030, ADR-040 · R-47

## 6. Decision (owner)
- 16:40 UTC: the platform owner makes the plan; the team owner chooses the agents, gives them to all or to some members, and divides the limits.
- 17:13 UTC: this is about the limits of the features, not about AI tokens; all members together never exceed the plan.
- 17:14 UTC, on a card: go, and equal parts at first.
- 17:24 UTC: members cannot buy plans; the team owner is included in the team plan and uses it until it ends; without a team a person uses the own plan.
- 17:30 UTC: a plan is only payment and limits; a person has one set of chats, alone or with an own team.
- 17:38 UTC: everybody has own knowledge for each agent; sharing with the team is done by hand; knowledge of a removed agent is kept and the person can
  delete it.
- Asked on a card at 17:31 UTC: separate chats for a person who had an own account and joins somebody else's team. This CR keeps the approved rule
  (RULE-105, separate) unless he decides otherwise.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 22 and `gates/04-design.approved` to 21.
