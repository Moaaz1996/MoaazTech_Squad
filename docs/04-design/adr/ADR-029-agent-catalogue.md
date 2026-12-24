# ADR-029 — Agent catalogue in the global plane, published to each region; per-account agent rows keep their ids

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-4; RULE-114, RULE-067, RULE-068, RULE-048, RULE-124, RULE-128, RULE-129; FR-127, FR-128, FR-142, FR-002, FR-003; EC-202, EC-203, EC-217; ADR-016, ADR-022, ADR-024, ADR-027, ADR-036 |

## Context

Q-4 / Q-15: only the platform owner and sub-admins with `catalogue.manage` create, edit, version, enable, disable and delete agents, in
the admin portal; customers cannot create, copy, edit instructions of, or delete agents; every enabled catalogue agent is available to
every account; per account the user or an admin keeps the settings that do not change the agent (model, colour, on/off); an
organization admin chooses "all members" (default) or "chosen members" per agent; a customer's correction becomes a knowledge item of
that account; up to 100 enabled agents per account; account 1's custom agents become catalogue agents limited to account 1.

Today `agent` rows are per account (8 built-ins seeded per account, custom agents per account), with `agent_instruction_version` and
`agent_alias` per account, and many tables reference `agent.id` (messages, KB item scope, document access, tracking tasks, usage).

## Options considered

| Criterion (weight) | A. **Global catalogue (source of truth) + published copies in each region + per-account `agent` rows that keep their ids** | B. Copy the agent into each account (today) | C. Accounts reference the global catalogue directly at run time |
|---|---|---|---|
| Fit to RULE-114 (×3) | 5 | 2: copies drift, customers own copies | 5 |
| Data model churn (×2) | 4: existing FKs to `agent.id` stay | 5 | 2: every FK changes |
| Residency (ADR-024) (×2) | 5: catalogue is platform content; regions read local copies | 5 | 2: a cross-region call per reply |
| **Weighted score** | **4.7** | 3.7 | 3.3 |

## Decision

We will use **Option A**.

1. **Global (`platform` schema, the source of truth):** `catalogue_agent` (`id`, `slug` unique, `name_en`, `name_ar`, `role_en`,
   `role_ar`, `is_coordinator`, `disclaimer`, `default_model_hint`, `enabled`, `visibility` `all` | `restricted`, `current_version`,
   `deleted_at`), `catalogue_agent_version` (append-only instructions ≤ 8,000 characters, RULE-047; `published_at`),
   `catalogue_alias` (`alias_norm` unique across the catalogue, same normalisation as RULE-006), `catalogue_agent_account`
   (`restricted` visibility allow-list of account ids). Expertise knowledge of ENH-018 (Wave B) attaches here later.
2. **Publishing:** every change writes the audit log (ADR-027) and queues `catalogue.publish`, which sends the agent and its current
   version (platform content, not customer content) to every region (API-197 `catalogue.published`). Each region stores a read-only
   copy (`catalogue_agent`, `catalogue_agent_version`, `catalogue_alias`, readable by `msq_app`, writable only by the command handler).
   Then, in the region, a system step makes sure every visible account has an `agent` row for it (created **disabled** when the account
   is at its enabled-agent limit, EC-217).
3. **Per-account `agent` rows stay** (same table, same ids): they gain `catalogue_agent_id not null` and lose the instruction and name
   ownership. Names, aliases, role and instructions are read from the catalogue copy; the account keeps `enabled`, `model_connection_id`,
   `model_id`, `colour`, and new `availability` (`all` | `chosen`) with `agent_member` (account, agent, user) for chosen members
   (admins only, RULE-114). `agent_instruction_version` and `agent_alias` per account are migrated into the catalogue (ADR-036) and then
   dropped. Mention matching uses the catalogue aliases of the agents enabled **and available to the caller** in the active account.
