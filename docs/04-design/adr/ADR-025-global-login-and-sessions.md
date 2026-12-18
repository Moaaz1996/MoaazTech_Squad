# ADR-025 — Global login record, sessions across regions and the account switch

| Field | Value |
|---|---|
| Status | **Superseded by [ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md)** (CR-020 revision 3, 2026-12-18): owner decisions 1–3 of 2026-12-18: no Google / Microsoft, 30-minute idle for everyone, staff on a separate admin host. The hand-off, regional sessions and regional staff sessions are **deferred with the second region** (ADR-037); this text is kept for that CR, with the security fixes SEC-056 and SEC-063 already in it. Was: **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | RULE-100, RULE-104, RULE-105, RULE-109, RULE-122, RULE-123, RULE-065, RULE-089..RULE-099; FR-121, FR-063; EC-175, EC-184, EC-185, EC-210, EC-211, EC-223; ADR-004 (amended), ADR-022..ADR-024, ADR-026 |

## Context

ADR-004 and its amendments give one owner a server-side session (`ops.user_session`, opaque `__Host-msq_session` cookie, 60-minute
idle, 12-hour maximum, password + code every sign-in, optional authenticator app). Wave C needs: one login for accounts in two
regions (ADR-024), an **active account** per session with a one-action switch (RULE-105), refusal of actions from a stale tab
(EC-184), immediate loss of access on removal or deactivation (RULE-109, RULE-123), and the login record limited to what Q-19 allows.

## Options considered

| Criterion (weight) | A. **Global session + regional session by one-time hand-off** | B. Global session only; every regional request asks the global plane | C. Signed self-contained token (JWT) accepted by regions |
|---|---|---|---|
| Revocation at once (RULE-109, RULE-123) (×3) | 5: regional row revoked by command; global check every 60 s as the safety net | 5 | 2: valid until it expires |
| Latency of every request (×2) | 5: local lookup in the region | 2: a Saudi → EU round trip on every request | 5 |
| Keeps working if the global plane is briefly down (×2) | 4: up to the grace period | 1 | 5 |
| Fits ADR-004 as built (×2) | 5: same opaque-token pattern twice | 4 | 2 |
| **Weighted score** | **4.8** | 3.2 | 3.3 |

## Decision

We will use **Option A**.

### 1. The login record (global, `identity` schema; Q-19 minimal)

- `identity.login`: `user_id` (= Supabase Auth user id), `email`, `email_norm` (unique), `state` (`active` | `deactivated` | `deleting`
  | `deleted`), `totp_enabled` (moved from `app_user`, ADR-004 amendment CR-017 unchanged in meaning), `password_set`, `ui_language`,
  `last_account_id`, `created_at`, `last_sign_in_at`, `deactivated_at`, `delete_requested_at`, `delete_after`.
- `identity.login_method`: `user_id`, `method` (`password` | `google` | `microsoft`), `provider_subject` (Google `sub`; Microsoft
  `tid` + `oid`), `linked_at`, `confirmed_at`; unique `(method, provider_subject)` (ADR-026).
- `identity.membership_index`: `(account_id, user_id)`, `region`, `account_type`, `role`, `state` (`creating` | `active` | `ended`), and
  `identity.account_directory`: `account_id`, `region`, `type`, `state`, `created_at`, (`name`: CR-020 Q-1). Projections (ADR-024 §4).
- Sign-in security tables of ADR-004 (`ops.auth_challenge`, `ops.auth_email_code`, `ops.auth_lockout`, `ops.login_attempt`,
  `ops.reauth_grant`) are **global** and keyed by user, not by account (their `account_id` becomes nullable and is dropped after C2).
  Security activity events (`sign_in`, `mfa_*`, `password_*`, `sign_in_method_linked`) go to a global `identity.login_activity`
  (user id, event, ip hash, user agent, metadata allow-list); account events stay in the regional `activity_log` with `user_id`.

### 2. Two sessions

