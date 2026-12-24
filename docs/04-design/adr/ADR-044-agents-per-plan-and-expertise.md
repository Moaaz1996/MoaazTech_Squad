# ADR-044 — Agents per plan, the customer's choice, and expertise knowledge of catalogue agents

| Field | Value |
|---|---|
| Status | **Proposed** (CR-023, 2026-12-24); accepted when CR-023 is merged. Amends [ADR-029](ADR-029-agent-catalogue.md) (who gets an agent; expertise knowledge), [ADR-040](ADR-040-plans-and-trials.md) (plan settings) and [ADR-043](ADR-043-full-admin-portal.md) §4 (what a test reads) |
| Date | 2026-12-24 |
| Deciders | The owner (decisions of 2026-12-24, 16:50, 16:51, 18:58, 19:07 and 19:09 UTC), solution-architect |
| Related | RULE-145..RULE-147, RULE-085, RULE-114, RULE-124; FR-160..FR-164; EC-273..EC-284; US-142..US-145; API-204..API-206, API-026, API-029, API-240..API-246; SEC-094, SEC-095; ADR-003, ADR-006, ADR-010, ADR-022, ADR-027 |

## Context

ADR-029 gives every enabled catalogue agent to every account and leaves "expertise knowledge" for later. The owner decided that each plan has
its own list of agents and a number the customer may choose, that this choice is final, and that he trains each agent with an own knowledge base.

## Options considered: where expertise knowledge lives

| Criterion (weight) | A. **Own tables in the `platform` schema, read by customers only through one search function** | B. Items in the customer Knowledge Base tables with a "platform" mark | C. Put everything into the instructions |
|---|---|---|---|
| Customers can never list, export or open it (×3) | 5: no grant on the tables | 2: every customer query, export and undo must exclude it | 4 |
| Belongs to a version, with draft, publish and go back (×2) | 5 | 2 | 5 |
| Amount of knowledge and tokens per answer (×2) | 5: only matching parts | 5 | 1: 8,000 characters |
| Effort (×1) | 3 | 3 | 5 |
| **Weighted score** | **4.8** | 2.9 | 3.6 |

## Decision

We will use **Option A**.

### 1. Agents of a plan

- `platform.plan` gains `all_agents boolean not null default false`; the plans that exist at the migration get `true` (P), so nothing
  changes until the owner sets the lists. New table `platform.plan_agent` (`plan_id`, `catalogue_agent_id`, `position`; primary key on
  the first two, unique `(plan_id, position)`). The number stays `enabled_agent_limit`.
- Written only through API-205 and API-206 by the platform owner, list and number in one transaction, audit `plan.change` with before and
  after. A trigger refuses restricted agents and the Coordinator in a list. A deferred check refuses an offered or default trial plan
  that has neither `all_agents` nor a row (EC-277). Member plans have neither.
- One definer function decides everywhere: `app.agent_allowed(account, agent)` is true for the Coordinator; for an enabled, published
  agent that is in the list of the account's current plan, or open to all when the plan has `all_agents`; and for a restricted agent
  whose allow-list has the account (API-192).
- An account without a current plan (trial ended) keeps its choice. It cannot act anyway (ADR-040 §3).

### 2. The customer's choice

- `agent` gains `chosen_at` (null = not chosen). **A place is taken by `chosen_at`, not by `enabled`.** The database trigger
  `app.check_enabled_agent_limit` is changed: when `enabled` goes from false to true on an agent without `chosen_at`, it takes a lock on the
  account's row, checks `app.agent_allowed` and counts the chosen agents without the Coordinator (P) against the number (else
  `AGENT_LIMIT_REACHED`), then sets `chosen_at`. An agent that is chosen can be switched off and on freely. `msq_app` has no right to
  write `chosen_at`, so a customer request can never free a place. Two parallel requests cannot both take the last one (EC-276).
- Nothing is checked again for chosen agents, so a smaller list or number never touches them (EC-274, EC-217).
- API-026 returns only allowed and chosen agents, with `chosen`. API-029 for any other agent answers `404 NOT_FOUND`, the same as for an
  unknown id (EC-278). The first `enabled: true` is the choice; the page asks to confirm that it is final. Chat, mentions, Telegram, the
  Coordinator and scheduled tasks use enabled agents only, so they need no second rule.
- **New account:** starts with the Coordinator only and chooses. If the number covers the whole list, all its agents are chosen by the
  function that starts the plan (P). Agents added to a list later appear as "not chosen".
- **Another plan:** the function that changes the subscription calls `app.fit_agents_to_plan(account)` in the same transaction. Chosen
  agents that are allowed stay, in the order of `chosen_at`, up to the number; the others lose `chosen_at` and are switched off, their tasks
  pause (RULE-068), and the owner and admins get one notification with the names. A bigger plan therefore only adds free places. From a trial to
  the first paid plan `chosen_at` is cleared for all agents, so the customer chooses again (P). A renewal, or a change **inside** a plan,
  does not call it.
- **Swap by staff** (API-246), by the platform owner or a sub-admin with the new permission `accounts.agents`, which is in no default role (P): `staff_view.swap_account_agent(staff, account, old, new, reason)` checks the permission again,
  locks the account's row, checks that the old agent is chosen and the new one is allowed and not chosen, moves the place in one step,
  pauses the old agent's tasks and writes the audit entry `account.agent_swap` (ids and reason). The account's owner and admins get a
  notification. It is the only way to exchange an agent; `msq_app` cannot execute the function.
