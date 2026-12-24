# ADR-027 — Platform staff, permissions, metadata-only staff views and the staff audit log

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged. Amended by CR-020 revision 3d ([ADR-042](ADR-042-separate-staff-identities.md): a staff member is a separate identity with its own id) |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-3, D-10; RULE-115, RULE-116, RULE-117, RULE-120, RULE-123, RULE-124, RULE-129; FR-132..FR-134, FR-139, FR-142; NFR-035, NFR-038; EC-204..EC-206, EC-210, EC-211, EC-217, EC-230; ADR-022, ADR-024, ADR-025, ADR-028 |

## Context

Platform staff (one platform owner, sub-admins with the roles account manager and operations, permissions adjustable) work in an
admin portal separate from customer accounts. They see **account details, members, usage numbers, AI connection status and errors,
never content** (Q-6, RULE-116), with no impersonation. Every staff action, every opening of account details or a member list, and
every refused attempt goes to a **staff audit log** (who, when, account or user, action, before/after, reason), which staff cannot change
or delete, which only the platform owner reads, kept 2 years (P). The platform owner's knowledge access (RULE-130) is ADR-028.

## Options considered

| Criterion (weight) | A. **Separate platform-staff model in the global plane; staff views as metadata-only regional endpoints** | B. Staff as a customer role (`member` of every account) | C. Staff use the database console |
|---|---|---|---|
| Never content (RULE-116) (×3) | 5: staff endpoints return closed metadata schemas; no customer route accepts a staff session | 1: a member sees content | 0 |
| Audit (RULE-117) (×3) | 5 | 3 | 1 |
| Isolation (ADR-022) (×2) | 5: staff never get an account context on customer tables | 1 | 1 |
| **Weighted score** | **5.0** | 1.75 | 0.6 |

## Decision

We will use **Option A**.

### 1. Data (global `platform` schema)

- `platform.staff`: `user_id` (PK, a login), `role` (`platform_owner` | `account_manager` | `operations`), `permissions text[]`,
  `added_by`, `added_at`, `removed_at`.
  - **Exactly one platform owner:** partial unique index `on platform.staff ((true)) where role = 'platform_owner' and removed_at is null`;
    a trigger refuses insert, update or delete that would create, remove, demote or change the platform owner unless `session_user` is
    the migration role **and** the transaction set `msq.platform_owner_change = on`, which only the release migration (ADR-036) and a
    documented runbook script do. The setting alone is no guard: Postgres accepts any two-part setting name from **any** role, so
    `msq_global` could set it with `set_config` (SEC-060). The app roles are members of no other role (catalogue test). No API creates or
    removes the platform owner (EC-206). Every platform-owner-only endpoint (API-174, API-180..API-184) compares the login with
    `PLATFORM_OWNER_STAFF_ID` as well as the role, so a wrong row alone gives no owner power.
  - **Permissions** are a closed list (check constraint): `accounts.view`, `members.view`, `usage.view`, `errors.view`,
    `accounts.state` (activate, read-only, deactivate accounts and logins), `accounts.limits`, `catalogue.manage`. `staff.manage` is
    implicit for the platform owner only and never stored. **There is no permission value for knowledge access**: it is not in the
    list, cannot be stored, and is derived only from `role = 'platform_owner'` (ADR-028). A check constraint also requires
    `permissions = '{}'` for the platform owner (his powers are implicit) and `permissions <@ <closed list>` for sub-admins.
  - Default permissions (P, RULE-115): account manager = `accounts.view`, `members.view`, `usage.view`, `accounts.state`,
    `accounts.limits`; operations = `accounts.view`, `usage.view`, `errors.view`, `catalogue.manage`.
- `platform.staff_audit` (append-only): `id`, `at`, `actor_user_id`, `actor_role`, `action` (closed list, for example
  `account.view`, `members.view`, `usage.view`, `agent_usage.view`, `account.state_change`, `login.state_change`, `limits.change`,
  `staff.add`, `staff.change`, `staff.remove`, `catalogue.*`, `knowledge.access_start`, `knowledge.list`, `knowledge.item_open`,
  `knowledge.file_open`, `content.refused`, `permission.refused`), `outcome` (`done` | `refused`), `region`, `target_account_id`,
  `target_user_id`, `item_ids uuid[]`, `before jsonb` / `after jsonb` (allow-listed metadata keys only: state, limits, role,
  permissions, catalogue version numbers), `reason` (1..500 characters, required for every change and for knowledge access, P),
  `request_id`.
  - Grants: `insert` and `select` only, for the global app role; **no `update` or `delete`** grant to any app role; a trigger also
    refuses every `update`, and every `delete` except of rows older than 2 years (P) made through one `security definer` retention
    function owned by the migration role (the only way to delete; the retention step may execute it, nothing else). A custom setting is
    not used as the guard (SEC-060). NFR-035 test: an update or delete through the app role fails, also after
    `set_config('msq.audit_retention', 'on', true)`, and the retention function never deletes a row younger than 2 years.
  - Only the platform owner reads it (API-184); sub-admins have no read access (RULE-117). Entries hold ids and metadata, no content.