| Session | Table | Cookie | Created by | Ends |
|---|---|---|---|---|
| **Global** | `ops.user_session` (global, existing) gains `active_account_id`, `kind` (`member` / `staff`) | `__Host-msq_session` on `app.<domain>` (existing) | API-003 (password + code), API-133 (Google/Microsoft), API-131 (sign-up) | sign-out, 60-minute idle (activity of its regional sessions counts), 12 hours after sign-in, password change/reset, login deactivated or deleting |
| **Regional** | `ops.region_session` (each cell): `token_hash`, `global_session_id`, `user_id`, `active_account_id`, `kind`, `staff_claims` (role and permissions, staff only), `created_at` (= the global session's sign-in time, so the 12-hour maximum is shared), `last_activity_at`, `global_checked_at`, `revoked_at` | `__Host-msq_rsession` on `eu.` / `sa.` | API-138 redeeming a one-time hand-off code | the global session ends; idle; 12 hours; membership ended or account no longer accessible for that session; `session.revoke` command |

### 3. The hand-off (switch to another region, or first entry after sign-in)

1. The global plane creates `identity.region_handoff`: `code_hash` (SHA-256 of 32 random bytes), `global_session_id`, `user_id`,
   `account_id`, `region`, `kind`, `expires_at = now() + 60 s`, `used_at`.
2. The browser is sent to `https://<region>.<domain>/auth/handoff` by an auto-submitted **POST form** (the code never appears in a
   URL, a log line or a `Referer`).
3. The regional cell redeems it server-to-server (API-193, signed): global marks it used (`update … where used_at is null and
   expires_at > now()`), checks the global session is valid and the login active, and returns user id, global session id, sign-in time,
   kind and, for staff, the role and permissions. The region checks `account.region = REGION` and the membership (or the staff claims),
   creates `ops.region_session`, sets the cookie and redirects to the account's home page. A code is useful once, for 60 s, only to the
   cell named in it.
4. **Login CSRF guard (SEC-056).** Anyone can get a valid code for **their own** login, so a page on another site could auto-post its
   own code to `/auth/handoff` and sign the victim's browser into the attacker's account (the victim would then type chats or upload
   files into it). The regional endpoint therefore accepts the POST only when `Origin` is exactly `https://app.<domain>` (and, when the
   browser sends it, `Sec-Fetch-Site` is `same-site`); a missing or other `Origin` → `403 CSRF_CHECK_FAILED` and the code is not
   redeemed. A regional session of **another** user on that host is revoked before the new one is created, and the account menu always
   shows the signed-in e-mail.

### 4. Keeping the two sessions in step

- **Revocation pushed:** sign-out, password change or reset, login deactivated, login deleting, or a staff role removed → the global
  plane revokes the global session(s) and sends `session.revoke` (API-197) to every region; the region revokes matching rows at once.
- **Safety net pulled:** each regional request whose `global_checked_at` is older than **60 s (P)** calls API-194 (batched per
  instance) to confirm the global session; if the global plane does not answer, the region keeps serving for a **5-minute grace (P)**
  and then refuses with `503 SERVICE_UNAVAILABLE` (fail closed). **Staff regional sessions get no grace** (SEC-063): when the check
  cannot be made they are refused at once, and the check answer carries the staff row's current role and permissions, which replace the
  claims stored at the hand-off, so a removed or reduced staff member loses the power within 60 s even if the pushed `session.revoke` was
  lost.
- **Idle:** the region touches the global session at most every 5 minutes (P) through API-194, so a user active on `sa.` is not signed
  out of `app.` after 60 minutes.
- **Membership:** decided in the region itself (ADR-022 §3), so removal and leaving end access **at the next request** without any
  global call (RULE-109, EC-185).

### 5. Active account and the switch (RULE-105)

- `GET /me/accounts` (API-135, global) lists the index: name (Q-1), type, region, role, state; plus pending invitations; and the last
  used account. A user with no account sees "Create an account" and their invitations.
- `POST /me/active-account` (API-137, global) with `accountId`: checks the index; same region as the current regional session → the
  region updates `active_account_id` (API-137 forwards a signed command; the page reloads its data, no new sign-in); other region → a
  new hand-off (§3). `identity.login.last_account_id` is updated (RULE-105: last used account opens after sign-in).
- Every regional request carries `X-Account-Id` = the account the screen was rendered for; it must equal the regional session's
  `active_account_id`, else `409 ACCOUNT_SWITCHED` "You switched account in another tab. Reload the page." (EC-184).
- After sign-in the global plane opens the last used account (hand-off) or the picker when there is none.
- The authenticator app is a property of the login, never of an account; switching never asks for a code (RULE-104, Q-14).

### 6. Staff sessions

Platform staff sign in like anyone (RULE-104: the app stays optional for staff). The admin portal on `app.` uses the global session
with `kind = 'staff'` **only after** a staff re-check on every portal request (`platform.staff` row active, ADR-027). Staff pages about
one account open the account's region through a hand-off with `kind = 'staff'` and `account_id`; the regional staff session carries the
role and permissions as signed claims and is limited to the staff routes (`/staff/*`); it cannot call customer routes, and customer
sessions cannot call staff routes (route guard + a separate cookie `__Host-msq_staff`; it keeps `Path=/` because the `__Host-` prefix requires it, so the separation is by cookie name and route guard, not by path). A regional staff session is idle-limited to 30 minutes and lives at most 2 hours (P), shorter than a customer session, and is
revoked when the person's staff row changes (API-182, API-183). A regional staff session is **bound to the one account named in its
hand-off**: a `/staff/*` call for another `accountId` is refused (`403 FORBIDDEN`, audit entry `permission.refused`) (SEC-063).

**Sign-in strength for staff (SEC-054, SEC-055).** Under RULE-103 a Google or Microsoft sign-in asks no further code. Decided in this
design: **API-174 (knowledge access) and API-181 / API-182 (giving staff powers) always need a fresh re-authentication** (password +
code, API-007), like ownership transfer and account deletion. **Proposed to the owner (security review §13, SEC-055, open):** a global
session becomes `kind = 'staff'` only when it was opened with password + e-mailed code (or the authenticator app), or after a fresh
re-authentication, and that staff step-up lasts at most 2 hours (30 minutes idle) like the regional staff session; a Google or
Microsoft session of a staff login opens the customer app as usual, but the admin portal first asks for the re-authentication.

## Consequences

- Positive: one login and one switch across regions; each regional request is checked locally; revocation is pushed at once with a
  60-second safety net; the login record holds only what Q-19 allows; ADR-004's sign-in rules stay unchanged.
- Negative / trade-offs: two session tables and a hand-off to build and test; a global outage longer than the grace period stops the
  regions (accepted: sign-in also needs the global plane).
- Follow-ups: C1 moves `totp_enabled` and the sign-in tables to the `identity` side (same database at step 1); C2 builds the hand-off,
  the switch and the regional session; TC-397..TC-400 and the two-account harness cover stale tabs and removal.
