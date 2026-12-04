# Change Request CR-009 — Knowledge files, chat attachments and in-chat decisions

| Field | Value |
|---|---|
| Raised by | Phase 08 (QA & UAT on staging): the owner's clarification of 2026-12-04 on how knowledge, files and chats work, enhancements ENH-005 and ENH-007, deviations DEV-103 and DEV-104; written up by business-analyst |
| Raised in phase | 08 |
| Date | 2026-12-04 |
| Affects approved phase(s) | 03, 04 |
| Priority | High (the knowledge model is used in every answer; PR #41 (ENH-005) and the next knowledge fixes need the approved documents to say what the owner decided before the QA agent tests against them) |
| Status | Proposed (the owner's decisions are dated 2026-12-04; they take effect when this PR is merged. D-1..D-10 answered and OQ-16..OQ-20 accepted on 2026-12-04, §8) |

> **Plain language summary for the owner**
>
> You explained how knowledge, files and chats should work. It is the same idea as "project files" and "chat attachments" in
> Claude or ChatGPT projects. This change request **writes that model into the approved requirements and design**. It
> changes documents only, no code. Most of it is **not built yet**: the developer builds it after you merge this CR.
>
> What it records:
> 1. **Two kinds of files.** A file you add on the Knowledge page is a **knowledge file**. A file you attach in a chat is
>    **for that chat only**: it never becomes knowledge, is never listed with your knowledge files, and may have any name.
> 2. **A chat's attachments live and die with the chat.** Deleting a chat moves its attachments to the Trash with it.
>    Restoring the chat brings them back. After 30 days they are deleted for good, from the database and from file storage (R2).
> 3. **One Knowledge page** («المعرفة | Knowledge») replaces the two menu items "Documents" and "Knowledge". It has three tabs:
>    **Files · Knowledge items · Suggestions** («الملفات · المعلومات · المقترحات»). It has one upload button, **"Add knowledge file"**.
>    The "Upload only" button is removed.
> 4. **You choose which agents may use each knowledge file**: all agents, or the agents you pick. You can change it later.
>    The change applies at once to every knowledge item taken from that file. This needs a small database change (each
>    knowledge item remembers which file it came from). The change is applied to staging only with your approval.
> 5. **Deleting a knowledge file deletes only the file.** The knowledge taken from it stays. After 30 days in the Trash the file
>    is deleted for good. The app already works this way; only the wording of the rules changes.
> 6. **Knowledge only grows.** New information is added. When it repeats or contradicts what is already known, **you decide**
>    what is kept. The same text from the same file is skipped without asking (already built, DEF-029).
> 7. **Knowledge-file names are unique** (ENH-005, PR #41). Uploading a name you already have asks **Replace or Cancel**.
>    Replace moves only the old **file** to the Trash; its knowledge stays. Unchanged parts of the new version are skipped;
>    changed parts are checked for repeats and contradictions. The same question appears when you restore a file whose name is taken.
> 8. **The agent asks you in the chat** (ENH-007). When you tell an agent something that repeats or contradicts what it knows,
>    it asks right there: "This contradicts what I know: X. Which is correct?" with three buttons **Keep old · Use new ·
>    Keep both**. On Telegram the same buttons appear under the message. If you ignore the question, it waits on the
>    Suggestions tab and expires after 7 days, like every other suggestion; nothing is stored until you choose.
>
> **What you need to decide (section 7, in plain words):** what happens to the files you already uploaded with "Upload only"
> (proposed: they become knowledge files you can add to knowledge with one click); which agents the existing knowledge files are
> for (proposed: taken from their items); whether a replacement keeps the old file's agent choice (proposed: yes); whether one
> item from a file can have its own agent choice (proposed: no, the file decides); what happens with *new* information you
> tell an agent (proposed: it stays a suggestion for the daily report, as today); the button wording; how many questions an
> agent may ask per answer (proposed: one); and the approval to apply the database change on staging.

## 1. What is wrong or missing

The approved phase 03 and 04 documents (gate 03 revision 5, gate 04 revision 6) treat every uploaded file the same way: a
"document" that can be attached to a message **and** turned into knowledge, with one uploads page ("Documents") that offers
"Upload as knowledge" and "Upload only". A knowledge item knows only the **name** of the file it came from
(`kb_item.source_ref`), so the owner cannot control which agents use a file, and replacing or deleting a file cannot be tied
to its knowledge. Chat attachments are never deleted with their chat. Two phase 08 changes that touch these documents are
built or being built without a CR (DEV-103, DEV-104). Under gate rule 7 the approved documents change only through a CR.

| # | Item | Owner decision | Approved text before this CR | Built? |
|---|---|---|---|---|
| 1 | Knowledge files vs chat attachments; attachments follow their chat to the Trash and are purged with it | 2026-12-04 | RULE-011 / FR-014 / FR-015: one kind of document; "Add to Knowledge Base" from a chat upload (US-019); RULE-008: only KB items are mentioned when a thread is deleted | No |
| 2 | One Knowledge page with tabs Files · Knowledge items · Suggestions; one upload action; "Upload only" removed | 2026-12-04 | PRD §7 screen 5 "Knowledge Base" and a separate uploads page (as built: `/documents`, `/kb`) | No |
| 3 | Agent access per knowledge file, changeable later, applied to all its items; link from KB item to source file | 2026-12-04 | RULE-017: scope per KB item; API-056 takes a scope per request; `kb_item.source_ref` = file name | No (data-model change designed here) |
| 4 | Deleting a knowledge file deletes only the file; its items stay; purge after 30 days from DB and R2 | 2026-12-04 ("the code already behaves this way") | RULE-064: "Deleting a single item (… document …) removes it … from agent use immediately" | Yes (wording only) |
| 5 | Knowledge only grows; duplicates and contradictions decided by the owner; same text from the same file skipped | 2026-12-04; DEV-103 approved 2026-12-04 | RULE-020 / US-046 / TC-148: every duplicate section becomes a proposal | Same-file skip: yes (PR #40, DEF-029) |
| 6 | Unique knowledge-file names, Replace or Cancel on upload and restore (ENH-005) | 2026-12-04 | FR-014 / US-019: any name; only an identical file is reused (EC-023); API-046 / API-107 without a name check | PR #41 (revised to §3.5, merged 2026-12-04) |
| 7 | The agent asks in the chat about duplicates and contradictions (ENH-007), Keep old / Use new / Keep both, Telegram buttons, pending fallback | 2026-12-04 | RULE-016 / RULE-020: knowledge told in chat reaches the KB only as daily-report or correction proposals | No |
| 8 | Earlier phase 08 deviations not in a CR: DEV-103 (DEF-029) and DEV-104 (ENH-005) | DEV-103: 2026-12-04; DEV-104: 2026-12-04 | progress.md §4 says "next CR" for both | DEV-103 yes (PR #40); DEV-104 PR #41 |

**DEF-026, DEF-027, DEF-028 (checked, no approved document changes):** DEF-026 (a safe reason code in failed-job logs) and
DEF-027 (R2 server-side saves with a length) are implementation fixes inside ADR-007 / ADR-006 as written. DEF-028 (localized
dates use automatic direction instead of forced left-to-right) is a defect against RULE-056 as written ("each paragraph in its
own direction"; numbers, links and codes LTR) and needs no wording change.

**Not part of this CR:** ENH-003 (cancel a pending data export after 3 minutes) and ENH-004 (readable PDF / CSV copies in the
data export) stay in `docs/backlog/v2-backlog.md` as **Proposed**. ENH-001 (agent confidentiality rule) also stays there.

## 2. Why it matters (evidence)

- **Owner decisions (2026-12-04, phase 08):** items 1–7 above, given in the session that reviewed PR #41 and the DEF-029
  clean-up. The model the owner named: "like project files vs chat attachments in Claude or ChatGPT projects".
- **Staging (2026-12-04):** the owner uploaded 5 `.md` files as knowledge; one (BA_SKILL.md) produced 81 duplicate proposals
  because "Add to knowledge" ran several times (DEF-029, `docs/05-development/progress.md` §3q). The owner then uploaded a second
  `BA_SKILL.md` with new content; both stayed live and agents used both (ENH-005, progress.md §3r on PR #41's branch).
- **Code read for this CR (`main` at fc09de0):** `src/modules/documents/{schemas,service,repo}.ts` (`purpose` =
  `context` | `knowledge`, dedupe by SHA-256 per account, `document_sha256_uk`), `src/modules/kb/service.ts` (`fromDocument`,
  the DEV-103 skip on `source_type = 'upload'` and `source_ref` = file name), `src/modules/retrieval/service.ts` (attachments
  are read through `message_document` of the thread), `src/modules/privacy/trash.ts` and `src/modules/chat/repo.ts` (a trashed
  thread does not trash its attachments), `src/components/documents-manager.tsx` ("Upload as knowledge" and "Upload only"),
  `src/components/chat-composer.tsx` (attachments uploaded with `purpose: 'context'`), `src/modules/channels/service.ts` and
  `src/channels/telegram/transport.ts` (inline buttons and `callback_query` already used for confirmations),
  `supabase/migrations/20261121000000_initial_schema.sql` and `20261125000000_knowledge.sql`.
- **PR #41 (`feat/unique-document-names`, read at b4e96fa without checking it out):** progress.md §3r and DEV-104, the
  backlog row ENH-005, the matrix paragraph and the code diff (`documents/service.ts`, `name-conflict-dialog.tsx`,
  `privacy/trash.ts`). Its first design moved the old file **and its knowledge** to the Trash on Replace and refused a taken name
  in the chat composer; both differ from the owner's decisions recorded here (items 1 and 6). Another agent is revising PR #41.

## 3. Proposed change

### 3.1 The model in one table

| | Knowledge file | Chat attachment |
|---|---|---|
| Where it is added | Knowledge page → Files tab → "Add knowledge file" | Chat composer (paper clip), in one conversation |
| What agents get from it | Knowledge items (sections) taken from it, for the agents the file allows (RULE-076) | The file's text as context, only in that conversation, only for the agents addressed there (FR-015) |
| Becomes knowledge? | Yes, automatically when ready; repeats and contradictions wait for the owner (RULE-020) | **Never** (RULE-074) |
| Listed on the Files tab? | Yes | No |
| Name | Unique among live knowledge files, NFC, case-insensitive; Replace or Cancel (RULE-077) | Any name, also a knowledge file's name (EC-065) |
| Identical file again | Reused (EC-023) | Reused only inside the same conversation; otherwise stored separately (EC-067) |
| Delete | File to Trash; its knowledge items stay (RULE-064) | Only with its conversation (RULE-075) |
| After 30 days in Trash | File and extracted text deleted from the database and R2; items stay, without a file link | Deleted with the conversation from the database and R2 |
| API `purpose` | `knowledge` | `context` (now always with `threadId`) |

### 3.2 Phase 03 (requirements)

| Document | Section | Current | Proposed | Item |
|---|---|---|---|---|
| `BRD.md` | Version table | 0.5 (CR-008) | **0.6** (CR-009) | — |
| `BRD.md` | §5 **BR-041** (new) | — | The owner must be able to keep a library of knowledge files, separate from chat attachments, decide which agents use each file, and keep the knowledge consistent: it only grows, and every repeat or contradiction is decided by the owner | 1–7 |
| `BRD.md` | §4 Scope | "document upload" | "knowledge files and chat attachments" | 1 |
| `BRD.md` | RULE-008 | KB items not deleted with a thread | Also: the thread's chat attachments move to the Trash with it and come back with it (RULE-075) | 1 |
| `BRD.md` | RULE-011 | "A file identical to one already uploaded is not stored twice" | Identical **knowledge file** reused; an identical **chat attachment** reused only in the same conversation; a knowledge file and a chat attachment are never the same stored file | 1 |
| `BRD.md` | RULE-017 | Scope per KB item | Items taken from a knowledge file take the file's agent access (RULE-076) | 3 |
| `BRD.md` | RULE-020 | Every duplicate or conflict is flagged | Adds: a section whose exact text is already a live item **from the same knowledge file** (or the file it replaced) is skipped silently (DEV-103); in chat the agent asks at once (RULE-078); knowledge only grows | 5, 7 |
| `BRD.md` | RULE-064 | "removes it from search and from agent use immediately" | For a **knowledge file**, only the file goes to the Trash; its knowledge items stay in use; after 30 days the file and its text are deleted from the database and file storage, and the items lose their file link | 4 |
| `BRD.md` | **RULE-074** (new) | — | Knowledge files vs chat attachments | 1 |
| `BRD.md` | **RULE-075** (new) | — | Chat attachment lifecycle with the conversation | 1 |
| `BRD.md` | **RULE-076** (new) | — | Agent access per knowledge file | 3 |
| `BRD.md` | **RULE-077** (new) | — | Unique knowledge-file names; Replace or Cancel on upload and restore (ENH-005) | 6 |
| `BRD.md` | **RULE-078** (new) | — | In-chat knowledge question: Keep old / Use new / Keep both; web and Telegram; pending fallback (ENH-007) | 7 |
| `BRD.md` | **EC-065..EC-079** (new) | — | Same name as attachment; chat deleted, restored, purged; identical file in both roles; taken name; failed, empty and restored replacements; concurrent names; deleted file; access change during indexing; agent deletion; ignored, double-answered and unchecked questions; changed section in a new version | 1–7 |
| `BRD.md` | §11 Glossary | "Knowledge Base" | Adds **Knowledge file**, **Chat attachment**, **Suggestion**, **Knowledge question** | 1–7 |
| `PRD.md` | Version table | 0.5 | **0.6** (CR-009) | — |
| `PRD.md` | FR-006 | Thread to Trash | Its chat attachments go with it and come back with it | 1 |
| `PRD.md` | FR-014 | Upload documents to a message or thread | Chat attachments (any name, per conversation); reuse rule per kind | 1 |
| `PRD.md` | FR-015 | "let the owner add a document to the KB" | Attachments are context for that conversation only; knowledge comes from knowledge files (FR-049, FR-095) | 1 |
| `PRD.md` | FR-020 | Scope per item | Items from a knowledge file show the file and follow its access | 3 |
| `PRD.md` | FR-023 | Flag duplicates and conflicts | Also same-file skip (DEV-103) and the in-chat question (FR-099) | 5, 7 |
| `PRD.md` | FR-026 | Proposals in the web app or by channel command | On the **Suggestions** tab; includes chat questions | 2, 7 |
| `PRD.md` | FR-049 | "upload knowledge documents per agent or shared" | Knowledge files with per-file access, added automatically, one job per file, unchanged parts skipped | 3, 5 |
| `PRD.md` | **FR-095** (new) | — | One Knowledge page, three tabs, one upload action; "Upload only" removed | 2 |
| `PRD.md` | **FR-096** (new) | — | Agent access per knowledge file | 3 |
| `PRD.md` | **FR-097** (new) | — | Unique knowledge-file names, Replace or Cancel (ENH-005) | 6 |
| `PRD.md` | **FR-098** (new) | — | Chat attachments for that chat only, with the conversation's lifecycle | 1 |
| `PRD.md` | **FR-099** (new) | — | In-chat knowledge question on the web and on Telegram (ENH-007) | 7 |
| `PRD.md` | §7 screens 5 and 9, §8 entities | "Knowledge Base" screen; "Attachment/Document" | One Knowledge page with tabs; entities Knowledge file, Chat attachment | 2 |
| `impact-analysis.md` | §1, §2 | — | CR-009 note in "End users" and "Data"; risk **R-16** (owner ignores questions; knowledge stays as it was) | 7 |
| `use-cases.md` | UC-007, UC-009, UC-018, UC-021 note, diagram | Upload as context with "Add to KB"; KB management | UC-007 = chat attachment only; UC-009 = Knowledge page tabs; UC-018 alt flow 3b (buttons); diagram adds UC-023, UC-024 | 1–7 |
| `use-cases.md` | **UC-023** (new) | — | Manage knowledge files (add, choose agents, replace, delete, restore) | 2–6 |
| `use-cases.md` | **UC-024** (new) | — | Answer the agent's knowledge question in chat (web or Telegram) | 7 |
| `process-diagrams.md` | **P-10, P-11, P-12** (new) | — | Add or replace a knowledge file; chat attachment lifecycle; in-chat knowledge question (web and Telegram) | 1, 6, 7 |
| `user-stories.md` | US-012, US-019, US-022, US-027, US-046; epic table | — | New scenarios (attachments with the thread; attachments not knowledge; items from a file; Suggestions tab; same-file skip) | 1–5 |
| `user-stories.md` | **US-058..US-062** (new) | — | Knowledge page; agent access per file; replace a file (unique names); chat attachments stay in their chat; answer the agent's question in chat | 1–7 |
| `test-cases.md` | TC-062, TC-063, TC-148 updated; **TC-213..TC-242** added | — | Every new rule, edge case and story covered (positive, negative, boundary) | 1–7 |

### 3.3 Phase 04 (design)

| Document | Section | Change | Item |
|---|---|---|---|
| `adr/ADR-019-knowledge-files-and-attachments.md` | **New ADR** | The model, the source-file link, per-file access applied in one transaction, name lock (PR #41 pattern), relinking on Replace, attachment ownership, in-chat questions as `proposal` rows with origin `chat`, Telegram buttons, alternatives rejected | 1–8 |
| `adr/ADR-003-database-and-kb-search.md` | Amendment | Retrieval unchanged (scope on each item); the source-file link and access copy; DEV-103 skip by source file | 3, 5 |
| `adr/ADR-006-file-storage.md` | Amendment | Attachment objects deleted by the thread purge; no new prefix; identical bytes may be stored twice (attachment and knowledge file) | 1 |
| `adr/ADR-012-telegram.md` | Amendment | Knowledge-question buttons (`ops.channel_action` kind `kb_question`, lifetime = the suggestion's 7 days) | 7 |
| `data-model.md` | Version 0.7; ERD §2.1; new §2.6 "CR-009 knowledge model (planned migration)"; §3, §4, §5 rows; §9 | `document.thread_id`, `document.access_scope`, `document_agent`; `kb_item.source_document_id`; `proposal.source_document_id`, `source_message_id`, `answer_message_id`, `choice`; `purpose` meaning; `origin` / `source_type` value `chat`; unique keys; backfill rules; job kinds `document.replace` | 1, 3, 6, 7 |
| `openapi.yaml` | `info` (version **0.3.0**, CR-009 note); API-038, API-039, API-041, API-046, API-049, API-050, API-054, API-056, API-057, API-058, API-107; **API-110, API-111, API-112** (new); schemas `UploadUrlRequest`, `Document`, `KbItem`, `Proposal`, `Message`, `KbFromDocumentRequest`, `Problem`; new `KnowledgeAccess`, `KnowledgeAccessResult`, `KnowledgeQuestion`, `KnowledgeAnswerRequest` | Upload start with `replaceDocumentId`, `access`, `threadId`; 409 `DOCUMENT_NAME_EXISTS`; restore with `replace`; knowledge-file access endpoints; in-chat answer endpoint; "upload only" removed (`purpose: context` needs `threadId`) | 1, 2, 3, 6, 7 |
| `api-documentation.md` | Version 0.7; operation count 112; §2 `DOCUMENT_NAME_EXISTS`; endpoint sections as above; new sections API-110..API-112 | Same as `openapi.yaml` | 1–7 |
| `api-sequence-diagrams.md` | New: "Knowledge file upload and replace", "Chat attachment lifecycle", "In-chat knowledge question"; note on "Document upload, KB indexing" | Sequence diagrams for the new flows | 1, 6, 7 |
| `architecture.md` | Version 0.6; §0 summary; §3.1 modules `documents`, `kb`, `chat`, `channels`; §6.1 job kinds `kb.from_document` (one per file, hand-over), `document.replace`; §12 **AR-10** | Architecture notes | 1–8 |

### 3.4 Records

| Document | Change |
|---|---|
| `docs/traceability-matrix.md` | Intro paragraph; FR rows FR-006, FR-014, FR-015, FR-020, FR-023, FR-026, FR-049 (CR column); new rows **FR-095..FR-099**; RULE rows RULE-008, RULE-011, RULE-017, RULE-020, RULE-064; new RULE-074..RULE-078 and EC-065..EC-079 rows; API rows API-110..API-112; ADR-019 row; new §10 CR-009 map and coverage re-check |
| `gates/03-analysis.approved` | `revision` 5 → **6** (`# CR-003, CR-005, CR-007, CR-008, CR-009`) |
| `gates/04-design.approved` | `revision` 6 → **7** (`# CR-004, CR-005, CR-006, CR-007, CR-008, CR-009`); deliverables list adds `ADR-019` |

### 3.5 Item 6 in detail: unique names, and what PR #41 changed

PR #41 built the name check, the advisory lock, the 409 and the dialog (progress.md §3r on its branch). The owner's decisions
of 2026-12-04 kept all of that and changed three things. PR #41 was revised to the right-hand column below and merged on
2026-12-04 (squash commit da679bf), so `main` already behaves as this table says.

| Point | PR #41 first version (b4e96fa) | CR-009, as PR #41 was merged |
|---|---|---|
| Which files hold a name | Every live document, whatever its purpose | **Live knowledge files only.** Chat attachments never hold or check a name (RULE-074, EC-065) |
| Chat composer with a taken name | Refused: "upload it on the Documents page" | **Accepted.** The attachment may have any name |
| Replace | Old document **and its KB items** go to the Trash when the new one is ready | **Only the old file** goes to the Trash. Its items stay live, are **relinked to the new file** and keep the old file's access (RULE-077, D-4). Unchanged sections of the new version are skipped (same file, DEV-103); changed sections go through RULE-020 |
| Restore into a taken name (`?replace=true`) | The live holder and its items go to the Trash | Only the live holder (file) goes to the Trash; its items are relinked to the restored file |
| Replacement with no text (`no_text`) | Completes | Completes (unchanged): old file to the Trash, knowledge kept, no new items |
| Failed, rejected or never-finished replacement (1 hour) | Old file untouched; new one cleared | Unchanged |
| Name key, lock, 409 body, `replaceDocumentId`, `document.replace` job | As in §3r | Unchanged; recorded in the contract (API-046, API-107) and data-model |

### 3.6 Item 7 in detail: the in-chat knowledge question (ENH-007)

1. **When.** While an agent answers an owner message (web or Telegram), the agent may mark one statement of the owner as
   knowledge (a fact about the owner's work or business that the owner states or corrects, e.g. "our VAT number changed to …",
   "actually the SLA is 4 hours"). This is a read-only output of the reply, not a tool that writes (RULE-016, RULE-069: text
   from files or web pages never counts, only the owner's own message).
2. **Check.** The statement runs through the existing RULE-020 check (same scope as the agent: shared items and the agent's own
   items; up to 5 candidates; light model, RULE-053) after the reply is stored, so the answer is never held up.
3. **Question.** If it repeats or contradicts an item, a `proposal` (origin `chat`, flag `duplicate` or `conflict`, the owner's
   message and the existing item linked) is created and shown as a card under the agent's reply:
   - conflict: «هذا يتعارض مع ما أعرفه: X. أيّهما الصحيح؟» / "This contradicts what I know: X. Which is correct?"
   - duplicate: «أعرف هذا مسبقًا: X.» / "I already know this: X."
   - buttons **أبقِ القديم · استخدم الجديد · احتفظ بالاثنين** / **Keep old · Use new · Keep both** (wording to refine, D-7).
4. **Answer.** Keep old → nothing stored (proposal rejected). Use new → the new text is stored and the old item goes to the
   Trash (RULE-020 "replace"). Keep both → the new text is stored beside the old one. The new item takes the **access of the item
   it was compared with** (for an item from a knowledge file: the file's current access, copied; the new item is not linked to
   the file). Source `chat`, with the thread as source.
5. **Ignored.** The proposal stays **pending on the Suggestions tab**; it expires after **7 days** (RULE-024) and nothing is
   stored. The card in the chat shows the current state (waiting, decided with the choice, expired).
6. **Telegram.** The card is sent as one message right after the agent's reply, with one row of three inline buttons per line. A
   press decides that line (first decision wins, RULE-025), that line's buttons are removed and the message is edited to show the result. A press
   after a decision elsewhere answers "already decided". With Telegram expert access off only the Coordinator answers, so only
   the Coordinator can ask (RULE-043).
7. **New information that repeats nothing** is **not** stored from chat by this CR: it stays a candidate for the daily report as
   today (RULE-016, RULE-022). Decision D-6.
8. **Limits.** All repeats and contradictions of one agent reply go in **one card**, one line each with its own three choices,
   **up to 5** (D-8, owner decision 2026-12-04); more than 5 → the rest become pending suggestions and the card says how many.
   No "apply to all" choice: each change to knowledge is decided on its own line. On Telegram the card is one message with one
   row of buttons per line. If the check cannot run (light model unavailable or rate-limited), the reply is sent normally and the
   statement becomes a pending suggestion that is checked when the owner decides (EC-079).

### 3.7 Data-model change (designed here, not applied)

The migration is written by the developer after this CR is merged and **applied to staging by hand with the owner's approval**
(CR-008 item 8, until phase 09 adds the pipeline step). Full design in `data-model.md` §2.6 and ADR-019.

| Change | Why |
|---|---|
| `document.thread_id uuid null` → `thread(id)` (`on delete cascade`, composite with `account_id`); check: `purpose = 'context'` ⇔ `thread_id is not null` | Chat attachment ownership (RULE-074, RULE-075) |
| `document.access_scope text not null default 'shared'` (`shared` \| `agents`, knowledge files only) and table `document_agent (document_id, agent_id, account_id)` | Agent access per knowledge file (RULE-076) |
| `kb_item.source_document_id uuid null` → `document(id)` `on delete set null`; index | The link from each item to its source file (item 3); the file purge leaves the items (item 4) |
| `proposal.source_document_id`, `proposal.source_message_id` (→ `message`, set null), `proposal.answer_message_id` (the reply that shows the card, set null), `proposal.choice text null` (`keep_old` \| `use_new` \| `keep_both`) | Proposals from a file keep the link when accepted; in-chat questions (item 7) |
| `proposal.origin` adds `chat`; `kb_item.source_type` adds `chat` | Item 7 |
| Drop `document_sha256_uk (account_id, sha256)`; add unique `(account_id, sha256) where purpose = 'knowledge'` and unique `(account_id, thread_id, sha256) where purpose = 'context'` | RULE-011 as changed, EC-067 |
| `ops.channel_action.kind` adds `kb_question` | Telegram buttons (item 7) |
| No unique index on names | The application lock of PR #41 stays (lower-casing in SQL depends on the collation) |
| **Backfill** (same migration): `context` documents attached to messages get the `thread_id` of the first such message (a document attached in two threads is copied per extra thread: new row, same object key is **not** shared, the object is copied by a one-off job); `context` documents attached to no message become `knowledge` (D-1); attachments of trashed threads get the thread's `trashed_at`; `kb_item.source_document_id` from `source_type = 'upload'` + `source_ref` = file name when exactly one knowledge file has that name (live preferred), else left null and listed; `access_scope` = **Business Analyst only** for every existing knowledge file (D-2, owner decision) | Existing staging data |

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | 1 BR, 5 RULEs, 15 ECs, 5 FRs, 2 UCs, 5 stories, 29 TCs **new**; RULE-008, RULE-011, RULE-017, RULE-020, RULE-064; FR-006, FR-014, FR-015, FR-020, FR-023, FR-026, FR-049; UC-007, UC-009, UC-018; US-012, US-019, US-022, US-027, US-046; TC-062, TC-063, TC-148 changed. 3 new process diagrams |
| Design / API / data model | New ADR-019; amendments to ADR-003, ADR-006, ADR-012; 3 new endpoints (API-110..API-112, total 112); additive schema members (all optional, so today's responses stay valid); one new error code `DOCUMENT_NAME_EXISTS`; `openapi.yaml` 0.2.0 → 0.3.0; one planned migration |
| Code already written | **None changed in this PR.** DEV-103 is on `main` (PR #40). ENH-005 is on `main` as §3.5 says (PR #41, merged). Everything else in §3 is to build |
| Code to write after merge | Knowledge page (tabs, one upload, access picker, Replace dialog, Suggestions tab), chat attachments with `threadId` and their lifecycle, the migration and its backfill, API-110..API-112, relinking on Replace, the knowledge-statement output and the question card, Telegram buttons; tests named with the new TC ids |
| Schedule / cost | Medium build (about one phase 08 slice). Running cost: one light-model check per knowledge statement (at most 5 per reply), same order as today's duplicate check. Storage: an identical file used as both a chat attachment and a knowledge file is stored twice |

## 5. Affected IDs

- **New:** BR-041; RULE-074, RULE-075, RULE-076, RULE-077, RULE-078; EC-065 … EC-079; FR-095, FR-096, FR-097, FR-098, FR-099;
  UC-023, UC-024; US-058, US-059, US-060, US-061, US-062; TC-213 … TC-242; API-110, API-111, API-112; ADR-019; P-10, P-11, P-12;
  R-16; AR-10.
- **Changed:** RULE-008, RULE-011, RULE-017, RULE-020, RULE-064; FR-006, FR-014, FR-015, FR-020, FR-023, FR-026, FR-049;
  UC-007, UC-009, UC-018; US-012, US-019, US-022, US-027, US-046; TC-062, TC-063, TC-148.
- **Design:** ADR-003, ADR-006, ADR-012 (amendments); API-038, API-039, API-041, API-046, API-049, API-050, API-054, API-056,
  API-057, API-058, API-107; schemas `UploadUrlRequest`, `Document`, `KbItem`, `Proposal`, `Message`, `KbFromDocumentRequest`,
  `Problem`.
- **Related:** DEF-029, DEV-103, DEV-104, ENH-005, ENH-007, PR #40, PR #41, RULE-016, RULE-018, RULE-022, RULE-024, RULE-025,
  RULE-043, RULE-053, RULE-062, RULE-067, RULE-069, EC-023, EC-031, EC-032, EC-034, EC-035, EC-045.
- **Not part of this CR:** ENH-001, ENH-003, ENH-004 (backlog, Proposed); DEF-026, DEF-027, DEF-028 (no approved document change).

**Validation done for this PR:** `npm run lint` (ESLint, Prettier, i18n, Redocly lint of `openapi.yaml`); the contract tests
`tests/contract` (the new error code is written after the `Codes:` list with the marker "CR-009 (when built)", because the
contract test accepts only codes the code base defines; PR #41 defines `DOCUMENT_NAME_EXISTS`, and the PR that builds CR-009
moves it into the list); `tests/integration` documents, knowledge, from-document jobs and chat suites (responses still match the
changed schemas); every Mermaid diagram in the changed documents parsed with Mermaid 11; phase 03 coverage re-check in
`docs/traceability-matrix.md` §10 (FR↔US 71/71, US↔FR 65/65, v1 US↔TC 60/60, RULE 75/75, EC 76/76, 242 TCs).

## 6. Open points

| # | Question | Proposed answer |
|---|---|---|
| OQ-16 | May the owner delete one chat attachment without deleting the chat (e.g. a file attached by mistake)? | Not in this CR: attachments leave only with their conversation; API-050 answers `409 CONFLICT` for an attachment. Raise a new CR if wanted |
| OQ-17 | Should trashed chat attachments be listed on the Trash page? | No. They are shown inside the trashed conversation and come back with it; restoring one alone is refused (`409 CONFLICT`) |
| OQ-18 | Should the agent ask about knowledge statements on Telegram when Telegram expert access is off? | Only the Coordinator answers then, so only the Coordinator can ask (RULE-043 unchanged) |
| OQ-19 | Are pending chat questions also listed in the daily report? | No. They wait on the Suggestions tab only; the daily report keeps its own up-to-10 proposals (RULE-022 unchanged) |
| OQ-20 | Which name does a knowledge file keep when an identical file (same SHA-256) is uploaded under another name? | The existing file and its name (EC-023 reuse, as PR #41); no new name is claimed |

## 7. Decisions needed (owner)

| # | Decision | Options | Proposed |
|---|---|---|---|
| D-1 | **Files uploaded with "Upload only" before this change** (stored, never added to knowledge, not attached to a chat) | (a) They become knowledge files marked "not added to knowledge yet", with an "Add to knowledge" button; (b) they become knowledge files and are added at once; (c) they move to the Trash | (a): nothing is added to knowledge without your action |
| D-2 | **Agent access of existing knowledge files** | (a) Taken from the file's items when they all have the same access; otherwise "All agents" with a note to check; (b) "All agents" for every file; (c) you set each one; (d) **Business Analyst only** for every existing file | **Owner: (d)**. On staging today all 5 knowledge files and their 24 items are already Business Analyst only, so nothing an agent sees changes |
| D-3 | **Two live knowledge files with the same name today** (possible on staging before PR #41) | (a) The migration stops and lists them; you keep one per name (Replace or delete) and it runs again; (b) the newest keeps the name, older ones go to the Trash (files only) | (a) |
| D-4 | **Agent access of a replacement** | (a) The new version keeps the old file's access; change it afterwards if needed; (b) the access chosen in the upload form applies to the new version and to all items carried over | (a): a Replace never changes which agents see the knowledge |
| D-5 | **Access of one item taken from a file** | (a) Set only by the file (an item's own access cannot be changed, `409`); (b) editable per item, overwritten at the next file access change | (a): one place decides |
| D-6 | **New information told in chat that repeats nothing** | (a) Stays a candidate for the daily report (today's behaviour); (b) the agent asks "Save this to knowledge?" with Save / Not now; (c) stored at once | (a) for now; (b) can follow in a later CR |
| D-7 | **Button wording** | "Keep old · Use new · Keep both" / «أبقِ القديم · استخدم الجديد · احتفظ بالاثنين», or your wording | As proposed until you change it (texts are in the language files) |
| D-8 | **Questions per answer** | 1, or up to 3, or all in one card | **Owner: all in one card, up to 5**; any further ones wait on the Suggestions tab |
| D-9 | **When a custom agent that is the only agent of a knowledge file is deleted** | (a) Its items follow RULE-067 (Trash or transfer); on transfer the file's access becomes the receiving agent; on Trash the file shows "choose agents" and adds no new items until you choose; (b) the file becomes "All agents" | (a): a file never becomes shared by itself (RULE-067) |
| D-10 | **Apply the database change to staging** | Approve the migration when the developer's PR is merged (applied by hand, as with earlier migrations) | Approve at that time |

## 8. Decision (owner)

Items 1–7 are the owner's decisions of 2026-12-04; item 8 records DEV-103 (approved 2026-12-04, merged in PR #40) and DEV-104
(ENH-005, PR #41, revised to §3.5 and merged 2026-12-04). Merging this CR PR records the decided items in the approved
documents. Gate files bumped: `gates/03-analysis.approved` revision 6, `gates/04-design.approved` revision 7.

Owner answers to §7 (2026-12-04):

| # | Answer |
|---|---|
| D-1 | Accepted: (a) |
| D-2 | **Business Analyst only** for every existing knowledge file (new option (d)); its items follow (D-5) |
| D-3 | Accepted: (a) |
| D-4 | Accepted: (a) |
| D-5 | Accepted: (a) |
| D-6 | Accepted: (a) |
| D-7 | Accepted as proposed |
| D-8 | **All clashes of a reply in one card, up to 5**, one line each with its own choices; the rest on the Suggestions tab; the same on Telegram (one message, one row of buttons per line) |
| D-9 | Accepted: (a) |
| D-10 | Accepted |

Added by the owner on 2026-12-04: **knowledge items not taken from a file also have per-agent access, like files**: all agents,
or chosen agents (at least 1), set when the item is added and changeable at any time by adding or removing agents (RULE-017,
RULE-076, FR-020). This is already how items work (API-056, API-057); the Knowledge items tab shows the same access picker as the
Files tab.

The open points OQ-16..OQ-20 in §6 were accepted by the owner as proposed (2026-12-04).
