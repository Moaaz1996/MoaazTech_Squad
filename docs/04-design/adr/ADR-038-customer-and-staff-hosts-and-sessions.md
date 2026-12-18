# ADR-038 — Customer host and separate admin host; separate customer and staff sessions; 30-minute idle sign-out

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020 revision 3, 2026-12-18); accepted when CR-020 is merged. **Supersedes [ADR-025](ADR-025-global-login-and-sessions.md)** for Wave C (the hand-off and regional sessions are deferred with the second region, [ADR-037](ADR-037-eu-region-only-at-launch.md)) |
| Date | 2026-12-18 |
| Deciders | The owner (decisions 1, 2 and 3 of 2026-12-18), solution-architect |
| Related | RULE-065, RULE-066, RULE-089..RULE-091, RULE-100, RULE-104, RULE-105, RULE-109, RULE-115..RULE-117, RULE-122, RULE-123, RULE-130 (new idle and staff-host text in CR-020 rev 3); FR-063, FR-121, FR-132; EC-184, EC-185; SEC-054, SEC-055, SEC-063, SEC-064, SEC-066; ADR-004, ADR-022, ADR-027, ADR-028, ADR-039 |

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
| **Admin host** `ADMIN_HOST` (origin `ADMIN_ORIGIN`) | Staff sign-in and re-authentication (API-198..API-203), the admin portal and every staff endpoint (API-167, API-169..API-192 except API-168, API-204..API-209, API-212, API-213) | Customer pages and endpoints, sign-up, webhooks, the job tick (answer `404`) |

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

- New table `platform.staff_session`: `id`, `token_hash` (SHA-256, unique), `user_id`, `created_at`, `last_activity_at`, `expires_at`
  (= `created_at + 2 hours`), `reauth_at`, `revoked_at`, `ip_hash`, `user_agent`. Cookie **`__Host-msq_staff`**, set only by the admin
  host (HttpOnly, Secure, **SameSite=Strict**, Path=/, no Domain).
- **Staff sign-in only on the admin host:** API-198 (`POST /admin/auth/sign-in`, e-mail + password) → API-199 (`POST /admin/auth/mfa/verify`,
  e-mailed code or, when the app is on, the person's choice of the app code or the e-mailed code). Same login, same password, same
  authenticator app and the **same RULE-066 lockout counter** as the customer sign-in (it is one login, RULE-100). API-198 checks the
  password first; a correct password of a login **without an active `platform.staff` row** gets the same `401 INVALID_CREDENTIALS` as a
  wrong password, no code is e-mailed, it does not count towards the lockout, and a `permission.refused` entry is written to the staff
  audit log. A deactivated or deleting login is refused as on the customer host.
- **The answer never tells who is staff** (SEC-080): on the admin host, a wrong password, an unknown e-mail, a login without an active
  staff row and a deactivated or deleting login all get the same `401 INVALID_CREDENTIALS` (the admin host never answers
  `LOGIN_DEACTIVATED`); every API-198 answer is sent after the same constant minimum time, and the code e-mail for a staff login is queued
  after the answer, so timing does not differ. The `permission.refused` entry for a correct password without a staff row is written at most
  once per login per 15 minutes (with a count), so customers cannot flood the append-only staff audit log with their own passwords.
- **Lifetime:** idle **30 minutes** (owner decision 2), **at most 2 hours** after sign-in; then the person signs in again with password +
  code (D-W1, SEC-055). The admin portal warns 2 minutes before either end. Both limits are checked by the server on every admin request
  as in §2 (SEC-082); a re-authentication (API-201) never moves `expires_at`, so the 2 hours cannot be stretched.
- **Fresh re-authentication** (API-201, password + code, a token valid 5 minutes, bound to the staff session) is still required for the
  most powerful actions: knowledge access (API-174), adding or widening staff powers (API-181, API-182) and publishing a catalogue version
  (API-212) (SEC-054, SEC-065). The customer re-authentication (API-007) is not accepted on the admin host and the staff one is not
  accepted on the customer host (separate tables).
- **Every staff request re-reads** the `platform.staff` row (active, role, permissions); there are no stored claims. Removing or changing
  a staff member (API-182, API-183), deactivating or deleting the login, and a password change or reset **revoke every staff session of
  that login at once**.

### 4. Two sessions for one person

A person who is staff **and** a customer (for example the platform owner, whose own data is account 1, RULE-128) has two independent
sessions: signing in, signing out or timing out on one host never signs in or out on the other. Neither cookie is ever sent to the other
host: both use the `__Host-` prefix, which forbids a `Domain` attribute, so no subdomain can set or read a parent-domain cookie; a lint
rule and a test refuse any `Set-Cookie` with `Domain=`. A password change or reset, deactivating or deleting the login revokes **both**
kinds of session. The staff portal never shows customer content (RULE-116) except the platform owner's knowledge access (ADR-028); a
staff member who wants to use their own customer account goes to the customer host and signs in there.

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
(RULE-104).

## Consequences

- Positive: a stolen or forged customer session can never reach the admin portal; staff power needs password + code at most 2 hours old
  and a separate cookie on its own host; no cross-host code exchange to defend; the 30-minute idle rule is one setting for both tables.
- Negative / trade-offs: staff sign in twice when they also use their own customer account; a second session table; the host guard must
  be right in every environment (tested in e2e for both hosts, including a customer cookie sent to the admin host and the reverse).
- Follow-ups: C1 adds the host guard and `APP_HOST` / `ADMIN_HOST`; C2 the customer session changes (active account, 30 minutes); C3 the
  staff session, API-198..API-203 and the re-read of `platform.staff`; phase 07 re-checks SEC-055, SEC-063, SEC-064, SEC-066.