4. **Customer refusals (EC-202):** API-027 (create agent), API-029 (edit instructions), API-030 (delete agent), API-031 (restore an
   instruction version) and alias edits answer `403 FORBIDDEN` with rule RULE-114 for every customer session; API-028 keeps only the
   per-account fields (enabled, model, colour); API-114 (colour) unchanged. The UI hides those actions.
5. **Disabling or a new version (EC-203):** a catalogue agent disabled → its account rows are not mentionable and its tracking tasks
   pause (RULE-068 per account); a new version applies from the next reply; history keeps the version used (`message.agent_version`).
6. **Limit (RULE-124):** the RULE-067 deferred trigger counts `enabled` per account against `account_limit.enabled_agent_limit` (100 in
   the pilot) instead of 20.
7. **Corrections (RULE-048):** "Needs correction" proposals of kind `instruction_change` are no longer offered to customers; corrections
   become proposals of kind `kb_item` in the customer's account (scope private to the member in an organization, ADR-030).
8. **Usage per member and agent (RULE-129):** `ai_usage` gains `user_id`; the regional staff view `staff_view.agent_usage` gives member,
   agent, message count and last used per period (counts only).

## Consequences

- Positive: one source of truth; customers cannot change agents; no FK rewrite of history; replies never call across regions.
- Negative / trade-offs: a publish job and copies per region; eager `agent` rows per account (about 10 × 10,000 rows at step 1).
- Follow-ups: C5 builds it (migration part on the strongest model); ENH-018 expertise knowledge attaches to the catalogue later.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**).

- **One region:** the catalogue is read directly by the EU database's `msq_app` through read-only views; `catalogue.publish` no longer
  sends copies to regions, it only makes sure every visible account has its `agent` row (step 2 without API-197).
- **Drafts and owner approval (D-W2, owner decision 4, resolves SEC-065):** `catalogue_agent_version` gains `state` (`draft` |
  `pending_approval` | `published` | `rejected`), `author_user_id`, `submitted_at`, `decided_by`, `decided_at`, `decision_reason`.
  - A sub-admin with `catalogue.manage` creates agents (API-188, created **disabled and not visible** until a first version is published)
    and versions (API-190); a sub-admin's version is saved as `draft` and submitted as `pending_approval`; customer-visible agent fields a
    sub-admin edits (names, role text, aliases, disclaimer) are stored **in the draft version**, not on the live agent.
  - Only the platform owner publishes (API-212, fresh re-authentication, `PLATFORM_OWNER_STAFF_ID` check) or rejects with a reason
    (API-213); enabling, disabling, deleting (API-191) and the account allow-list (API-192) are platform-owner only.
  - E-mails: to the platform owner when a draft is submitted (agent name, author, a link to the admin host, no instructions in the
    e-mail); to the author when it is published or rejected. Every step is in the staff audit log.
  - The platform owner's own versions can be published directly with API-212.
- **Web search mode:** the per-account agent row gains `web_search_mode` ([ADR-041](ADR-041-web-search-modes-and-limits.md)); it is an
  account setting like `enabled` and `model_id`, not catalogue content.
- **Limit:** the RULE-067 trigger reads the plan's `enabled_agent_limit` through `app.account_entitlements()` (ADR-040).

## Amendment (CR-022, 2026-12-24, proposed)

Staff can test an agent or a draft before it is published ([ADR-043](ADR-043-full-admin-portal.md) §4). The catalogue is built together with the portal's Agents page.

## Amendment (CR-023, 2026-12-24, proposed)

An agent is no longer available to every account: the account's plan has a list and a number, and the customer chooses ([ADR-044](ADR-044-agents-per-plan-and-expertise.md) §1, §2). Step 2 still makes the `agent` rows, switched off; the first agents of the plan are switched on only when the account starts. Expertise knowledge is now designed: it belongs to a version, in own tables that customers cannot read ([ADR-044](ADR-044-agents-per-plan-and-expertise.md) §3, §4). An older published version can be published again.