### 2. Where staff work

- **Global portal (`app.<domain>/admin`)**: accounts list from the directory (API-167), login search and login state (API-178,
  API-179), staff management (API-180..API-183, platform owner only), audit log (API-184, platform owner only), Logs page (API-185,
  ADR-033), catalogue (API-187..API-192, ADR-029). Every portal request re-reads `platform.staff` (no cached role).
- **Regional staff pages (`<region>.<domain>/staff`)**, reached by a staff hand-off (API-168, ADR-025 §6): account details (API-169),
  member list (API-170), usage per member and agent (API-171, RULE-129), account state (API-172), limits (API-173). They run with a
  **separate database role `msq_staff`** (login, no `BYPASSRLS`, `STAFF_DATABASE_URL`, used only by `src/modules/staff`) that has
  **no grant on any content table**: it can only `select` from the views of a `staff_view` schema (account summary, member list,
  usage counts per member and agent, storage totals, AI connection status) and call two definer functions (state and limit changes,
  knowledge access of ADR-028). The views are owned by the migration role and expose only metadata columns, so even a bug in staff
  code **cannot read** `message.content`, `kb_item.body`, `document.filename` or a key: the database refuses it. The endpoints return
  **closed metadata schemas** (counts, sizes, dates, names and e-mails of members, AI connection status and provider name; never
  titles, texts, file names or keys). A contract test fails when a staff schema
  gains a field that is not on the allow-list; a marker test seeds content with marker strings and asserts no staff response contains
  them (with NFR-034's marker method).
- **Audit before data:** a regional staff endpoint first writes the audit entry to the global plane (API-196, synchronous, 3 s
  time-out); if that write fails, the endpoint answers `503` and shows nothing (fail closed). Changes write before/after in the same
  call after the change commits; if the audit write of a change fails, the change is still kept and the entry is retried from the
  regional outbox (the change already happened; the audit must not be lost).
- **Refusals are logged**: a staff session calling a route without the permission, any staff attempt on a customer route (impossible by
  separate cookie and route guard, but logged if tried), and any request for content (`content.refused`, EC-204, EC-228).
- **No impersonation**: there is no "act as" route, and a staff session never receives an account context on customer tables
  (ADR-022 §1: staff code uses metadata queries only).
- **Customer-written text is shown inertly (SEC-066).** Organization names, display names, e-mail addresses and (for the platform
  owner, ADR-028) knowledge titles, texts and file names are customer input shown to staff, on the admin portal and on the regional
  host that also serves the customer app. Staff pages render them as text (or the customer app's sanitised Markdown, no raw HTML, no
  `javascript:` links), never as HTML; knowledge files are downloaded from the storage origin with `Content-Disposition: attachment`,
  never rendered in the page; `/staff/*` and `/admin/*` carry the app's strict CSP; the staff cookie is `SameSite=Strict`.

### 3. State and limit changes

API-172 (activate, set read-only, deactivate an account) and API-179 (deactivate/activate a login) need the permission
`accounts.state` and a reason; the login of a person with an active `platform.staff` row can be deactivated or activated only by the
platform owner (`403 FORBIDDEN` for a sub-admin, entry `permission.refused`), so one sub-admin cannot lock out another (SEC-072);
API-173 needs `accounts.limits` and a reason. The region applies account changes (ADR-032), the global
plane applies login changes and pushes `login.deactivated` to every region (ADR-025 §4). The account owner (or the person) gets an
e-mail (P) and, for activation, an in-app notice (RULE-120).

## Consequences

- Positive: staff power is limited by a closed permission list; "never content" is enforced by closed schemas, separate routes and
  tests; the audit log is append-only in the database itself.
- Negative / trade-offs: staff screens about one account need a hand-off to its region; audit writes are synchronous for views
  (a global outage blocks staff views, not customers).
- Follow-ups: C3 builds the portal, staff, audit, regional staff pages and usage per member and agent; the platform owner's own
  knowledge access is ADR-028.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**).

- **Where staff work:** the whole staff portal, including the account pages that §2 put on regional hosts (API-169..API-177), is served
  on the **admin host** only ([ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md) §1). There is no staff hand-off (API-168 is
  deferred with the second region) and no regional staff session: staff pages run as `msq_staff` on the admin host against the
  `staff_view` views, and the "audit before data" rule writes the entry to `platform.staff_audit` in the **same database** before the view
  is read (no API-196 call; still fail closed: if the insert fails, nothing is shown).
- **Staff sign-in and sessions:** password + code on the admin host, idle 30 minutes, at most 2 hours, re-read of `platform.staff` on
  every request, every staff session revoked when the staff row changes (ADR-038 §3). This resolves SEC-055 (no portal access without a
  code), SEC-063 (no stored claims) and the separate-host part of SEC-066.
- **Catalogue publishing (D-W2, owner decision 4):** a sub-admin with `catalogue.manage` creates and edits **drafts** only; only the platform
  owner publishes (API-212, fresh re-authentication) or rejects (API-213); the owner gets an e-mail when a draft is submitted, the author
  when it is published or rejected ([ADR-029](ADR-029-agent-catalogue.md) amendment). This resolves SEC-065.
