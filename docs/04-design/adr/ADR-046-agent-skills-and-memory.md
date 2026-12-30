# ADR-046 — Skills in the version of an agent; memory as an own private table; a check in two languages

| Field | Value |
|---|---|
| Status | **Proposed** (CR-032, 2026-12-30); accepted when CR-032 is merged. Amends [ADR-029](ADR-029-agent-catalogue.md) (content of a version) and [ADR-044](ADR-044-agents-per-plan-and-expertise.md) §4 (order of the data in a request) |
| Date | 2026-12-30 |
| Deciders | The owner (decisions of 2026-12-14 and 2026-12-29, 22:51 UTC), solution-architect |
| Related | RULE-164, RULE-165, RULE-166, RULE-016, RULE-047, RULE-069, RULE-085, RULE-114, RULE-143; FR-181..FR-183; EC-328..EC-337; US-161..US-163; API-041, API-188, API-190, API-239, API-240, API-250..API-256; R-51; SEC-098, SEC-099; ADR-010, ADR-023, ADR-030 |

## Context

An agent has instructions, the training of the platform (ADR-044) and the knowledge of the customer. Two layers of the owner's list are missing: skills for
single tasks, and what the agent learns from one person's chats. The Knowledge Base cannot take the second one: nothing enters it without the
person's choice (RULE-016), and its items can be shared.

## Options

| Question | Option | For | Against |
|---|---|---|---|
| Skills | **A. A list inside the version (`skills jsonb`)** | Draft, approval, test, publishing and going back work already; a version is one fixed thing | Changing one skill makes a new version |
| | B. An own table with own states | Each skill has its own life | A second approval process; text and skills can fit badly together |
| Memory | **A. An own table, one row for each fact, filled by a job after the answer** | Visible and deletable row by row; private by row rules; the answer never waits | One small call of the light model for each message with facts |
| | B. A running text for each person | Simple | Cannot be shown, corrected or proven entry by entry |
| | C. Items in the Knowledge Base with a mark | Search and page exist | Breaks RULE-016; a mistake would share private facts |
| Use of a memory | **A. Newest preferences, plus the best matches of the full-text search** | No new service, no extra call | Finds words, not meaning |
| | B. Search by meaning (embeddings) | Finds more | Not every customer has a provider with embeddings (BYO key) |

## Decision

Option A for each question.

### 1. Skills
1. `platform.catalogue_agent_version.skills jsonb not null default '[]'`, checked by a function: at most 6; each has `key` (`a-z0-9-`, unique in the list), `nameEn`,
   `nameAr` (60), `descriptionEn`, `descriptionAr` (200), `hintEn`, `hintAr` (300) and `method` (4,000 characters). The trigger that fixes a published
   text covers the column too. API-188, API-190 and API-240 carry the list.
2. **API-250** `GET /skills` answers for the open account through `app.agent_skills()`: agents this person may use and that are on; key, names,
   descriptions and hints, **never the method**.
3. API-041 takes `skill: {agentId, key}`. It is stored with the message (`message.skill jsonb`: agent, key and the two names, so the chat can
   still show it when the skill is gone). The agent is added to the addressees when it is missing.
4. The engine reads the method with `app.agent_skill_method(agent, key)` only for the reply of this agent and only in the first round. It stands between the
   instructions and the safety rules, and is part of the text that the answer check protects (RULE-085). No method: the answer goes on, notice `SKILL_GONE`.

### 2. Memory
1. `public.agent_memory`: `account_id`, `owner_user_id`, `agent_id`, `kind` (`fact`, `preference`), `content` (1 to 300), `content_hash`, `source_message_id` (set to null when the message goes),
   `edited`, `seen_at`, `created_at`, a text search column. Unique for person, agent and hash. The row rules are those of a private chat: **only this person in this
   account**, for reading and writing, without an exception for the team owner. No function of `staff_view` reads it. The switch is
   `membership.agent_memory` (default on).
2. **Learning:** when a turn is finished, the job `memory.learn` (one for each turn, two attempts) sends the person's own message, without mentions, to the light
   model and gets a short list of facts and preferences. Code then keeps an entry only when most of its words come from the message (RULE-069, as in
   RULE-078), it is no question, it is short enough, and it has no code, key, card number or IBAN. It is written for the agents that answered.
   Messages with fewer than four words, or with only questions, make no call.
3. **Using:** up to 5 newest preferences and up to 8 matching facts, at most 500 tokens, as a data block marked "what you remember about this person", with dates,
   after the knowledge blocks and wrapped as untrusted. The agent uses them without a citation number; the Knowledge Base wins, the newer entry wins.
4. **Page and API:** API-251 list, API-252 change, API-253 delete one, API-254 delete all of one agent, API-255 switch. A changed entry is `edited` and is
   never dropped by the limit of 200.
5. **Data rights:** in the export (file `agent-memory.json` and a readable copy), in the category Knowledge of "Delete everything", and in the clean-up of members who left.

### 3. Check in Arabic and English
**API-256** `POST /admin/catalogue/agents/{agentId}/versions/{version}/language-check`: two fixed questions in each language through the test of ADR-043 §4 (four tests of the day,
reserved together). Code checks the script of the letters (at least 60% in the right one, without names, code and links), that the answer is complete and not declined, and the
disclaimer. `platform.catalogue_language_check` keeps version, revision, staff member, date and the result for each language, never a text. A new revision needs a new check.

## Consequences
- Good: no new service or library; every approval and row rule that exists is used again; the customer sees everything that is remembered.
- Bad: up to 500 more tokens in an answer and one small call for a message, on the customer's own key; a fact that is said in other words may not be found.
- Security (phase 07 review with the build): **SEC-098** a memory of one person reaches another person or agent; **SEC-099** the method of a skill leaks, or text from a file
  becomes a memory and steers later answers.
- To measure on staging: tokens of `memory.learn` for each message.
