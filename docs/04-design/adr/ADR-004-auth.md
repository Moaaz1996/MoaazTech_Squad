# ADR-004 — Authentication: Supabase Auth (password + TOTP) behind our own sign-in API

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-007 (2026-11-28), CR-008 (2026-12-03), CR-016 (2026-12-14, proposed), see the amendments at the end |
| Deciders | The owner, solution-architect |
| Related | FR-063, FR-067, RULE-065, RULE-066, BR-020, NFR-004, ADR-002; CR-007: FR-043, FR-064, RULE-042, RULE-063, API-098, API-102, API-103; CR-008: NFR-021, US-001, UC-001, TC-001, TC-210, TC-211 |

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

## Amendment (CR-008, 2026-12-03): CR-007 built; one-time-code field with automatic verification; no autofill outside credential fields

Status stays **Accepted**. The original decision and the earlier amendments are kept unchanged for the record; where they
differ, this amendment wins.

- **CR-007 is built** (phase 08 fixes, PR #25, merged 2026-11-28): the 12-hour maximum session (TD-057), re-authentication
  for API-098 and API-102 with the "Telegram linked" alert (TD-058), `__Host-msq_session` (TD-059, built in phase 08, earlier
  than the phase 09 target above) and 15-minute export links (TD-060). The "planned" notes in `openapi.yaml` and
  `api-documentation.md` were removed in that PR. The maximum is read from `SESSION_MAX_HOURS` (default 12); **on any Vercel
  deployment a value above 12 stops the app at start-up**, so it can only be lowered (owner decision 2026-11-28, option a;
  `src/lib/env.ts`, `SESSION_MAX_HOURS_CAP`). Tests may raise it locally.
- **One-time-code field (DEF-023, PR #33):** each sign-in step (`password`, `code`, `enroll`) is its own keyed form, so the code
  step never re-uses the password input and never shows a saved password. Every TOTP and recovery code field (sign-in step 2,
  enrolment, `ReauthForm` and the re-authentication dialogs) is the shared `OneTimeCodeInput`
  (`src/components/one-time-code-input.tsx`): a controlled `type="text"` field with `autocomplete="one-time-code"`,
  `inputmode="numeric"`, `pattern` and `maxlength`, `dir="ltr"` inside right-to-left pages. No requirement changed for DEF-023;
  it is recorded here because it fixes how this decision is presented.
- **Automatic verification after six digits (ENH-002, DEV-101; owner request and approval 2026-12-01):** when a TOTP field holds
  exactly six digits (typed or pasted; spaces removed; Arabic-Indic and Persian digits turned into Western digits) the form is
  submitted once with `requestSubmit()`. The form's own handler, the rate limits (API-002/003 10 per minute, API-007 5 per
  minute) and the lockout (RULE-066) apply unchanged. It never fires on partial input, on a value already sent, while a request
  is running, or while the form is otherwise invalid (a re-authentication form without the password). A wrong code shows the
  reason and the field is cleared and focused. **Recovery codes are never sent automatically**: "Use a recovery code instead"
  switches to a manual field sent with the button. US-001, UC-001 (steps 3, 3c, 3d), FR-063, TC-001 and TC-211 say this.
- **No autofill outside credential fields (DEF-018, NFR-021; owner instruction 2026-11-30, PR #30):** only the 12 credential
  fields carry a credential autocomplete (sign-in `username` / `current-password`; one-time and recovery codes
  `one-time-code`; re-authentication `current-password` and `one-time-code`). Every other field and form spreads the shared
  no-autofill props (`src/components/form-fields.ts`: `autoComplete="off"` plus the password-manager ignore hints). API keys use
  `secretInputProps`: a masked `type="text"` field, so no browser treats it as a password field, offers the saved password or
  offers to save the key. A guard test (`src/components/form-fields.test.ts`) fails the build when a field breaks this rule;
  e2e `16-no-autofill.spec.ts` checks the pages in Arabic and English (TC-210).

Contract: no change. API-002, API-003 and API-007 are called exactly as before.

Approval: `SESSION_MAX_HOURS` cap by the owner on 2026-11-28; ENH-002 by the owner on 2026-12-01; DEF-018 by owner instruction
on 2026-11-30; the PRs #25, #30 and #33 were merged by the owner.

## Amendment (CR-016, 2026-12-14, proposed): Optional second factor

Status stays **Accepted**. Owner request ENH-009 (2026-12-11), RULE-088, FR-112, UC-025, US-096. **Built only after the phase 07 security
review** (strongest model, high effort) and the owner's merge; this note is the design the review starts from. The decision text above
(Supabase Auth for password and TOTP behind our own sign-in API and our own server-side session) is unchanged.

- **Setting.** `app_user.second_factor_enabled boolean not null default true` ([data-model.md §2.9](../data-model.md)). Per person, so a
  Wave C organisation rule can override it. It is read on the server; the browser never sends it. It must not be writable through the
  Data API.
- **Sign-in (API-002).** Setting on: unchanged. Setting off: after the provider accepts the password the server creates its own
  session at once (`signedIn: true`); the provider session is still signed out right after the password check, as today. Lockout
  (RULE-066), rate limits, idle timeout and the 12-hour maximum (RULE-065) apply to both.
- **Re-authentication (API-007).** `code` is needed only while the setting is on. Sensitive actions (export, delete everything, keys,
  channels) still need a fresh re-authentication, with the password only when the setting is off.
- **Turning off (API-117).** The request carries the password and a current code. The server signs in to the provider, verifies the
  code (this yields an AAL2 provider token), and removes the verified TOTP factor. Supabase's documentation (read through Context7,
  2026-12-14): un-enrolling a verified factor needs an AAL2 session and downgrades that user's provider sessions to AAL1. The
  5-minute re-authentication token of API-007 is our own and holds no provider token, hence the credentials in the request. Then, in one
  transaction: setting false, recovery codes deleted, other app sessions revoked, `activity_log` `mfa_disabled`, alert e-mail enqueued
  (like the lockout e-mail).
- **Turning on (API-118, API-119).** The same enrolment mechanism as the first sign-in (provider TOTP factor, challenge row, QR code,
  first code, 10 recovery codes), started from a signed-in session with the password.
- **What does not change.** Our session, not an `aal` claim, decides "signed in" (no code reads `aal`). The restrictive
  `<table>_require_aal2` policies and the `msq_realtime` role stay as they are ([ADR-016](ADR-016-tenancy-ready-data-model.md)
  amendments CR-007 and CR-016).
- **Open for the security review.** NFR-004 and ASVS level 2 wording (not verified by the business analyst); whether to refuse
  turning off when the password is weak or recent sign-in failures exist; whether the alert should also go to a second address.

Approval: pending (owner, by merging CR-016).
