# ADR-023 — Account model: one `account` table with a type, memberships, invitations and ownership transfer

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-2; RULE-100, RULE-105..RULE-111, RULE-124; FR-121..FR-125, FR-139; EC-171, EC-184..EC-197, EC-216, EC-222, EC-223; ADR-016 (amended), ADR-022, ADR-024, ADR-025, ADR-032 |

## Context

CR-019 decided: one e-mail = one login; a login owns **at most one individual account** (exactly one user, no members) and can be a
member of **many organizations, once in each**; organizations have one owner, admins and members; invitations by e-mail valid
**3 days**, single use, 50 per organization per day; the owner must transfer ownership (effective when the admin accepts, cancelled
after 7 days) or delete the organization before leaving; the last admin cannot leave; an individual account can be **upgraded** to an
organization and keeps its data and region; limits are account settings (5 seats, 5 GB, 20 tasks, 100 agents in the pilot).

ADR-016 already put `account_id` on every business table and reserved `organization` and `membership`. Today `app_user` holds
`account_id` and `role` (one person, one account).

## Options considered

| Criterion (weight) | A. **One `account` table with `type`** + `membership` | B. Separate `individual_account` and `organization` tables | C. Organization as a group of individual accounts |
|---|---|---|---|
| Fit to rules (×3) | 5: the account is the single unit of data, region, state and limits; an upgrade is a change of `type` | 3: an upgrade copies rows between tables; every FK must point to two tables | 2: data of an organization would sit in members' accounts; RULE-109 "shared items stay" breaks |
| Isolation simplicity (×3) | 5: one `account_id` everywhere (ADR-022) | 3 | 2 |
| Effort from today's schema (×2) | 5: adds columns and tables | 2 | 2 |
| Future plans and seats (Wave D) (×1) | 5: subscription per account | 4 | 2 |
| **Weighted score** | **5.0** | 2.9 | 2.0 |

## Decision

We will use **Option A**. Tables live in the account's **regional** database (ADR-024); the global login record keeps only an index
(ADR-025).

1. **`account`** gains `type` (`individual` | `organization`), `name` (organizations: 2..80 characters after trimming, not only spaces,
   not unique, any script, shown with `dir="auto"`; individual: null, shown as "My account"), `region` (`eu` | `sa`, **immutable**:
   a trigger refuses any update of the column, and no API or staff tool changes it), `state` (`read_only` | `active` | `deactivated` |
   `deleting`, ADR-032), `state_changed_at`, `activated_at`, `delete_requested_at`, `delete_after`, `upgraded_at`. The existing
   `status` column keeps its meaning (the purge lock of "Delete everything", RULE-062).
2. **`membership`** `(account_id, user_id)` primary key, `role` (`owner` | `admin` | `member`), `state` (`active` | `left` | `removed`),
   `joined_at`, `ended_at`, `ended_by`, `private_purge_at` (= `ended_at + 30 days`, RULE-109). Constraints:
   - partial unique index `(account_id) where role = 'owner' and state = 'active'`: **exactly one owner**; a deferred constraint
     trigger checks at commit that every live account has one active owner, so the owner can never be removed, demoted or leave
     (RULE-110, EC-192); because the owner always counts as an admin, the last admin can never leave either;
   - trigger on `account.type = 'individual'`: only one membership row, role `owner` (RULE-106);
   - `unique (account_id, user_id)`: once per organization (RULE-100). A person who left and is invited again gets the same row back
     (`state = 'active'`, new `joined_at`, `private_purge_at` cleared if the purge has not run).
3. **One individual account per login (RULE-100, EC-171)** is enforced by the **global** index (ADR-025): a unique partial index on
   `identity.membership_index (user_id) where account_type = 'individual' and state <> 'ended'`. Creation reserves the index row first,
   then creates the account in the region (saga, ADR-024).
4. **`app_user`** becomes the **regional person profile**: `id` (= the global login's user id), `email` (copy, for member lists and
   invitation matching in this region), `display_name`. `account_id` and `role` move to `membership` (C1 migration, ADR-036). The
   foreign key to `auth.users` is dropped (the Saudi cell has no `auth` schema; ADR-024); sign-in fields (`totp_enabled`) move to the
   global login record (ADR-025).
5. **`invitation`**: `id`, `account_id`, `email_norm` (trimmed, case-folded), `role` (`admin` | `member`), `token_hash` (SHA-256 of a
   32-byte random token sent only in the e-mail link), `invited_by`, `created_at`, `expires_at = created_at + 3 days` (check),
   `accepted_at`, `accepted_user_id`, `cancelled_at`, `superseded_at`. Partial unique `(account_id, email_norm) where open` (open = none of
   accepted/cancelled/superseded and not expired), so an address with a pending invitation cannot be invited twice; **resend** sets
   `superseded_at` on the old row and inserts a new one with a new token in one transaction (old link invalid, EC-186, EC-187).
   Daily limit: count of rows `created_at >= now() - 1 day` per account ≤ 50 (P) checked under a per-account **transaction-level**
   advisory lock (`pg_advisory_xact_lock`; session-level locks do not work in Supavisor transaction mode, SEC-071) (EC-190).
