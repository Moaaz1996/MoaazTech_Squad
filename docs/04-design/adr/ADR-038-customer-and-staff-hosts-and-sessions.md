# ADR-038 — Customer host and separate admin host; separate customer and staff sessions; 30-minute idle sign-out

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020 revision 3, 2026-12-18); accepted when CR-020 is merged. **Supersedes [ADR-025](ADR-025-global-login-and-sessions.md)** for Wave C (the hand-off and regional sessions are deferred with the second region, [ADR-037](ADR-037-eu-region-only-at-launch.md)) |
| Date | 2026-12-18 |
| Deciders | The owner (decisions 1, 2 and 3 of 2026-12-18; decision D-R2 of 2026-12-18 20:54 UTC, revision 3b; answer to Q-10 of 2026-12-18 22:29 UTC, revision 3c; decisions of 2026-12-18 22:44 UTC, revision 3d: separate staff identities, [ADR-042](ADR-042-separate-staff-identities.md)), solution-architect |
| Related | RULE-065, RULE-066, RULE-089..RULE-091, RULE-100, RULE-104, RULE-105, RULE-109, RULE-115..RULE-117, RULE-122, RULE-123, RULE-130 (new idle and staff-host text in CR-020 rev 3), RULE-134 (staff authenticator app, rev 3b), RULE-136 (backup codes, rev 3c), RULE-137 (separate staff identities, rev 3d); FR-063, FR-121, FR-132, FR-148, FR-150, FR-151; EC-184, EC-185, EC-240..EC-242, EC-244..EC-251; SEC-054, SEC-055, SEC-063, SEC-064, SEC-066, SEC-086; ADR-004, ADR-022, ADR-027, ADR-028, ADR-039, ADR-042 |

## Context

Owner decisions of 2026-12-18:

1. **No Google / Microsoft sign-in at launch.** Sign-in is e-mail + password, then a code: the e-mailed code is always available; the
   authenticator app is optional; when it is on, the person chooses at each sign-in between the app code and the e-mailed code (the
   CR-017 behaviour, unchanged).
2. **Idle sign-out after 30 minutes of inactivity, for everyone** (customers and staff). Today ADR-004 / RULE-065 say 60 minutes.
3. **A separate admin login address.** The platform owner and sub-admins sign in on a separate host (for example
   `admin.<product>.<domain>`); customers use the customer host. Staff sessions and cookies are fully separate: host-only `__Host-` cookies,
   no shared parent-domain cookie. A staff member's e-mail may also be a customer login, an organization member or an organization owner;
   the two sessions stay separate. Staff re-authenticate with password + code every 2 hours (the D-W1 recommendation, SEC-055).

## Options considered

| Criterion (weight) | A. **Two hosts, two session tables, two host-only cookies; staff sign-in only on the admin host** | B. One host; a staff "step-up" flag on the customer session (D-W1 as first proposed) | C. Separate admin application and database |
|---|---|---|---|
| Owner decision 3 (×3) | 5 | 1: one host | 5 |
| Customer script cannot reach staff power (SEC-066) (×3) | 5: the staff cookie never sits on an origin that renders customer pages | 2: inert rendering and CSP only | 5 |
| Build effort (×2) | 4: host guard and one more session table | 5 | 1: a second app and data sync |
| Staff see the same data model (×1) | 5 | 5 | 2 |
| **Weighted score** | **4.8** | 2.8 | 3.7 |

## Decision

We will use **Option A**. One deployment serves both hosts ([ADR-037](ADR-037-eu-region-only-at-launch.md) §2).

### 1. Hosts and the host guard