- **Plans (ADR-040):** plan settings (API-204..API-206) are platform-owner only; giving an account a plan (API-207) and search packs
  (API-208) need `accounts.limits`; activation (API-172) starts the trial. Limits on what a sub-admin may give (internal plans, plans
  without end, trial restarts, large packs and search overrides are platform owner only) are in ADR-040 §4 (SEC-079). New audit actions: `plan.create`, `plan.change`,
  `subscription.change`, `search_pack.grant`, `catalogue.submit`, `catalogue.publish`, `catalogue.reject`, `staff.sign_in`.

## Amendment (CR-020 revision 3b, 2026-12-18, proposed): staff authenticator app and add-ons

Status unchanged (**Proposed**). Owner answers of 2026-12-18 (20:54 UTC):

- **Staff sign-in (D-R2, SEC-086):** staff sign in and re-authenticate on the admin host with the password and the **authenticator app
  code only**. Adding a sub-admin (API-181) no longer needs an existing login: it e-mails a **one-time set-up link** (24 hours (P), single
  use; table `platform.staff_invitation`); the person sets a new password, confirms it with a one-time e-mailed code (first set-up only) and
  must enrol the authenticator app before any admin action. The `platform.staff` row is created at set-up with `app_enrolled_at`, set when
  the app is enrolled; until then only the enrolment endpoints work. A sub-admin who loses the app is reset by the platform owner (API-218,
  re-authentication, reason, forces re-enrolment). Details: [ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md) §3a. The platform
  owner's own recovery (backup codes) is open question Q-10. New audit actions: `staff.invite`, `staff.setup_done`, `staff.app_enrolled`,
  `staff.app_reset`.
- **Backup codes (revision 3c, owner answer to Q-10 of 2026-12-18 22:29 UTC, RULE-136):** every login that uses the authenticator app,
  staff included, gets 10 one-time backup codes (ADR-004 amendment CR-020 revision 3c, ADR-038 §3a). The platform owner's lost app is
  recovered with a backup code and a self-service app replacement; the migration-role runbook step is the last resort only. New audit
  actions: `staff.backup_code_used` (a staff login used a code on either host; revision 3d: only staff codes on the admin host), `staff.backup_codes_created`, `staff.app_replaced`.
- **Add-ons (Q-8):** search packs become **add-ons** of type `searches` or `tasks` (API-208, [ADR-041](ADR-041-web-search-modes-and-limits.md)
  §3, [ADR-040](ADR-040-plans-and-trials.md) §5); staff with `accounts.limits` set the size and the price; the audit action
  `search_pack.grant` is renamed `addon.grant`.

## Amendment (CR-020 revision 3d, 2026-12-18, proposed): staff are separate identities

Status unchanged (**Proposed**). Owner decision of 2026-12-18 22:44 UTC: staff and customer accounts are fully separate identities, also
for the same e-mail ([ADR-042](ADR-042-separate-staff-identities.md), RULE-137).

- **§1 Data:** `platform.staff` is keyed by its **own `id`** (the staff id), not by a login's `user_id`; it gains `email_norm` (unique among
  staff, never compared with `identity.login`) and `state`; credentials are in `platform.staff_credential`, `platform.staff_totp_factor`,
  `platform.staff_backup_code` and `platform.staff_lockout` (data-model §2.12.2). `staff_audit.actor_user_id` becomes `actor_staff_id`;
  `target_user_id` stays for customer-login targets and `target_staff_id` is added for staff targets. The environment value
  `PLATFORM_OWNER_USER_ID` becomes **`PLATFORM_OWNER_STAFF_ID`** (the same "role **and** configured id" check).
- **§3 State changes:** API-179 deactivates or activates **customer logins only**; it never affects a staff identity, so the rule that "the
  login of a person with an active `platform.staff` row can be deactivated or activated only by the platform owner" is no longer needed for
  SEC-072: one sub-admin still cannot lock out another, because removing or changing staff (API-182, API-183) and resetting a staff app
  (API-218) stay platform-owner only.
- **Audit actions:** new `staff.password_changed` (API-223) and `staff.password_reset` (API-225); `staff.backup_code_used` is written only
  for a staff backup code on the admin host; the `permission.refused` entry for "a correct customer password on the admin host" is no
  longer written (a customer password is never checked there). Staff security events go only to the staff audit log, never to
  `identity.login_activity`.

## Amendment (CR-022, 2026-12-24, proposed)

Staff also see totals of the whole platform on the dashboard, and totals of customers' AI connections, both by permission and without content ([ADR-043](ADR-043-full-admin-portal.md) §2, §3).

## Amendment (CR-023, 2026-12-24, proposed)

The closed list of permissions gets `accounts.agents` ("Swap customers' agents", RULE-146). It is in no default role (P). New audit action `account.agent_swap` ([ADR-044](ADR-044-agents-per-plan-and-expertise.md) §2).