6. **Seat limit (RULE-124, EC-189)**: `active memberships + open invitations ≤ account_limit.seat_limit`, checked in the same
   transaction as the insert under `pg_advisory_xact_lock(hashtext('seats:' || account_id))`, so of two invitations for the last seat
   exactly one succeeds. Lowering a limit below use keeps everything and refuses new seats (EC-217).
7. **Accepting** (UC-031): only a login whose global e-mail equals `email_norm` may accept (EC-188, masked address in the refusal); the
   person signs in or signs up first (no account type asked). One transaction: claim the invitation
   (`update … set accepted_at = now() where id = $1 and accepted_at is null and cancelled_at is null and superseded_at is null and
   expires_at > now()`; 0 rows → `410 INVITATION_INVALID`), upsert `app_user`, upsert `membership` (active, role), outbox event
   `membership.changed` (ADR-024), in-app notice to the inviter. Invitations of a `deactivated` or `deleting` account are refused; in a
   `read_only` account they work and the member is read-only too (EC-191).
8. **`ownership_transfer`**: `account_id`, `from_user_id`, `to_user_id` (must be an active admin), `created_at`, `expires_at =
   created_at + 7 days`, `accepted_at`, `cancelled_at`, `cancel_reason` (`declined`, `expired`, `admin_left`, `owner_cancelled`);
   partial unique `(account_id) where accepted_at is null and cancelled_at is null`. Started with password + code re-authentication
   (API-007, RULE-089); accepting swaps roles in one transaction (`from` → admin, `to` → owner) under the one-owner constraint; leaving
   or removal of the target cancels it (trigger), and `maintenance.hourly` cancels expired ones and tells the owner (EC-194).
9. **Upgrade (RULE-111, EC-196, EC-197)**: one transaction in the region: `type = 'organization'`, `name` set, `state = 'read_only'`,
   `upgraded_at`; all data, settings, AI connection, Telegram link and region stay; scheduled work pauses through the read-only state;
   global index updated (`account_type = 'organization'`), so the user may create a new empty individual account. Cannot be undone (P).
10. **`account_limit`** (1:1 with `account`): `seat_limit`, `storage_quota_bytes`, `active_task_limit`, `enabled_agent_limit`, with
    defaults per type from `platform.limit_default` (pilot: organization 5 seats, individual 1; 5 GB; 20; 100). The existing RULE-067
    (20 agents) and RULE-026 (20 tasks) deferred triggers read the account's limit instead of the constant.
11. **Account switch and stale tabs (RULE-105, EC-184)**: the session holds `active_account_id` (ADR-025); every regional request
    sends `X-Account-Id` (the account the screen was rendered for); a mismatch answers `409 ACCOUNT_SWITCHED`. The account menu lists
    name, type, region and role; two organizations with the same name are told apart by region and role (EC-223).

## Consequences

- Positive: one unit for data, region, state, limits and (Wave D) billing; upgrade is a column change; the database enforces "one
  owner", "individual = one user", "once per organization", seat limits and single-use invitations.
- Negative / trade-offs: `app_user.account_id` and `role` disappear, so C1 rewrites every query that used them; the one-individual
  rule needs a global check (saga) because accounts live in two regions (CR-020 rev 3: EU only, so one database checks it; ADR-037).
- Follow-ups: C1 builds `account` columns, `membership`, `account_limit` and the `app_user` change with the account-1 migration
  (ADR-036); C2 builds invitations, transfer and upgrade; the two-account harness (ADR-022) gains organization cases (owner, admin,
  member, removed member).

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**).

- **One region:** tables live in the one EU database; `account.region` stays with `check (region in ('eu'))` (ADR-037). "One individual
  account per login" (RULE-100, EC-171) is enforced by a **unique partial index on `membership`**: `(user_id) where account_type =
  'individual' and state = 'active'` (`account_type` denormalised on `membership`, kept by trigger), in the same transaction that creates
  the account; the global index and the saga are not built.
- **Limits from plans (ADR-040):** `platform.limit_default` is replaced by plan settings; `account_limit` columns become nullable
  per-account overrides; seat and invitation checks use `app.account_entitlements()`. **Invitations need a live subscription** and follow
  the plan's `invitations_per_day` (SEC-074, replaces the fixed 50 per day for unactivated organizations).
- **Upgrade (§9):** the individual account's subscription is cancelled; the organization waits for activation and a plan (ADR-040 §4).
- **Account menu (§11):** read from `app.my_accounts()` (ADR-037 §4); two organizations with the same name are told apart by role and the
  creation date (no region).
