# ADR-004 — Authentication: Supabase Auth (password + TOTP) behind our own sign-in API

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-007 (2026-11-28), see the amendments at the end |
| Deciders | The owner, solution-architect |
| Related | FR-063, FR-067, RULE-065, RULE-066, BR-020, NFR-004, ADR-002; CR-007: FR-043, FR-064, RULE-042, RULE-063, API-098, API-102, API-103 |

## Context
Single owner account, no sign-up page (BR-020), password + second factor (RULE-065), lockout after 5 failures in 15 minutes
with an email (RULE-066), idle timeout 60 minutes (RULE-065), re-authentication before "Delete everything" (RULE-062),
security activity log (FR-067), OWASP ASVS L2 (NFR-004). v2 adds customer and organisation accounts.

## Options considered
| Criterion (weight) | Supabase Auth + own endpoint | Auth.js + own tables + TOTP lib | Hosted IdP (Clerk/Auth0/Entra) |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 4 | 5 |
| Cost at launch / at scale (×2) | 5 | 5 | 3 |
| Time to market (×2) | 5 | 3 | 4 |
| Team skills / hiring (×2) | 4 | 4 | 4 |
| Security & compliance (×3) | 4 | 4 | 4 |
| Lock-in / portability (×1) | 3 | 5 | 2 |
| Ecosystem & maturity (×1) | 5 | 4 | 5 |
| **Weighted score** (max 70) | **63** | **57** | **56** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will use **Supabase Auth** (email + password, **TOTP MFA required**, sign-ups disabled; the owner is created by a one-time
seed script). The browser signs in through **our** endpoints (`API-002`, `API-003`), which:
- check the lockout table before calling Supabase (5 failures / 15 min → locked 15 min, owner emailed, RULE-066);
- require AAL2 (password + TOTP) before issuing the session; store the session in **HttpOnly, Secure, SameSite=Lax cookies**;
- track `last_activity_at` per session and reject requests after 60 idle minutes (RULE-065), revoking the refresh token;
- write `activity_log` entries (FR-067) without content.
State-changing requests must send the `X-Requested-With: msq` header and a matching `Origin` (CSRF defence). Sensitive actions
(delete everything, add/remove AI keys, unlink channels) need a fresh re-authentication (`API-007`, valid 5 minutes).

## Consequences
- Positive:
- MFA and secure password storage are provided and maintained; v2 customer sign-up is a configuration change.
- All rules are enforced in one server-side place and are testable.
- Negative / trade-offs:
- Custom lockout and idle logic is our code to test (TC-001..TC-005).
- Supabase Auth is a sticky dependency; user IDs are plain UUIDs, so a later migration is possible.
- Follow-ups:
- Phase 07: verify ASVS L2 V2/V3 controls (session, MFA, lockout).
- Recovery: printed TOTP recovery codes (stored hashed) so the owner is not locked out by a lost phone.

## Amendment (CR-005, 2026-11-27): Session cookie holds an opaque server-side session token

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- Supabase Auth still checks the password and the TOTP code (AAL2). After that, the `msq_session` cookie holds an **opaque
  random token** for a server-side session in `ops.user_session` (only its SHA-256 hash is stored), and the Supabase Auth
  session is signed out right after sign-in (DEV-10). Idle timeout (RULE-065), revocation and "sign out other sessions" are
  therefore one row update; there is no refresh token to revoke.
- The steps between password and TOTP use a short-lived `ops.auth_challenge`; lockout state is `ops.auth_lockout`;
  re-authentication grants are `ops.reauth_grant` (5 minutes) (DEV-14).
- Minimum owner password for `npm run owner:create`: **8 characters** (owner decision OQ-2, 2026-11-22); TOTP is always
  required and Supabase Auth's own password rules also apply.
- "Delete everything" keeps the owner signed in on the current session (owner decision OQ-14 a, 2026-11-27).

Approval: DEV-10 and DEV-14 were accepted with slice 1 (PR #11); OQ-2 and OQ-14 a are explicit owner decisions.

## Amendment (CR-007, 2026-11-28): Maximum session length, re-authentication for linking and export, `__Host-` cookie

Status stays **Accepted**. The phase 07 security review (`docs/07-security/security-review.md` §4 SEC-005, SEC-006, SEC-010,
SEC-011) proposed three changes to this decision, and the owner approved them on 2026-11-28 (decisions D-1, D-2 and D-3 in §6.1).
The original decision text and the CR-005 amendment above are kept unchanged for the record; where they differ, this amendment wins.

- **D-1, maximum session length (SEC-005, ASVS 3.3.2 L2):** on top of the 60-minute idle timeout, a session ends **12 hours
  after sign-in** (`ops.user_session.created_at`), however active it is. The next request is answered `401 UNAUTHENTICATED`
  (no new error code), the session row is revoked, and the owner signs in again with password and TOTP. Telegram is not
  affected: a channel link is not a web session. RULE-065 and FR-063 say this. Code: **TD-057, phase 08**.
- **D-2, re-authentication before linking Telegram and before an export (SEC-006):** the list of sensitive actions that need
  a fresh re-authentication (`API-007`, `X-Reauth-Token`, valid 5 minutes) becomes: delete everything (API-104), add/remove
  AI keys (API-015, API-019), OpenRouter connect (API-016), unlink channels (API-099), **create a Telegram linking code
  (API-098)** and **request an export (API-102)**. Without a valid token these answer `403 REAUTH_REQUIRED`, the same status
  and code as the existing protected endpoints. After a successful link (`/start <code>`, API-100) the owner gets one
  **"Telegram linked"** system alert, in-app and by e-mail, sent whatever the notification choices (forced e-mail, as for the
  lockout alert of RULE-066). RULE-042, RULE-063, FR-043 and FR-064 say this. Code: **TD-058, phase 08**. Requiring a new
  header is a contract change for these two endpoints; the only client is the app's own web UI, which changes in the same
  phase 08 work, so no `/api/v2` is needed.
- **D-3, cookie name and export links (SEC-010, SEC-011, ASVS 3.4.4):** the session cookie is renamed from `msq_session` to
  **`__Host-msq_session`** (Secure, `Path=/`, no `Domain`, as before HttpOnly and SameSite=Lax), so a sibling sub-domain
  cannot plant it (code: **TD-059, phase 09**, before the first production sign-in). Export download links (API-103) are
  valid **15 minutes**; the export itself still expires 7 days after it was ready, and a new 15-minute link can be requested
  while it exists (code: **TD-060, phase 08**; ADR-006 amendment).

Contract: `openapi.yaml` (`cookieAuth`, API-007, API-098, API-100, API-102, API-103) and `api-documentation.md` describe the
behaviour above and mark it as planned in these TD items until the code follows.

Approval: owner decisions D-1, D-2 and D-3 on 2026-11-28, recorded in PR #23 and documented by CR-007.
