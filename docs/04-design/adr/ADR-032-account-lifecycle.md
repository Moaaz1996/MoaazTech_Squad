# ADR-032 — Account states and lifecycle: read-only, activation, deactivation, delete with 30 days to undo, delete login

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-9; RULE-119..RULE-123, RULE-062, RULE-093, RULE-117; FR-130, FR-131, FR-132; EC-174, EC-196, EC-209..EC-216; Q-9, Q-12; ADR-018 (amended), ADR-022, ADR-023, ADR-025, ADR-027, ADR-034 |

## Context

An account is in exactly one state: **active**, **read-only** (new and upgraded accounts until activated by hand, closed pilot;
viewing, export, profile, sign-in security, sign-out and owner delete still work; agents answer "This account is not active yet…";
reminders and tracking pause and resume on activation), **deactivated** (by staff with a reason; nobody opens it; data kept) or
**deleting** (30 days to restore; then deleted for good; backups purged within 30 more days; invoices, legal records and audit
entries kept; a never-activated account with no content is deleted at once). A login can be deleted (refused while owning an
organization; 30 days to restore; organization memberships not restored) or deactivated by staff. The state is checked **in one place
before every change and every agent call**, also for Telegram and jobs.

## Options considered

| Criterion (weight) | A. **One `account.state` column, one guard in the request pipeline, a restrictive RLS write policy as second wall, and a pausing job claim** | B. Flags checked in each module | C. Separate databases or tables for inactive accounts |
|---|---|---|---|
| "Checked in one place" (×3) | 5 | 1 | 4 |
| Safe if a module forgets (×3) | 5: RLS refuses writes (ADR-022 §4) | 1 | 4 |
| Restore within 30 days (×2) | 5: change the state back | 5 | 2: move data back |
| **Weighted score** | **5.0** | 2.0 | 3.5 |

## Decision

We will use **Option A**.

1. **State machine** (`account.state`, ADR-023):

```mermaid
stateDiagram-v2
  [*] --> read_only: created (sign-up, new org) or upgraded
  read_only --> active: staff activate (reason), or the automatic trial of a new personal account (CR-021)
  [*] --> active: a team, created by its confirmed payment (CR-021)
  active --> read_only: staff set read-only (reason)
  read_only --> deactivated: staff deactivate (reason)
  active --> deactivated: staff deactivate (reason)
  deactivated --> active: staff activate (reason)
  deactivated --> read_only: staff activate to read-only
  active --> deleting: owner deletes (re-auth + phrase)
  read_only --> deleting: owner deletes
  read_only --> [*]: never activated and no content: deleted at once
  deleting --> active: owner restores within 30 days (state before deletion)
  deleting --> read_only: owner restores (was read-only)
  deleting --> deleted: 30 days over, purge
  deleted --> [*]
```

   `account.state_before_delete` remembers the state to restore. A deactivated account cannot be deleted by its owner (nobody opens it;
   P). `deleted` is a tombstone row (id, region, type, dates, no name) kept for audit and Wave D invoices.
2. **One guard** (`assertAccountAllows(action)` in the route layer and the job runner, before the transaction): a table of actions per
   state (read-only allows `view`, `export`, `profile`, `security`, `sign_out`, `delete_account` for the owner, `leave`; `deleting` allows
   only the owner's `restore` and download of a ready export). Refusals: `403 ACCOUNT_READ_ONLY` ("This account is not active yet. The
   platform team will activate it."), `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`. Agents (web and Telegram) answer with the
   read-only reply text in the user's language (`systemCode = ACCOUNT_NOT_ACTIVE`, no AI call). Second wall: the restrictive
   `account_writable` policy (ADR-022 §4).
3. **Jobs pause:** the job claim (ADR-034) skips jobs of accounts whose state is not `active` (they stay `queued`); recurring steps
   (reminders, tracking, daily report) skip such accounts; on activation nothing is replayed in bulk: overdue reminders follow the
   existing missed-run rules (RULE-026 "no catch-up") and due ones fire.
4. **Activation (RULE-120):** staff API-172 (`accounts.state`, reason) → the region changes the state, writes the audit (ADR-027),
   e-mails the account owner and adds an in-app notice; outbox `account.changed` updates the global directory.
5. **Delete account (RULE-121, API-165, API-166):** owner only; fresh re-authentication (API-007) and the confirmation phrase. One
   transaction: `state = 'deleting'`, `delete_requested_at`, `delete_after = now() + 30 days`, every regional session of the account
   revoked, Telegram links of the account disconnected, pending export cancelled (a ready one stays for the owner), reminders and tasks
   stop by the state; outbox events; e-mails to every member and the owner (final date in the owner's time zone, EC-216); reminder
   e-mails 7 and 1 days before (`maintenance.hourly`). **Restore** (API-166) within the window brings the previous state back; members
   regain access; paused tasks stay paused until resumed (P). **Never activated and no content** (no row in any content table, checked
   by the purge plan's table list) → deleted at once (EC-174).
6. **Purge (`account.purge_due`, system step, nightly):** for accounts past `delete_after`: the existing purge plan with **all**
   categories (RULE-093), plus memberships, invitations, member profiles that belong to no other account in the region, and stored
   objects (`deletion_request` with all categories); the account row becomes the `deleted` tombstone; global directory and index
   marked `ended`. Backups roll off within 30 days (ADR-018 lifecycle); staff audit entries stay (no content).
7. **Delete my login (RULE-122, API-144, API-145):** global; refused with `409 OWNS_ORGANIZATION` while the user owns any organization
   (an organization in `deleting` still counts until purged). On confirmation: `identity.login.state = 'deleting'`, `delete_after = +30
   days`; commands to regions: the user's individual account follows §5, the user leaves every organization (RULE-109), every session
   ends. Signing in during the window shows only "Restore my login" (API-145): the login and the individual account come back,
   organization memberships do not (P). After 30 days the global purge deletes the Supabase user (Admin API), the login row becomes a
   tombstone without e-mail, and each region deletes the person's remaining profile rows.
8. **Deactivate a login (RULE-123, API-179):** global `state = 'deactivated'`; sign-in refused with `403 LOGIN_DEACTIVATED`; commands
   revoke every session; memberships and data kept; organizations they own keep working for others (P). Activating restores sign-in.

## Consequences

- Positive: one state and one guard; read-only and deleting are safe even when a module forgets (RLS); restore is a state change.
- Negative / trade-offs: the tombstone and global projections must be kept in step (outbox); "no content" detection relies on the purge
  plan's table list (guard test keeps it complete).
- Follow-ups: C7 builds states, activation, deactivation, delete and restore, delete login; C1 already adds the column and the RLS wall.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**).

- **Subscription in the guard (ADR-040):** `assertAccountAllows(action)` and the job claim treat an account **without a live
  subscription** exactly like `read_only` (`403 SUBSCRIPTION_INACTIVE`; agents answer with the system text). The `read_only` state now
  means "waiting for activation" (or set by staff); a trial that ends does not change `account.state`.
- **Activation (§4):** API-172 `activate` sets `state = 'active'` **and** starts the default trial plan of the account type (or a chosen
  plan) in one definer call; the e-mail states the trial end date.
- **One region:** "every regional session of the account revoked" reads "every customer session whose active account is this account";
  the global directory and index updates are not built (ADR-037); the purge marks nothing outside the one database.
