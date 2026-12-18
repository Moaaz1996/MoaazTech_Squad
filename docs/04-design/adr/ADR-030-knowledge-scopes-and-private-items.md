# ADR-030 — Private items and knowledge sharing scopes inside an account; export per account

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-5; RULE-126, RULE-127, RULE-109, RULE-118, RULE-076, RULE-077, RULE-062, RULE-093; FR-140, FR-141; EC-195, EC-224, EC-225; Q-16; ADR-019, ADR-022, ADR-029 |

## Context

Q-16: chats are private to the member who started them (admins see usage only); knowledge has three scopes: **private** (only the
member who added it), **chosen members**, **whole organization**; members add private knowledge; admins add organization or
chosen-member knowledge; members cannot share their private knowledge; file names are unique within one scope (EC-224); a leaving
member's shared items stay and private items are deleted after 30 days with an export offered first; an export covers one account
(a member's own private content + the organization knowledge they can use; the owner also the organization's settings, member list and
shared knowledge, never members' private items); "Delete everything" in an organization is owner-only and never touches members'
private items. In an individual account all knowledge belongs to its one user.

## Options considered

| Criterion (weight) | A. **`owner_user_id` + `share_scope` on rows, enforced by RLS** | B. One sub-account per member inside the organization | C. Checks in code only |
|---|---|---|---|
| Privacy enforced by the database (×3) | 5 | 5 | 1 |
| Shared items stay when a member leaves (×3) | 5: the row belongs to the account | 2: rows must be moved out of the member's sub-account | 5 |
| Effort (×2) | 3 | 1 | 5 |
| **Weighted score** | **4.5** | 2.9 | 3.5 |

## Decision

We will use **Option A**.

1. **Private-by-member tables** carry `owner_user_id uuid not null` (the member who created the row) with a policy `owner_user_id =
   app.current_user_id()` for `msq_app` (ADR-022 §4): `thread` (and through the composite FK `message`, `chat_turn`, `message_citation`,
   `message_document`, `answer_rating`), chat attachments (`document` with `purpose = 'context'`), `reminder`, `task`, `note`, `meeting`
   (+ `meeting_chunk`, `mom`), `scheduled_task` (+ `task_run`, `reported_item`), `daily_report`, `proposal` of the member, `notification`
   (+ deliveries), `channel_link`, `export_job`, member AI keys (ADR-031), `member_settings`. **Smaller default (P, CR-020):**
   Coordinator items (reminders, tasks, notes, meetings, tracking tasks, the daily report) are private to their member, like chats.
2. **Knowledge** (`kb_item`, and `document` with `purpose = 'knowledge'`) gains `owner_user_id` (creator) and `share_scope`
   (`private` | `members` | `account`), plus `kb_item_member` / `document_member` (account, item, user) for chosen members.
   - Read policy: `share_scope = 'account'` → every active member; `members` → creator, owner and admins, and listed members; `private`
     → creator only.
   - Write policy: members may insert only `private` items for themselves; owner and admins may insert or change `account` and `members`
     items; nobody can change another member's private item; a member cannot widen their private item (check in policy + trigger).
   - Individual accounts: every new item is `account` scope (one user).
   - **Agent access inside the scope** (RULE-076): retrieval adds the scope rule of the **caller** to the existing agent-scope filter,
     so an agent answering Ali uses only items Ali may read.
   - **Unique names per scope** (RULE-077 per scope): the per-account advisory lock (transaction-level `pg_advisory_xact_lock`,
     SEC-071) becomes per `(account, share_scope, owner_user_id when private)`.
3. **Leaving or removal (RULE-109, EC-195):** `membership.private_purge_at = ended_at + 30 days`; `maintenance.nightly` (system step,
   per account) deletes that member's private rows of §1 and §2 after the date with the existing purge plan of RULE-093
   (`PURGE_PLAN`, objects included); shared items stay (their `owner_user_id` stays for history; the creator just has no access any more).
   Before leaving, the app offers the export.
4. **Export (RULE-127, EC-225):** `export_job` gains `user_id` and `kind` (`member` | `account_owner`); the builder runs as the
   requesting member under RLS, so it can only read what the member may read; `account_owner` adds the account settings, member list
   and `account`/`members`-scope knowledge, and still runs under RLS (owner's own private items + shared items; others' private items are
   invisible to him by policy). Keys are never exported (RULE-050).
5. **"Delete everything" in an organization (RULE-127):** owner only (role check in the definer function); categories apply to
   account-level and shared data and to the owner's **own** private items; members' private items are never touched (the purge plan
   gains a `private_of_others` exclusion tested by the RULE-093 guard test).
6. **Admins never see chats:** no admin route reads another member's private rows, and the policies make it impossible; admins see
   usage counts per member (API-024 `byMember`, counts only).

## Consequences

- Positive: privacy inside an organization is enforced by the database (same wall as between accounts); export and delete follow
  the same rules.
- Negative / trade-offs: many tables gain `owner_user_id`; retrieval gets one more condition; the purge plan becomes per member.
- Follow-ups: C1 adds `owner_user_id` and the private policies (with account 1 backfill: owner = the platform owner's user); C6
  builds scopes, sharing endpoints (API-163, API-164), export per account and the organization "Delete everything" rule.