| Host (configured, never hard-coded) | Serves | Never serves |
|---|---|---|
| **Customer host** `APP_HOST` (origin `APP_ORIGIN`) | Sign-in, sign-up, password reset, the customer app and every customer endpoint (API-001..API-129, API-130, API-131, API-135..API-137, API-139, API-140, API-144..API-166, API-210, API-211), Telegram and e-mail webhooks, the job tick | Any `/admin/*` page or endpoint (answers `404`) |
| **Admin host** `ADMIN_HOST` (origin `ADMIN_ORIGIN`) | Staff sign-in and re-authentication (API-198..API-203), staff set-up and app enrolment (API-214..API-217, revision 3b), staff backup codes (API-221, API-222, revision 3c), staff password change and reset (API-223..API-225, revision 3d), the admin portal and every staff endpoint (API-167, API-169..API-192 except API-168, API-204..API-209, API-212, API-213, API-218) | Customer pages and endpoints, sign-up, webhooks, the job tick (answer `404`) |

The domain is a parent domain at Cloudflare with product subdomains (DNS and TLS at Cloudflare, owner decision 8); `APP_HOST`,
`ADMIN_HOST` and their origins are environment variables, checked at start-up (they must differ, both `https`). Middleware compares the
request `Host` with the two configured hosts **before routing** and refuses anything else with `404` (also Vercel preview hosts in
production). Both hosts send the strict CSP of §8.11 with `frame-ancestors 'none'`; no endpoint on either host sends CORS headers.

### 2. Customer sessions (customer host)

- Table `ops.user_session` (existing; ADR-004 amendments CR-005, CR-007, CR-017) gains `active_account_id`. Cookie `__Host-msq_session`
  (HttpOnly, Secure, SameSite=Lax, Path=/, no Domain; opaque token, only its SHA-256 stored).
- Sign-in: API-002 (password) → API-003 (e-mailed code, or app code when the app is on and the person chooses it), the CR-017 rules
  unchanged (RULE-089..RULE-091, lockout RULE-066).
- **Idle: 30 minutes** without activity (owner decision 2; was 60 minutes, P); maximum **12 hours** after sign-in (unchanged). Activity =
  an authenticated request from the person (page or API call made by the user; background polling and Realtime heart-beats do **not**
  count, so an open tab nobody uses ends after 30 minutes). The web app shows a warning 2 minutes before the end with "Stay signed in"
  (one authenticated request). Telegram links are not sessions and are not affected.
- **Idle and maximum are enforced by the server** (SEC-082): every request, background ones included, is refused with
  `401 SESSION_IDLE_TIMEOUT` once `last_activity_at + 30 minutes` has passed (and `401 UNAUTHENTICATED` after the maximum). Which requests
  count as activity is decided **by the server from a closed list of routes** (polling and status routes, API-203, the Realtime token
  refresh, never update `last_activity_at`); no client header can make a request count or not count. The Realtime token (API-044) is issued
  only to a session that is not idle and expires at the earliest of its normal 10 minutes, the session's idle deadline and its maximum, so
  an open live-update channel ends with the session. A reply that is already being generated is still saved (EC-239).
- **Active account** (RULE-105): after sign-in the last used account opens (`identity.login.last_account_id`), or the picker. API-137
  checks the membership with `app.my_accounts()` and sets `active_account_id`; no page reload of the session is needed. Every customer
  request carries `X-Account-Id` = the account the screen was rendered for; another value → `409 ACCOUNT_SWITCHED` (EC-184). Membership
  and account state are decided by the database at each request (ADR-022 §3), so removal ends access at the next request (RULE-109).

### 3. Staff sessions (admin host)

- New table `platform.staff_session`: `id`, `token_hash` (SHA-256, unique), `staff_id` (revision 3d; was `user_id`), `created_at`, `last_activity_at`, `expires_at`
  (= `created_at + 2 hours`), `reauth_at`, `revoked_at`, `ip_hash`, `user_agent`. Cookie **`__Host-msq_staff`**, set only by the admin
  host (HttpOnly, Secure, **SameSite=Strict**, Path=/, no Domain).
