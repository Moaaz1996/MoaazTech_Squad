# ADR-021 — Undo after Move to Trash or Delete: restore for Trash items, delayed send for permanent deletes

| Field | Value |
|---|---|
| Status | **Proposed** (CR-012, 2026-12-06); accepted when CR-012 is merged |
| Date | 2026-12-06 |
| Deciders | The owner, solution-architect |
| Related | CR-012 D-4..D-7; FR-104, FR-003, FR-006, FR-028; RULE-079, RULE-064, RULE-075, RULE-077; EC-080..EC-083; NFR-003, NFR-009; ADR-002 (REST API), ADR-007 (jobs), ADR-020 (toast, design system); API-030, API-038, API-039, API-050, API-055, API-066, API-077, API-082, API-092, API-107 |

## Context

The owner asked for an **Undo** button in the confirmation message (toast) after **Move to Trash** or **Delete** (CR-012).
Two kinds of deletion exist today:

1. **Move to Trash** (conversation API-038, knowledge file API-050, knowledge item API-055, task API-077, note API-082,
   meeting API-092). The item is soft-deleted (`trashed_at`, `purge_at = +30 days`, RULE-064) and can already be restored
   (API-039 for conversations, API-107 for the rest). The nightly job purges it after 30 days.
2. **Permanent delete** (tracking task API-066, owner decision 2026-11-26, DEV-77: no Trash; custom agent API-030: the
   agent and its scheduled tasks are deleted, its private KB items go to the Trash or to another agent, in one transaction).

The toast is one region at the bottom of the screen, 6 s, paused while hovered or focused, one message at a time (DEV-129).
Forces: one owner who may use a laptop and a phone at the same time; the page can be closed at any moment; the server is a
modular monolith on serverless functions (ADR-002, ADR-005) with a Postgres job runner (ADR-007); every table carries RLS
and `aal2` policies (ADR-016, CR-007); CSRF protection by header and `Origin` on every write; nothing should make the data
model harder to reason about before QA.

## Options considered

| Criterion (weight) | A. Restore for Trash items; **client-side delayed send** for permanent deletes | B. Server-side grace period for permanent deletes (soft "pending delete" + job) | C. Turn tracking tasks and agents into Trash items too | D. Server snapshot + "undo token" that re-inserts deleted rows |
|---|---|---|---|---|
| Fit to requirements (×3) | Full: Undo really cancels; Trash items reuse today's restore | Full | Changes approved behaviour (tracking tasks have no Trash, DEV-77; agent delete moves or transfers KB items now) | Full in theory; cascades (agent → tasks, runs, aliases, KB transfer) make a faithful re-insert fragile |
| Data model and code impact (×3) | None on the server; one small client helper | New columns on `agent` and `scheduled_task`, every query and RLS-visible list must hide "pending" rows, a new job kind, new tests everywhere | New Trash type for two tables, purge jobs, restore rules, Trash page changes; owner decisions reopened | Snapshot table with copies of owner content (privacy), versioning of row shapes |
| Multi-device consistency (×2) | The other device keeps showing the item until the delete is sent (≤ 6 s plus any pause) | Consistent at once | Consistent | Consistent |
| Page closed during the window (×3) | Delete sent at once on leaving (keep-alive request); if it cannot be sent (offline), nothing is deleted: the safe side | Server finishes the delete by itself | n/a | n/a |
| Security (×3) | No new endpoint or server state; same session, CSRF header and `Origin` checks on the delayed request | New state to protect; jobs act later outside the owner's request | Same as today | Stores copies of deleted content; new endpoint to protect |
| Time to market before QA (×2) | Small | Large | Medium, plus new owner decisions | Large |
| **Weighted score** (each criterion scored 1–5, weighted average) | **4.6** (5, 5, 3, 4, 5, 5) | 3.4 (5, 1, 5, 5, 3, 1) | 3.6 (1, 3, 5, 5, 5, 3) | 2.8 (3, 1, 5, 5, 2, 1) |

Option C scores above B but is rejected because it reverses approved owner decisions (fit = 1), which a CR for "Undo" should
not do.

## Decision

We will use **Option A**.

- **Move to Trash** keeps calling the existing endpoint at once (agents stop using the item at once, RULE-064). **Undo calls
  the existing restore**: API-039 for a conversation, API-107 for the other types. Every restore rule applies unchanged:
  attachments come back with their conversation (RULE-075); a knowledge file whose name was taken meanwhile gets the usual
  `409 DOCUMENT_NAME_EXISTS` and the Replace or Cancel dialog (EC-080); a reply that was stopped is not resumed (EC-083).
- **Permanent delete** (API-066 tracking task, API-030 custom agent): after the confirm dialog (D-7) the item is hidden
  in the list at once and the toast offers Undo. The DELETE request (with the body chosen in the dialog, e.g. the agent's
  `kbItems` choice) is sent **only when the toast closes**: after 6 s, on its close button or Esc, or when a newer toast
  replaces it (EC-082). Undo cancels the pending request and shows the item again; nothing reached the server.
- **Leaving the page** (client navigation away from the list, `pagehide`, or `visibilitychange` to `hidden`, which mobile
  browsers may send instead of `pagehide`): a pending delete is sent at once with `fetch(..., { keepalive: true })`, which
  can carry the CSRF header and the session cookie on a same-origin request. If it fails (offline, session ended), the item
  is not deleted and shows again on the next visit (EC-081).
- **One pending delete at a time** per tab, held by a small client helper next to the ToastProvider (`useUndoableDelete`),
  so every screen behaves the same. The helper never stores anything in browser storage.
- **Timing** follows the toast: 6 s, paused while the pointer or keyboard focus is on it (WCAG 2.2.1), `role="status"`
  announcement, Undo reachable with Tab, Enter and Space (design-system.md §8.1).

```mermaid
stateDiagram-v2
  [*] --> Confirmed: owner confirms Delete
  Confirmed --> Pending: item hidden, toast with Undo
  Pending --> Restored: Undo
  Pending --> Sending: 6 s over / toast closed / newer toast
  Pending --> Sending: page left or hidden (keep-alive)
  Sending --> Deleted: 204
  Sending --> Shown: error or offline (item shown again)
  Restored --> [*]
  Deleted --> [*]
  Shown --> [*]
```

## Consequences

- Positive: no migration, endpoint, job or server state for Undo; the server never holds a half-deleted agent or task; Trash
  rules and tests stay the single source of truth for Move to Trash.
- Negative / trade-offs: during the window another open device still shows the item and may act on it (for example run a
  tracking task that is due in those seconds); the deletion then proceeds as today. A browser killed without any page
  lifecycle event during the window leaves the item undeleted (safe side). Undo of Move to Trash is a second request (the
  restore), so a very slow network shows the item back a moment later.
- Follow-ups: the build adds e2e tests TC-256..TC-263; the toast gains one optional action button (design-system.md §8.1);
  if the owner later wants Undo on other actions (§7 Q-3 of CR-012, reminders), they use the same helper.
