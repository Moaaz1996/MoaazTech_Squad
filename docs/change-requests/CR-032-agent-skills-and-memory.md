# Change Request CR-032 — Agent skills, agent memory, and a check in Arabic and English

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), 2026-12-29 22:51 UTC ("work for all"); roadmap Wave B, ENH-016, ENH-017, ENH-018; written up by the business-analyst and solution-architect |
| Raised in phase | 05 |
| Date | 2026-12-30 |
| Affects approved phase(s) | 03, 04 |
| Priority | High |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. **Skills:** each agent gets up to 6 prepared tasks, for example "Review a contract". I prepare three for each of your 8 agents. You change them in the portal,
>    and customers get a change only after you publish it. The customer opens "Skills" in the chat and chooses one.
> 2. **Memory:** an agent remembers lasting facts that a person writes, for example "our financial year starts in July", and uses them in later chats.
> 3. **The person decides:** a page shows everything that is remembered. Each entry can be changed or deleted, and the memory can be switched off.
> 4. **Private:** nobody else sees it, not the team owner and not you. Passwords, card numbers and health facts are not kept.
> 5. **Arabic and English:** a button in the portal asks an agent the same questions in both languages and shows if the answers pass.
> 6. **Cost:** nothing for you, except the check, which uses your own AI connection. The memory uses a little of the customer's own AI key.

## 1. What is wrong or missing
An agent has instructions, training and knowledge, but no prepared tasks, and it forgets what a person said in an earlier chat. Nothing shows that an agent answers
well in both languages before it is published.

## 2. Why it matters (evidence)
Owner, 2026-12-29 22:51 UTC: "special skills for each agent, a private memory of what an agent learns from a customer's chats, and a test that every agent answers well in Arabic
and English". Roadmap §9.2 (2026-12-14): the learned memory is a separate store, private, visible, changeable and deletable.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | Rules, edge cases | None | RULE-164, RULE-165, RULE-166; EC-328..EC-337; notes on RULE-016, RULE-093, RULE-114 |
| PRD, user stories, test cases | New epic E-17 | None | FR-181..FR-183; US-161..US-163; TC-553..TC-558 |
| Impact analysis | §2 | None | R-51 |
| ADR-046 | New | None | Skills in the version; memory as an own table; the check |
| Data model, API documentation, OpenAPI | Agents, chat | None | Change with the build (API-250..API-256) |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | 6 skills for an agent; one skill in a message; no skills on Telegram at first; memory on at first, without asking for each entry; 200 entries for each agent, 300 characters each; a missing check only warns |
| Customers | Existing agents get skills with the update. The memory starts empty; old chats are not read |
| Security, privacy | SEC-098, SEC-099. The privacy text must name the memory before the first real customer (with the lawyer's texts, OQ-31) |
| Database | One additive migration, applied to staging only with the owner's yes, before the merge of the build PR |
| Not in this CR | Skills made by customers, a shared memory of a team, search by meaning |

## 5. Affected IDs
BR-007, BR-014, BR-016, BR-046, BR-048 · FR-181..FR-183 · RULE-016, RULE-069, RULE-085, RULE-093, RULE-114, RULE-143, RULE-164..RULE-166 · EC-328..EC-337 · US-161..US-163 ·
TC-553..TC-558 · API-041, API-188, API-190, API-239, API-240, API-250..API-256 · ADR-029, ADR-044, ADR-046 · R-51 · SEC-098, SEC-099

## 6. Decision (owner)
- 2026-12-14: own knowledge, learned memory and expertise are three separate layers; the memory is private and the person can view, edit and delete it.
- 2026-12-29 22:51 UTC: build it.
- Merging this CR PR = approval, including the proposed values of §4. Gate files `revision:` bumped:
  `gates/03-analysis.approved` to 28 and `gates/04-design.approved` to 27.