- **Staff sign-in only on the admin host:** API-198 (`POST /admin/auth/sign-in`, e-mail + password) → API-199 (`POST /admin/auth/mfa/verify`,
  **authenticator app code only**; revision 3b, owner decision D-R2: there is **no e-mailed code for staff sign-in**, §3a; revision 3c: or one of the staff member's **backup codes**, §3a).
  **Revision 3d ([ADR-042](ADR-042-separate-staff-identities.md), owner decision of 2026-12-18 22:44 UTC):** the staff sign-in uses a
  **separate staff identity** (`platform.staff`, own id, own password hash, own TOTP secret, own backup codes and own lockout counter in the
  `platform` schema), never the customer login and never Supabase Auth. The same e-mail may also be a customer login; the two share
  nothing. API-198 checks the password against `platform.staff_credential` only; an unknown e-mail, a removed staff member and a wrong
  password all get `401 INVALID_CREDENTIALS`. A customer password never works here, so the revision 3 rules about "a correct password of a
  login without a staff row" (no lockout count, `permission.refused` entry) are no longer needed. A deactivated or deleting customer login
  has no effect on the admin host.
- **The answer never tells who is staff** (SEC-080): on the admin host, a wrong password, an unknown e-mail and a removed staff member all
  get the same `401 INVALID_CREDENTIALS` (the admin host never answers `LOGIN_DEACTIVATED`); for an unknown e-mail the server still runs one
  password hash, and every API-198 answer is sent after the same constant minimum time, so timing does not differ (no e-mail is sent at
  staff sign-in). The staff lockout counter is keyed by the e-mail, not by the staff row, so an unknown e-mail locks exactly like a known
  one (ADR-042 §4). A staff member whose authenticator app is not enrolled gets `403 AUTHENTICATOR_APP_REQUIRED` ("ask the platform owner
  for a new set-up link", §3a); this tells only a holder of the correct staff password that the e-mail is staff, which §14.3 of the
  security review accepts.
- **Lifetime:** idle **30 minutes** (owner decision 2), **at most 2 hours** after sign-in; then the person signs in again with password +
  code (D-W1, SEC-055). The admin portal warns 2 minutes before either end. Both limits are checked by the server on every admin request
  as in §2 (SEC-082); a re-authentication (API-201) never moves `expires_at`, so the 2 hours cannot be stretched.
- **Fresh re-authentication** (API-201, password + **authenticator app code** (revision 3b) or a backup code (revision 3c), a token valid 5 minutes, bound to the staff session) is still required for the
  most powerful actions: knowledge access (API-174), adding or widening staff powers (API-181, API-182) and publishing a catalogue version
  (API-212) (SEC-054, SEC-065). The customer re-authentication (API-007) is not accepted on the admin host and the staff one is not
  accepted on the customer host (separate tables).
- **Every staff request re-reads** the `platform.staff` row (active, role, permissions); there are no stored claims. Removing or changing
  a staff member (API-182, API-183), an app reset (API-218) and a **staff** password change or reset (API-223, API-225, revision 3d)
  **revoke every staff session of that staff member at once** (a change of one's own password keeps the current session). A customer
  password change or reset, or deactivating or deleting a customer login, never touches staff sessions (revision 3d).

### 3a. Staff authenticator app, onboarding and recovery (revision 3b, owner decision D-R2, SEC-086)

The owner decided on 2026-12-18 (D-R2, "yes, stronger") that on the admin host **staff sign in and re-authenticate with the password and
the authenticator app code only**; the e-mailed code is never accepted for staff sign-in or staff re-authentication. The customer host
is unchanged (RULE-089..RULE-091, RULE-104: the app stays optional for customers, and a staff member signing in to their own customer
account there may still use the e-mailed code). RULE-134.

**Onboarding of a new staff member** (platform owner only, API-181):

1. The platform owner adds the person by e-mail and role (API-181, fresh re-authentication). The server creates a
   `platform.staff_invitation` (purpose `invitation`) and e-mails a **one-time set-up link** to that address: `https://ADMIN_HOST/setup/<token>`,
   a 256-bit random token stored only as its SHA-256, **valid 24 hours (P)**, **single use**; a new link for the same person supersedes the
   old one. The set-up page sends `Referrer-Policy: no-referrer` and its path is redacted in request logs (as SEC-077 b). An invalid,
   expired, used or superseded link → `410 INVITATION_INVALID` ("This link is no longer valid. Ask the platform owner for a new one",
   EC-240).
2. The link opens the set-up page directly at **new password + confirm new password** (API-214). The password follows RULE-097 / RULE-098
   (same checks as API-128). The link is consumed at this step; the server keeps only a keyed hash of the new password (as API-122) and
   e-mails a **one-time code** (`staff_setup`, RULE-090 limits; resend with API-200). This e-mailed code confirms **this first set-up only**.
3. The code (API-215, with the new password sent again) confirms the set-up: the password is set with the identity provider's admin
   update ~~(a new login and Supabase user are created when the address has no login; when it already has a customer login, its password is
   replaced as a password reset would, every session of the login ends and the "password changed" alert is sent, RULE-100) (P)~~
   **revision 3d:** the staff password is stored as an Argon2id hash in `platform.staff_credential` (ADR-042 §2); no Supabase user is
   created or changed and a customer login with the same e-mail is not touched (its password, app, codes and sessions stay); the
   `platform.staff` row is created (or kept, for a re-enrolment) with `app_enrolled_at = null`, and an **enrolment-only staff session**
   starts (`platform.staff_session.enrolment_only = true`, at most 30 minutes (P)).
4. **No portal access until the app is enrolled:** an enrolment-only session may call only API-216, API-217, API-202 and API-203; every
   other admin endpoint answers `403 AUTHENTICATOR_APP_REQUIRED`. API-216 starts the identity provider's TOTP enrolment (QR code, as
   API-118; revision 3d: our own TOTP factor with a **new random secret**, sealed with the keyring, ADR-042 §3); API-217 confirms it with
   the first app code (as API-119), sets `platform.staff.app_enrolled_at`, ends the enrolment-only session and starts a normal staff
   session (idle 30 minutes, at most 2 hours from now). ~~When the login already has a verified app (a customer who switched it on), API-217
   confirms that app with a current code instead of a new QR code.~~ Revision 3d: removed; every staff enrolment shows a new QR code (a
   customer app is never reused for staff).
5. If the person leaves before enrolling, the staff identity has a password but no staff access: API-198 answers `403 AUTHENTICATOR_APP_REQUIRED`
   and the platform owner sends a new set-up link (EC-241). A password alone never opens an admin session.

**Keeping the app** (EC-242): ~~for a login with an active `platform.staff` row, the customer host refuses to switch the app off (API-117 →
`403 AUTHENTICATOR_APP_REQUIRED`, …)~~ **Revision 3d:** withdrawn. The customer login is a separate identity, so its switch-off (API-117)
never touches the staff app; a staff member cannot switch the **staff** app off at all (there is no staff switch-off endpoint), and a staff
password reset needs the app or a staff backup code (ADR-042 §5), so a stolen mailbox alone still cannot open the admin host.

**Recovery of a sub-admin who lost the app** (API-218, platform owner only, fresh re-authentication, reason): every TOTP factor of the
staff member is deleted (`platform.staff_totp_factor`, revision 3d: the secret is gone), `app_enrolled_at` is cleared, every staff session is revoked, and a new
set-up link (purpose `reenrol`) is e-mailed; the person goes through steps 2..4 again (new password, e-mailed code, new app) (P: a new
password at re-enrolment, because a lost phone may also hold the password). Staff audit `staff.app_reset` with the reason; the
sub-admin is told by e-mail. A sub-admin cannot reset another staff member's app, and nobody can reset the platform owner's app through
the API.

**A new secret every time (revision 3d, owner decision of 2026-12-18 22:44 UTC).** Every staff enrolment (first set-up, re-enrolment after
API-218, the last-resort runbook, or a replacement) creates a **new random TOTP secret** and shows a new QR code, and gives a new staff
backup-code set; a reset deletes the old factor rows and codes, so the old authenticator entry and the old codes stop working. Nothing
confirms an existing app without a new QR code. Staff cannot switch their app off. The customer side does the same (ADR-004 amendment
revision 3d).

**Staff password change and reset (revision 3d, P).** A staff member changes the staff password on the admin host (API-223, fresh API-201
re-authentication) and resets a forgotten one with API-224 (e-mailed `staff_reset` code, same answer for every e-mail) and API-225 (the
e-mailed code **plus** the authenticator app code or a staff backup code, new password + confirm). Both change only the staff credential
and end staff sessions only; details in [ADR-042](ADR-042-separate-staff-identities.md) §5. Without the app and without a backup code,
the platform owner resets the sub-admin (API-218).

**Backup codes (revision 3c, owner answer to Q-10 of 2026-12-18 22:29 UTC; RULE-136).** Backup codes apply to **every** login that uses
the authenticator app, staff included (revision 3d: staff codes are a separate set in `platform.staff_backup_code`, never shared with
a customer login of the same e-mail, ADR-042 §3); the shared rules (format, keyed hash, single use, new set, alert e-mail, deletion) are in
[ADR-004](ADR-004-auth.md), amendment CR-020 revision 3c. On the admin host:

- API-217 shows **10 backup codes once** whenever it confirms an app (first enrolment, re-enrolment after a reset, or a replacement); the old
  staff set is replaced (revision 3d: customer codes of the same e-mail are a different set and are never touched).
- API-199 (sign-in) and API-201 (re-authentication) accept `method: backup_code` instead of `totp`; the e-mailed code stays refused. A staff
  session opened with a backup code is a normal session; the portal shows "You signed in with a backup code; <n> left" with links to replace
  the app and to make new codes (P).
- API-221 shows how many codes are left; API-222 makes a new set (fresh API-201 re-authentication, 5 minutes). Staff codes are made only here
  (revision 3d: the customer host makes only customer codes).
- Every use (revision 3d: only on the admin host, the only place a staff code works) writes `staff.backup_code_used` to the staff audit log (the platform owner sees it) besides the alert e-mail.
- **Replacing one's own app (P):** in a normal staff session with a fresh re-authentication (`X-Reauth-Token` from API-201, which may itself
  use a backup code), API-216 starts a new factor while the old one stays, and API-217 with that `factorId` verifies it, removes every other
  staff factor, makes a new set of codes, and writes `staff.app_replaced`; an alert e-mail goes to the person. An abandoned replacement
  leaves the old app and codes working (the unverified factor is removed after 10 minutes or at the next start). This works for every staff
  member; the platform owner's reset of a sub-admin (API-218) stays for a sub-admin who has neither the app nor a code.
- API-218 deletes the sub-admin's backup codes with the factors.

**The platform owner's own lost app (EC-244, decided).** He signs in with his password and a **backup code** (API-198, API-199), re-authenticates
with password + another backup code (API-201) and replaces his app (API-216, API-217); this is the normal path. The documented runbook step
run by the owner himself with the migration role (as the platform owner change of ADR-027 §1), which clears his staff factor and staff codes and issues
a `reenrol` link, stays only as the **last resort** when both the app and every backup code are lost.

**At release** (ADR-036 M5): the platform owner's staff row is created by the migration ~~; if his login has no verified app, the runbook issues a
`reenrol` set-up link for him~~ (revision 3d: with his e-mail, no password and no app; the runbook always issues a `reenrol` set-up link for
him, so he sets a **staff** password, enrols a new staff app and gets his first staff backup codes before any admin action). Customer logins
that turned the app on before revision 3c make their first set from the security page.

### 4. Two identities and two sessions for one person

A person who is staff **and** a customer (for example the platform owner, whose own data is account 1, RULE-128) has **two separate
identities** (revision 3d, [ADR-042](ADR-042-separate-staff-identities.md), RULE-137): a customer login (Supabase Auth, customer host) and a
staff identity (`platform.staff`, admin host), each with its own password, authenticator app, backup codes, lockout counter, password
reset and sessions. Signing in, signing out, timing out, being locked, changing or resetting the password on one host never does anything on
the other. Neither cookie is ever sent to the other host: both use the `__Host-` prefix, which forbids a `Domain` attribute, so no subdomain
can set or read a parent-domain cookie; a lint rule and a test refuse any `Set-Cookie` with `Domain=`. Deactivating or deleting a customer
login ends only customer sessions; removing a staff member ends only staff sessions. The staff portal never shows customer content
(RULE-116) except the platform owner's knowledge access (ADR-028); a staff member who wants to use their own customer account goes to the
customer host and signs in there with the customer password.

### 5. Request forgery between the two hosts

The customer host and the admin host are **same-site** (same registrable domain), so `SameSite=Strict` alone does not stop a request from
a page on the customer host to the admin host. Therefore every admin-host endpoint refuses a request unless `Sec-Fetch-Site` is
`same-origin` (when the browser sends it) **and**, for every method other than `GET`, `Origin` equals `ADMIN_ORIGIN` exactly
(`403 CSRF_CHECK_FAILED`); the customer host applies the same rule with `APP_ORIGIN` (the existing CSRF guard, now host-aware). With no
CORS headers, a script on the customer host can neither send a staff request with the staff cookie that passes these checks nor read an
answer (SEC-066).

Precise rule and the other same-site hosts (SEC-081):

- **API calls** (every admin endpoint that is not a page navigation): `Sec-Fetch-Site` must be `same-origin` when the browser sends it,
  whatever the method; methods other than `GET` also need `Origin` = `ADMIN_ORIGIN`. **Page navigations** (`GET` with
  `Sec-Fetch-Mode: navigate`, for example a bookmark or the link in the "draft submitted" e-mail) are allowed from anywhere; no `GET`
  changes state on either host. The customer host applies the same rule with `APP_ORIGIN`.
- **Cookie tossing:** any host under the parent domain can set a cookie with `Domain=<parent>` that the admin host receives. The admin host
  therefore reads **only `__Host-` cookies** (which no other host can set) and ignores every other cookie; any CSRF or preference cookie it
  ever needs is `__Host-` too. The same applies to the customer host.
- **Every host under the parent domain is same-site** with both hosts. **Staging uses a separate registrable domain** (not a subdomain of
  the production parent domain), so code deployed to staging on every merge is never same-site with production. No other product, no
  host that serves customer files or user content (the storage stays on the R2 S3 endpoint with signed URLs, never a custom domain under
  the parent) and no wildcard DNS record is added under the parent domain without a security review; C1 adds a check for dangling DNS
  records, and HSTS with `includeSubDomains` on the parent domain once every subdomain serves HTTPS.

### 6. Sign-in methods

E-mail + password + code only. Google and Microsoft sign-in (ADR-026 §2, API-132..API-134, API-141..API-143) are **deferred, not in Wave
C** ([ADR-039](ADR-039-sign-up-email-and-password-only.md)). The authenticator app belongs to the login, never to an account or a host
(RULE-104); revision 3d: a staff identity has its own staff app (ADR-042 §3).

## Consequences

- Positive: a stolen or forged customer session can never reach the admin portal; staff power needs password + code at most 2 hours old
  and a separate cookie on its own host; no cross-host code exchange to defend; the 30-minute idle rule is one setting for both tables.
- Negative / trade-offs: staff sign in twice when they also use their own customer account; a second session table; the host guard must
  be right in every environment (tested in e2e for both hosts, including a customer cookie sent to the admin host and the reverse).
- Follow-ups: C1 adds the host guard and `APP_HOST` / `ADMIN_HOST`; C2 the customer session changes (active account, 30 minutes); C3 the
  staff identity and credential store (ADR-042), the staff session, API-198..API-203, staff password change and reset (API-223..API-225, revision 3d), the staff set-up, app enrolment and reset (API-214..API-218, §3a), backup codes (API-221, API-222, revision 3c) and the re-read of `platform.staff`; phase 07 re-checks SEC-055, SEC-063, SEC-064, SEC-066.
