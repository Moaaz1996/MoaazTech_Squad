# ADR-019 — Knowledge files and chat attachments in one `document` table, with file-level agent access

| Field | Value |
|---|---|
| Status | **Accepted** (CR-009 merged 2026-12-04; built in PR #41, #43, #44; CR-010 records the build deviations DEV-105..DEV-116) |
| Date | 2026-12-04 |
| Deciders | The owner, solution-architect |
| Related | CR-009; BR-041; RULE-011, RULE-016, RULE-017, RULE-020, RULE-064, RULE-074..RULE-078; FR-095..FR-099; ADR-003, ADR-006, ADR-012; DEV-103, DEV-104 (PR #41) |

## Context
The owner decided on 2026-12-04 (CR-009) that an uploaded file is either a **knowledge file** (Knowledge page; its text becomes
knowledge items for the agents the file allows) or a **chat attachment** (context for one conversation only, never knowledge,
deleted with the conversation). Today one `document` table holds both, told apart only by `purpose` (`context` | `knowledge`),
with no owner conversation, a single duplicate index `(account_id, sha256)` across both kinds, no link from a knowledge item to
its file (only `kb_item.source_ref` = file name) and agent access set per item. Retrieval reads attachments through
`message_document`, and trashing a thread does not trash its attachments. Knowledge-file names must be unique with Replace or
Cancel (RULE-077), and an agent must be able to ask in the chat when the owner repeats or contradicts its knowledge (RULE-078).

## Options considered
| Criterion | A. One `document` table: `purpose` + `thread_id` + file-level access + `kb_item.source_document_id` | B. Two tables `knowledge_file` and `chat_attachment` | C. Keep the schema; enforce in the screens only |
|---|---|---|---|
| Fits RULE-074..RULE-077 | Yes, checks and triggers in the database | Yes | No: the API and Telegram could still mix them |
| Change size | Additive columns, one join table, index swap, backfill | New tables, copy all rows, change every documents query, extraction and retrieval | None |
| Reuses upload, extraction, chunks, retrieval and Trash code | Yes | Partly (two code paths or a view) | Yes |
| Risk for staging data | Low (additive; backfill rules D-1..D-3) | Higher (data copy) | Data stays mixed |
| Portability / v2 tenancy (ADR-016) | Same `account_id` pattern | Same | Same |

## Decision
**Option A.**
- `document.purpose` stays the kind: `knowledge` = knowledge file, `context` = chat attachment. `document.thread_id` is required
  for, and only for, `context` (check constraint), with `on delete cascade`; the thread's Trash, restore and purge carry its
  attachments in the same transaction (RULE-075).
- Agent access belongs to the **file**: `document.access_scope` + `document_agent`. Items keep `kb_item.scope` and
  `kb_item_agent` (retrieval is unchanged, ADR-003), and a trigger copies the file's access to every item with
  `source_document_id`; an item's own access cannot be changed separately (CR-009 D-5).
- `kb_item.source_document_id` (`on delete set null`) links items to their file, so deleting or purging a file leaves its
  knowledge (RULE-064) and a Replace re-links the items to the new file (RULE-077).
- Duplicate reuse is per kind: unique `(account_id, sha256)` for knowledge files and `(account_id, thread_id, sha256)` for
  attachments (RULE-011, EC-067).
- Name uniqueness stays an **application check under a per-account advisory lock** (as PR #41 built it), not a database index,
  because case-insensitive comparison in SQL depends on the collation. A Replace is a `document.replace` job that runs when the
  new file is `ready` or `no_text`.
- In-chat questions are **proposals** with `origin = chat` (plus `source_message_id`, `answer_message_id`, `choice`), so
  expiry (RULE-024), first-decision-wins (RULE-025), the Suggestions tab and Telegram buttons (`ops.channel_action` kind
  `kb_question`, ADR-012) reuse what exists.

## Consequences
- One migration (designed in `data-model.md` §2.6), applied to staging by hand with the owner's approval (CR-009 D-10).
- API: API-110, API-111, API-112 added; API-046, 049, 050, 054, 056, 057, 058, 107 and API-038, 039, 041 change behaviour (CR-009 §3.3).
- The current "Upload only" button and the "Add to knowledge" action on documents disappear from the screens.
- PR #41 (DEV-104) must be adjusted before merge: Replace moves only the old file (not its items), and the chat composer
  accepts any name (CR-009 §3.5).
- Risk: the backfill links items to files by name; items whose file name is ambiguous stay unlinked and are listed for the owner.

## Amendment (CR-010, 2026-12-05): as built

Status stays **Accepted**. The decision was built in PR #41 (names), #43 (files, access, attachments, Knowledge page) and #44
(in-chat question), with these build choices accepted by the owner (details in `docs/05-development/progress.md` §4):

- **DEV-105** Restore with Replace: the restored file takes the live file's agents and its items are relinked (owner: OQ-22
  "keep as built", 2026-12-04).
- **DEV-106** "Not added to knowledge yet" is derived (a ready knowledge file with no live item), not stored.
- **DEV-107** A file whose only agent was deleted keeps `agents` with no agent ("choose agents") and adds nothing until the owner
  chooses (D-9).
- **DEV-108** Backfill details: attachments follow their conversation; the migration stops if an account with knowledge files has
  no Business Analyst; one-off job `document.copy_object`.
- **DEV-109** `kb.from_document` payload no longer carries a scope: the file decides.
- **DEV-110** Knowledge page addresses `/knowledge`, `/knowledge/items`, `/knowledge/suggestions`; `/documents` and `/kb` redirect.
- **DEV-111, DEV-112** The owner's statements are found after the reply by the light model in job `kb.chat_check`, once per turn;
  each line goes to the first reply whose agent may use the item.
- **DEV-113** Telegram card job `telegram.kb_question`, callback data `kq:<card>:<line><o|n|b>` (≤ 64 bytes).
- **DEV-114** EC-079: one retry after 30 s before the statements become pending suggestions without a card.
- **DEV-115** One card per reply, up to 5 lines (D-8); API-041 text corrected.
- **DEV-116** The Suggestions tab quotes the existing item for a chat question (fixed in the phase 08 fix PR after #44).

## Amendment (CR-014, 2026-12-11): identical file under a taken name

Status stays **Accepted**. Owner decision of 2026-12-11 on DEF-032 (GitHub issue #66): a knowledge file added under a name a live
knowledge file holds must **always** ask Replace or Cancel, also when its bytes are identical. As built, the identical-content
reuse (EC-023) ran before the name check, so the question never appeared for the same unchanged file.

- In `knowledgeSlot` (API-046) the **name check runs first**; the identical-content reuse applies only when the name is free or
  after the owner chose Replace.
- A Replace whose content is already stored (the unique index `(account_id, sha256) where purpose = 'knowledge'` covers the Trash
  too) **reuses the stored row**: no upload, no extraction, no `document.replace` job, no AI call. Identical to the file being
  replaced: only its name takes the new spelling (EC-087). Identical to another live file: nothing changes (EC-088). Identical to a
  file in the Trash: it is restored under the new name and replaces the live one at once, as built for a same-name copy (EC-089).
- Rejected alternative: a real second upload of the identical bytes. It needs a migration (the index would have to leave out
  trashed or replaced rows), a second extraction and an identical copy in the Trash, for the same visible result.
- No schema or contract shape change; API-046 descriptions updated (contract 0.4.1). API-107 is unchanged.

