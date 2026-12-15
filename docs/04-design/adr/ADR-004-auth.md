# ADR-004 — Authentication: Supabase Auth (password + TOTP) behind our own sign-in API

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-007 (2026-11-28), CR-008 (2026-12-03), CR-016 (2026-12-14), CR-017 (2026-12-15, proposed; supersedes parts of CR-016), see the amendments at the end |
| Deciders | The owner, solution-architect |
| Related | FR-063, FR-067, RULE-065, RULE-066, BR-020, NFR-004, ADR-002; CR-017: FR-112, FR-114, FR-115, FR-116, NFR-025, RULE-089..RULE-096, API-120..API-128; CR-007: FR-043, FR-064, RULE-042, RULE-063, API-098, API-102, API-103; CR-008: NFR-021, US-001, UC-001, TC-001, TC-210, TC-211 |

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

## Amendment (CR-016, 2026-12-14): Optional second factor

> **CR-017 (2026-12-15):** the password-only sign-in and re-authentication of this amendment, the recovery codes on turn-off and
> turn-on, and the sign-out of other sessions are **superseded** by the CR-017 amendment below. The column
> `second_factor_enabled` was never applied and is replaced by `app_user.totp_enabled`.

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

## Amendment (CR-017, 2026-12-15, proposed): Password and a code every time; e-mailed codes issued by the app; optional authenticator switch; change and forgot password; codes never leak

Status stays **Accepted**. Owner decisions of 2026-12-15 on the CR-016 A5 security review (SEC-018, SEC-019, SEC-022, SEC-023,
SEC-026) and on CR-017 §7; RULE-089..RULE-096, FR-112 (rewritten), FR-114, FR-115, FR-116, NFR-025, UC-001, UC-025, UC-026, UC-027,
US-096, US-098, US-099, US-100. Where this amendment and the CR-016 amendment differ, this one wins. Built in the rework of PR #88
(slices B1, B2) and a follow-up PR (B3), each **after its phase 07 review**. The base decision (Supabase Auth checks the password and
TOTP behind our own sign-in API; our own server-side session) is unchanged.

**1. The password alone never creates a session.** API-002 always answers with a challenge (no `signedIn: true`). A session is created
only by API-003 after the challenge's password check **and** a code. API-007 (re-authentication) and API-124 (change password) also
need a code; a password reset (API-125..API-128) needs a reset code and, when the app is on, an app code. Turning the authenticator app
on or off (API-117..API-119) needs no password and no code (owner decision). Lockout (RULE-066) counts wrong passwords and wrong
codes at sign-in, re-authentication, change password and reset; a wrong first app code at switch-on does not count.

**2. How the e-mailed code is made.** Options considered:

| Option | Assessment | Decision |
|---|---|---|
| A. Supabase e-mail OTP / magic link (`POST /otp`, `verifyOtp`) | A **first** sign-in method in Supabase (`aal1`), not a second factor. Supabase sends it to an **existing** user on a public request, so anyone could start it directly; our server would accept a result it did not start | Rejected |
| B. Supabase MFA "phone" factor with a custom sender | Supabase MFA factors are TOTP, phone and (experimental) WebAuthn; no e-mail factor (Context7, 2026-12-15) | Rejected |
| **C. App-issued code** | Generated, stored (keyed hash), sent (Resend, ADR-011) and checked by our server only after Supabase accepted the password, or after "Forgot password" matched the account's address; nothing at Supabase can produce or check it | **Chosen (owner, Q-13)** |

Design of C (data-model.md §2.10): 6 digits from a cryptographic random source; `ops.auth_email_code` keeps an HMAC-SHA-256 of the code
with a server-held key **derived from the existing keyring** (no new secret, P), the purpose (`sign_in`, `reauthenticate`,
`change_password`, `password_reset`), the challenge (sign-in, change, reset) and/or the session, attempts, `expires_at` (10 minutes),
`used_at`, `superseded_at`. A new code supersedes the open code of the same purpose and challenge or session. Comparison in constant
time; 5 wrong entries end the code; each wrong entry is a RULE-066 failure. Limits: one code per 60 seconds and 5 per account per
60 minutes (counted from the table). The e-mail is sent **in the request** (not queued; a code that arrives late is useless): a
10-second time-out, no automatic retry, `503 EMAIL_CODE_NOT_SENT` when Resend refuses or times out (a reset answers the same `202`
whatever happens), and the code is then marked unusable. Rows are deleted 24 hours after expiry by the existing clean-up job (P).