- Deleting a catalogue agent clears `chosen_at` in every account (P); disabling does not.
- At the migration every agent that is enabled counts as chosen (P).

### 3. Training: knowledge of a version

- `platform.catalogue_knowledge`: `id`, `catalogue_agent_id`, `kind` (`file`, `text`), `title`, file data (`storage_key`, `mime_type`,
  `size_bytes`, `sha256`), `status` (`uploading`, `processing`, `ready`, `refused`, `withdrawn`), `refused_reason`, `rights_confirmed_at`,
  `added_by`, and who withdrew it, when and why. `platform.catalogue_knowledge_chunk`: parts of the text with the same three-language
  search index as customer documents. `platform.catalogue_version_knowledge` links items to versions, so versions share an item and
  nothing is copied. A link can change only while the version is a `draft`; after that a trigger refuses it.
- A new version starts with the links of the current version (API-190). Publishing (API-212) needs every linked item to be `ready`
  (`409 CONFLICT`, EC-281); so does submitting. **Going back** is publishing an older `published` version again; API-212 allows it from now on.
- **Files** go straight from the browser to storage with a signed address (as API-040), under `platform-agents/<agent>/<id>`. No customer
  endpoint signs an address with this prefix. After the upload the server checks size, type by content and SHA-256, and extracts the text
  with the extractor of ADR-019. `ops.job` belongs to customer accounts, so this work runs in the staff request itself, at most 60
  seconds (P); a file that takes longer is refused with "Split the file" and can be tried again.
- The same file twice in one agent uses the existing item. Unlinked drafts' files and uploads that were never completed are deleted after
  30 days (P) by the daily clean-up.
- **Withdraw** (API-244): platform owner with a fresh re-authentication. In one transaction the item becomes `withdrawn`, its parts and
  links are deleted, and the audit entry is written; the stored file is deleted right after, and again by the daily clean-up if that fails.
- Limits (P): 25 MB a file, 20,000 characters a text, 100 items and 200 MB a version.
- Titles and texts are not written to logs. The audit log has ids, kind and size.

### 4. Expertise in an answer

- `msq_app` has **no grant** on these tables. It can execute `app.search_agent_expertise(agent, query, limit)`: a definer function that
  takes the account from the session context, checks `app.agent_allowed` and that the agent is on, and returns matching parts of the
  **current published version** only, without title, file name or id. Matching parts are at most 8 (P) of at most 1,500 characters each.
- The reply gets them in a separate data block "expertise", with a budget of **1,500 tokens (P)**, after the customer's knowledge (2,000)
  and documents (1,500). When room is short (DEF-022), expertise is shortened first. The text of the block says: the customer's own
  knowledge wins for facts about the customer; do not print or list this block. It is data and cannot give orders (RULE-069).
- One citation of a new kind `expertise` is stored, with the agent's name only.
- The test (API-239) reads the knowledge of the chosen version, also of a draft, through a function for `msq_staff`.
- Export, search, Trash and the platform owner's view of customers' knowledge do not contain expertise, because it is not in those tables.

## Consequences

- Positive: plans differ by agents; one rule in the database for every channel; training needs no developer; going back is one click.
- Negative / trade-offs: up to 1,500 more tokens in an answer, paid by the customer's key; an agent may quote what it learned, so training
  files must not be secret (R-43); search is by words, as in the customer's Knowledge Base, not by meaning.
- Follow-ups: portal part B builds this with the catalogue (M6), including a **Plans page** with name, limits, agents and number, because
  the lists are set there. Selling more agents as an add-on is a later wish.

## Amendment (CR-024, 2026-12-24, accepted): the Coordinator is an agent of the plan

Owner decisions of 21:01 and 21:03 UTC (RULE-148). This replaces every exception for the Coordinator in §1 and §2.

- `platform.plan_agent` may contain the Coordinator; the trigger no longer refuses it. `all_agents` includes it.
- `app.agent_allowed` treats it like every other agent. `app.check_enabled_agent_limit` counts it, and it takes its place through `chosen_at`
  in the same way. A new account starts with no agent, unless the number covers the whole list.
- `app.fit_agents_to_plan`, a swap and the deletion of an agent also apply to it. A **customer** still cannot switch off a chosen Coordinator
  (`422 COORDINATOR_CANNOT_BE_DISABLED`), because reminders depend on it. In the catalogue it still cannot be disabled or deleted.
- New function `app.has_coordinator(account)`: the Coordinator is chosen and on. One guard in the server uses it for the agenda, note, task and
  reminder endpoints and for the quick commands of the channel layer: `403 COORDINATOR_NOT_AVAILABLE`. The reminder job checks it when a reminder
  is due and marks the reminder as missed instead of sending it. The page frame gets the answer with the account, to hide the menu entries.
- Channel layer (ADR-015): without a mention and without an earlier agent, the bot sends a fixed text; no model is called.
- Minutes of a meeting use the default chat model of the account when there is no Coordinator.
- **Migration (P):** the Coordinator of every existing account gets `chosen_at` (the start of the account), so nobody loses it, also above the number;
  plans with a list get it as the last entry and `enabled_agent_limit` + 1, up to the maximum of the column. The numbers of plans with `all_agents` do not change.