**3. Sign-in steps.** API-002 checks lockout and the password as today, then opens a challenge (`purpose = sign_in`). While the typed
password is in memory the server counts its characters (NFC, code points) and stores only the yes/no flag `password_change_required`
on the challenge (RULE-096; §6c). The challenge stays open **10 minutes after the last code was sent and at most 30 minutes after the
password (was 5 minutes)**. App off: the server sends the e-mailed code at once (`emailCodeSent: true`, `methods: [email]`). App on:
no e-mail, `methods: [totp, email]`, and the browser shows the owner's **explicit choice** "E-mail me a code" (API-120) / "Use my app"
with neither pre-selected; the other way stays offered on the code screen. API-003 takes `method` (`email` or `totp`) and `code`;
`totp` is accepted only while `app_user.totp_enabled` is true and is verified at Supabase with the encrypted provider session of the
challenge (as today). The provider session is signed out when the challenge ends. The new `user_session` copies the flag. The sign-in
activity entry records `method: email_code | totp`.

**4. Recovery codes are removed.** The e-mailed code covers a lost phone, the app covers a lost mailbox when it is on, and the operator
runbook (C-14) covers both. `ops.mfa_recovery_code` and its code are removed by the rework; API-003 no longer accepts the
`XXXX-XXXX` form. API-004 and API-005 (enrolment during the first sign-in) are deprecated and removed by the rework: a new account
signs in with the e-mailed code and may add the app later in Settings (supersedes CR-016 Q-11).

**5. Authenticator app: a simple switch (owner decisions Q-10..Q-12).** `app_user.totp_enabled boolean not null default false`, per
person, read only on the server, not writable through the Data API (the A5 column grants are kept, now without `totp_enabled`).
Supabase enrols and challenges factors only for a **user** session (`POST /factors`, `/factors/{id}/challenge`, `/verify`); its Admin
API can only list, update and delete factors (Context7, `/supabase/auth` `internal/api/api.go`, 2026-12-15). Our app keeps no provider
session after sign-in (CR-005), and the switch asks for no password, so the server **mints a short provider session**: Admin API
`POST /admin/generate_link` with type `magiclink` (it returns a hashed token and **sends no e-mail**; the hook is not called,
`internal/api/mail.go`), then the hashed token is exchanged server-side for a session (`verifyOtp` with `token_hash`). That session is
used only for the factor calls and signed out at once; the token and the session never leave the server and are never logged
(RULE-094). **On:** API-118 (session cookie and CSRF header only) removes every factor of the user with the admin key (SEC-020 fix
kept), mints the provider session, enrols a new TOTP factor, opens an `authenticator_on` challenge bound to the app session and
returns the QR data; each off → on gives a new secret. API-119 verifies the first app code (challenge + verify with the minted
session), sets the column true, writes `mfa_enrolled`. A wrong first code answers `401 MFA_CODE_INVALID` without counting towards
RULE-066; after 5 wrong codes the challenge is closed and the unverified factor removed (`409`). **Off:** API-117 (no body) removes
every verified TOTP factor with the admin key (`DELETE /admin/users/{id}/factors/{factorId}`), then one transaction sets the column
false, closes challenges and writes `mfa_disabled`. **Neither change revokes a session, and neither sends an alert e-mail or an
in-app alert** (the SEC-021 alert on turn-on becomes the activity entry); the reasoning and the accepted risk are in CR-017 §7 Q-12
and impact R-22. **Repair:** at each sign-in the server compares the setting with the verified factors Supabase returns with the
password check: setting off and a verified factor present → the factor is removed with the admin key, activity `mfa_disabled` with
`reason: provider_factor_removed`, security alert (EC-118; this is a bypass sign, not the owner's switch, so it keeps its alert);
setting on and no verified factor → set to false, activity entry, alert (EC-119). Existing accounts: the rework migration sets
`totp_enabled` true where `auth.mfa_factors` holds a verified TOTP factor (or a one-off script with the Admin API), and deletes the
recovery codes (EC-130). **Not verified:** that the hashed-token exchange behaves the same on the hosted plan with the Send Email Hook
set (checked in B5 on staging).

**6. Change password (API-122, API-124; owner's order Q-15).** **Step 1, checks (API-122):** lockout check; current password checked at
Supabase (`signInWithPassword`, failure counted, **no code sent**); policy 8..64 characters (NFC code points, P), not equal to the
current one; leaked-password check: Supabase's own when the plan has it (a **Pro-plan** feature; staging is on the free plan),
otherwise the app's own check against the Pwned Passwords range service (only the first 5 hex characters of the SHA-1 hash leave the
server; time-out 3 s; unreachable → accept with a warning and a log line). Every failed rule is returned (`422 PASSWORD_TOO_WEAK`,
`reasons`). On success a `password_change` challenge bound to the session stores the encrypted provider session of the password check
and an HMAC of the new password (binding only; the new password is never stored). App off: a `change_password` code is e-mailed at
once; app on: the browser offers "E-mail me a code" (API-121 with the `changeToken`) or "Use my app". **Step 2, confirm (API-124):**
`changeToken`, `method`, `code`, `newPassword`; a wrong code counts; an HMAC mismatch → `409`, start again (not counted). The new
password is set with the **user's own** update (`PUT /user` with the stored provider session) so Supabase's own minimum length and
leaked-password check also apply; the admin update would skip them (source `internal/api/password.go`). Supabase errors
`weak_password` and `same_password` become `422 PASSWORD_TOO_WEAK`. Then one transaction revokes **every** `ops.user_session` of the
person (the current one too; `reauth_grant` rows depend on them), closes challenges and e-mailed codes, writes `password_changed` and
enqueues the security alert; if that transaction fails after Supabase changed the password, a retried job `auth.revoke_sessions` ends
the sessions (EC-124). Provider sessions are signed out. The response clears the cookie. The upper limit of Supabase's password
length is counted in **bytes** (not verified: the exact value); the build checks it with an Arabic password. `npm run owner:create`
uses the same 8-character minimum (CR-017, owner decision 2026-12-15: minimum 8, changed from 12).

**6b. Forgot password (API-125..API-128, RULE-095, owner decision Q-18).** **Ask (API-125, public):** always `202` with the same body.
Only when the trimmed, case-folded address is the account's verified address, the account is not locked and the limits allow, a
`password_reset` challenge is opened and a `password_reset` code e-mailed. Nothing is stored for other addresses. The answer time
must not depend on the address (constant minimum time or sending after the answer; TC-354 measures it). Per-IP limit 10/min (P) →
`429` for any address. **Code (API-126, public):** e-mail and code; unknown address, wrong, expired, used or locked all answer the
same `401 MFA_CODE_INVALID` (the reset never answers `423`); wrong codes for the account count towards RULE-066. Success returns a
single-use `resetToken` and `appCodeRequired`. **App code (API-127, public):** only when the app is on; checked with a minted provider
session as in §5; a wrong code counts. **Complete (API-128, public):** `resetToken` and `newPassword`; same policy as §6 with the app's
own leaked-password check; "not the current one" is checked by one `signInWithPassword` with the new value (a success means "same";
not counted; the provider session is signed out at once); set with the **admin** update (no user session exists). Deadlines: the new
password within 10 minutes after the codes, the whole reset within 30 minutes. Then the same transaction as §6 with
`password_reset` and the alert "Your password was reset". Supabase's own `/recover` stays refused by the hook (C-15).

**6c. Forced change for short passwords (RULE-096, Q-19).** The length is never stored. API-002 counts the typed password's characters
in memory and keeps only the flag on the challenge; API-003 copies it to `ops.user_session.password_change_required`. A request guard
in the route layer refuses every request of a flagged session with `403 PASSWORD_CHANGE_REQUIRED` except API-008 (`Me` shows
`passwordChangeRequired`), API-006, API-121 (`change_password` only), API-122 and API-124; the browser shows only the change screen.
Telegram and jobs use no session and are unaffected (P). A successful change or reset revokes every session, so the flag disappears
with them. Sessions opened before B3 ships are not flagged and end within 12 hours.

**6d. One-time codes never leak (RULE-094, NFR-025, owner decision).** (1) Code creation, hashing and the hand-off to the mail adapter
are one function; only the hash leaves it. (2) Request bodies of `/auth/*` are never logged; the structured logger and the Sentry
`beforeSend` hook redact `code`, `password`, `currentPassword`, `newPassword`, `resetToken`, `changeToken`, `challengeToken` and the
minted provider tokens everywhere. (3) The mail adapter never logs or reports the message body; a provider error is reduced to its
status and id. (4) Activity metadata comes from an allow-list (method, purpose, categories). (5) Responses carry only the masked
address, times and opaque tokens. (6) No environment switch prints or returns codes, also in development; tests read codes from the
fake mail adapter only. (7) TC-351 proves it on every build that touches authentication.

**7. What a direct call to Supabase Auth can and cannot do (SEC-019).** "Signed in" is our session; no Supabase token is accepted by
the app. An e-mailed code never creates a provider AAL2 token. Remaining paths and controls:

| Direct path | Control |
|---|---|
| Password guessing at `/token` (outside RULE-066) | C-2 Auth rate limits; C-4 minimum length 8 and leaked-password check; a correct guess still needs the code in the app |
| Supabase sign-in link (`/otp`) or reset e-mail (`/recover`) | **C-15:** Supabase "Send Email Hook" pointing to an app endpoint (`/api/v1/webhooks/auth-email`, internal, signature checked) that **refuses** `magiclink`, `signup`, `invite`, `recovery`, `email_change` and `reauthentication`; Supabase then returns the error and sends nothing (Context7, `/supabase/auth` `hooks/v0hooks/manager.go`, `mail.go`). The app's own reset (§6b) and the server-side session mint (§5, `generate_link` sends nothing) do not use these e-mails |
| TOTP factor enrolled directly while the app is off (AAL1 is enough when no verified factor exists) | C-1 Data API off makes the AAL2 token useless; repair at the next sign-in (EC-118); all factors removed before a new set-up |
| Password changed directly with a Supabase session | Needs the current password; **C-16:** Supabase notifications "password changed" and "MFA factor enrolled" on (`GOTRUE_MAILER_NOTIFICATIONS_*`, default off), forwarded by the same hook as owner alerts; runbook C-14 ends every app session after a dashboard reset. Factor changes the app made itself (the switch) are matched to their activity entry and raise no alert (Q-12) |

**Not verified:** whether the Send Email Hook and the notification switches are available on the hosted free plan; if they are not,
C-15 falls back to replacing the Supabase sign-in-link and reset templates with text that holds no link or code, and C-16 is dropped
(R-21 stays with C-1, C-2, C-4).

**8. Production precondition (CR-017 Q-14).** C-1, C-2, C-4, C-15 and C-16 (where available) are done on production before the first
production sign-in, and on staging before the reworked A5 is deployed there. The A5 deploy order (SEC-025) stays: migration first.

**9. Notes for the security reviews.** With e-mailed codes accepted, the account is as strong as the owner's mailbox (R-19); with the
app off, "Forgot password" makes the mailbox alone enough (R-23); the switch can be used silently from an open session (R-22). These
are owner decisions; the reviews state the residual risk. The business analyst did **not** verify how ASVS 4.0.3 level 2 / NIST SP
800-63B treat e-mail as an out-of-band authenticator (from memory, NIST restricts it); the phase 07 re-review states the NFR-004 result.
The server-side session mint of §5 is new and must be reviewed (B1/B2 review).

Contract: `openapi.yaml` 0.6.0 (API-002, 003, 007, 008, 104, 117..128; API-004/005 deprecated) and `api-documentation.md` describe the
behaviour; the change-password and forgot-password sequences are in `api-sequence-diagrams.md`; the sign-in, re-authentication and
switch sequences are updated in the build PRs.

Approval: pending (owner, by merging CR-017; phase 07 reviews before the build PRs are merged).
