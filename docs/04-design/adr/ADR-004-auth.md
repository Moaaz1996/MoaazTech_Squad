# ADR-004 — Authentication: Supabase Auth (password + TOTP) behind our own sign-in API

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-007 (2026-11-28), CR-008 (2026-12-03), CR-016 (2026-12-14), CR-017 (2026-12-15, proposed; supersedes parts of CR-016), CR-018 (2026-12-16, proposed: password rules, certain save result; corrects CR-017 §6), see the amendments at the end; CR-020 (2026-12-17, proposed); CR-020 revision 3 (2026-12-18, proposed); CR-020 revision 3c (2026-12-18, proposed: backup codes for every authenticator-app user); CR-020 revision 3d (2026-12-18, proposed: customer logins only; staff identities separate; a new secret on every re-enable) |
| Deciders | The owner, solution-architect |
| Related | CR-018: FR-117, FR-118, NFR-026, RULE-097..RULE-099, API-129; FR-063, FR-067, RULE-065, RULE-066, BR-020, NFR-004, ADR-002; CR-017: FR-112, FR-114, FR-115, FR-116, NFR-025, RULE-089..RULE-096, API-120..API-128; CR-007: FR-043, FR-064, RULE-042, RULE-063, API-098, API-102, API-103; CR-008: NFR-021, US-001, UC-001, TC-001, TC-210, TC-211 |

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
password is set with ~~the **user's own** update (`PUT /user` with the stored provider session) so Supabase's own minimum length and
leaked-password check also apply; the admin update would skip them (source `internal/api/password.go`). Supabase errors
`weak_password` and `same_password` become `422 PASSWORD_TOO_WEAK`.~~ **Corrected by CR-018 (security review condition B3-C5):** the
**admin** update (`PUT /admin/users/{id}`), as in §6b: `PUT /user` is refused with `insufficient_aal` when the provider session is AAL1
and a factor is verified (SEC-031), and current GoTrue runs `checkPasswordStrength` in both calls; policy refusals (`weak_password`)
become `422 PASSWORD_TOO_WEAK`, any other definite refusal `503` (not changed); an unknown result is handled by the CR-018 amendment. Then one transaction revokes **every** `ops.user_session` of the
person (the current one too; `reauth_grant` rows depend on them), closes challenges and e-mailed codes, writes `password_changed` and
enqueues the security alert; if that transaction fails after Supabase changed the password, a retried job `auth.revoke_sessions` ends
the sessions (EC-124). Provider sessions are signed out. The response clears the cookie. ~~The upper limit of Supabase's password
length is counted in **bytes** (not verified: the exact value); the build checks it with an Arabic password.~~ **CR-018:** the limit is
72 bytes (verified, SEC-032) and no longer matters: a password now has at most 20 ASCII characters (RULE-097). `npm run owner:create`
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

## Amendment (CR-018, 2026-12-16, proposed): Password rules shown and checked live; the save result is never unknown

Status stays **Accepted**. Owner decisions of 2026-12-16 in chat (CR-018 §7.1); RULE-096 (amended), RULE-097, RULE-098, RULE-099,
FR-115, FR-116, FR-117, FR-118, NFR-026, US-101, US-102, API-122, API-124, API-128, API-129. Built into PR #92 (slice B3b) after its
phase 07 review. Where this amendment and the CR-017 amendment differ, this one wins. The CR-017 §6 statement about `PUT /user` is
corrected above (B3-C5).

**1. One password policy (RULE-097).** One module defines the rules and is used by the forms (live list, RULE-098), by the server
(API-122, API-124, API-128), by the sign-in check of RULE-096 and by `owner:create`. Rules: 8..20 characters; at least one of each class,
by exact ASCII range: capital `A-Z`, small `a-z`, digit `0-9`, special = the 32 printable ASCII symbols (0x21..0x2F, 0x3A..0x40,
0x5B..0x60, 0x7B..0x7E; CR-018 Q-1 may narrow it); any other character (space, Arabic letters, Arabic-Indic digits, accented or
full-width letters, emoji, invisible characters) is `disallowed_character`. No trimming and no NFC normalisation; "not the current one"
is an exact, case-sensitive comparison; the confirm value is compared on the server too. Reason order: `required`, `too_short`,
`too_long`, `no_uppercase`, `no_lowercase`, `no_digit`, `no_special`, `disallowed_character`, `confirm_mismatch`, `same_as_current`,
`found_in_breach`. The Pwned Passwords range check is unchanged (fail-open, CR-017 Q-17). `PASSWORD_MAX_BYTES` (SEC-032) is removed:
20 ASCII characters are 20 bytes. Sign-in (`password`, 1..256) and `currentPassword` (up to 256) are never checked against these rules
(EC-158). As built (DEV-168, kept), every violation answers `422 PASSWORD_TOO_WEAK` with all reasons, never `400`. Hosted Supabase
setting C-4: minimum length 8 stays; Supabase's optional character requirement is **not relied on** (its symbol list may differ from
ours; not verified) and stays off unless the B3b review shows it matches.

**2. Forced change (RULE-096 amended).** At sign-in the server evaluates the typed password with the policy in memory (length,
classes, allowed characters; not the leak check) and keeps only the yes/no flag `password_change_required`, as for the CR-017 under-8
rule. Everything else of CR-017 §6c is unchanged.

**3. The save result is never unknown (RULE-099; replaces DEV-170).** Steps of API-124 and API-128 after the attempt is claimed with the
job `auth.revoke_sessions` (as built):

| Step | What happens |
|---|---|
| Answer classes | `2xx` = stored. Definite refusal = not stored. After a call without an answer, a later refusal counts as "not stored" only when the first call would have got it too (`422 weak_password`, `400`, `401`/`403`, `404`); `408`, `409`, `429`, `5xx`, time-outs and network errors count as **no answer** |
| In the request | First admin update with an 8 s time-out (P). No answer → retry the **same** update up to 2 times (after 2 s and 5 s, P); the request answers within 30 s (P). Stored → CR-017 step 3 (every session ends, activity, alert), `200`. Not stored → job cancelled, `422 PASSWORD_TOO_WEAK` or `503 PASSWORD_NOT_SAVED`; a change attempt closes, a reset reopens |
| Why a retry is a check | Setting the same password again is idempotent in effect: a `2xx` to the retry means the new password is in effect whatever the earlier call did, and an earlier call that commits late sets the same value, so there is no race. The admin update has no same-password refusal. Reading `auth.users` is not used: Supabase rewrites the stored hash on some sign-ins (`internal/models/user.go` `Authenticate`, `ReEncryptPassword`, Context7 2026-12-16), so a changed hash is not proof of a change |
| Pending | Still no answer → `ops.auth_challenge.save_state = 'pending'`, `save_token_hash`, `save_deadline` (24 h, P), and, with option A (recommended, CR-018 Q-6), `pending_password` = the new password sealed with the keyring's key-encryption key (AES-256-GCM, additional data = attempt id and user id, ADR-014); job `auth.password_save_check` (ids only in the payload); answer `202 PasswordSavePending` (`saveToken`, `checkAgainAfterSeconds`). The current session continues |
| Background | The job opens the sealed copy in memory only, retries the admin update every 30 s for 10 minutes, then every 2 minutes (P), with the same answer classes. It never logs the password; a provider error is reduced to its status |
| Finish exactly once | One transaction `update … set save_state = 'saved' / 'not_saved' … where save_state = 'pending'`; only the winner continues. Saved → CR-017 step 3 in the same transaction (sessions, grants, challenges, codes, activity `password_changed` / `password_reset`, alert in-app and by e-mail). Not saved → change: attempt closed, in-app notice (CR-018 Q-8); reset: reopened if within its 30 minutes. `pending_password` is set to null in the same transaction in both cases |
| While pending | API-122 and API-128 for the same person answer `409 PASSWORD_SAVE_PENDING`; sign-in is unchanged (Supabase has whichever password is in effect). A Supabase "password changed" notice (API-123, C-16) during a pending save and up to 10 minutes after its result is the app's own (extends DEV-160) |
| Status | API-129 `POST /auth/password/save-status` (public; body `saveToken`; answers `pending`, `saved` or `not_saved`; `404` for an unknown or expired token; 30/min per IP, P). The page polls every 10 s (P). `Me.passwordSavePending` lets Settings show the pending note after a reload |
| Window end | Supabase unreachable for the whole window: the sealed copy is deleted; recommended ending (CR-018 Q-7): every session ends and an e-mail explains that the change could not be confirmed (try the new password first, otherwise the previous one) |

Options considered for the background check (CR-018 §3.6): **A** sealed copy + retry of the same update (recommended); **B** keyed
fingerprint of `auth.users.encrypted_password` (rejected: rewritten on some sign-ins, internal schema, late commits); **C** sealed copy +
verify by signing in (not recommended: races, provider sessions, low Auth rate limits); **D** memory only (rejected: cannot outlive a
request). Option A adds risk R-25 (an encrypted copy while pending); B3b is reviewed in phase 07 before PR #92 is merged.

**4. Data (designed, not applied).** `ops.auth_challenge`: `save_state text` (check `in ('pending','saved','not_saved')`, only for
`password_change` and `password_reset`), `save_token_hash text` (64 hex), `save_deadline timestamptz`, `pending_password bytea`
(check: not null only while `save_state = 'pending'`). One small migration in PR #92, applied to staging only with the owner's approval,
migration first (SEC-025, B3-C1). Data-model §2.11.

Approval: pending (owner, by merging CR-018; phase 07 review of B3b before PR #92 is merged).

## Amendment (CR-020, 2026-12-17, proposed): one login for many accounts in two regions; Google and Microsoft

Status stays **Accepted**. Wave C (CR-019, CR-020). The sign-in rules of the amendments above stay **unchanged for e-mail and password**
(password + code every time, optional authenticator app, lockout, idle and 12-hour limits). What changes:

- The sign-in endpoints run on the **global host** `app.<domain>`; the login record, the sign-in tables and `totp_enabled` are global
  and keyed by user, not by account ([ADR-025](ADR-025-global-login-and-sessions.md)). `owner-setup.ts`'s "refuse a second owner"
  check is replaced by sign-up ([ADR-026](ADR-026-sign-up-and-social-sign-in.md)); Supabase sign-ups stay **disabled** (our server
  creates users with the Admin API).
- **Google and Microsoft** sign-in through our own server-side PKCE endpoints (API-132..API-134), with **no extra code** after the
  provider (owner decision Q-13, R-38); Supabase's automatic identity linking is neutralised by our own confirmed-method table
  (ADR-026 §2).
- A global session opens regional sessions by one-time hand-off (ADR-025 §3); revocation (sign-out, password change or reset, login
  deactivated or deleting) is pushed to every region.
- New Supabase settings for the phase 09 checklist: **C-17** Google and Azure providers (tenant `common`, optional claims `xms_edov`
  and `email`, redirect URL only the global host).

Approval: pending (owner, by merging CR-020; phase 07 review of C2).

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status stays **Accepted**. CR-020 revision 3 changes the CR-020 amendment above:

- **No Google or Microsoft sign-in** in Wave C (owner decision 1, [ADR-039](ADR-039-sign-up-email-and-password-only.md)); Supabase sign-ups
  stay disabled exactly as built (C-3); checklist row C-17 is not written.
- **Idle timeout 30 minutes for every session** (customers and staff; owner decision 2), maximum 12 hours for customer sessions and 2 hours
  for staff sessions ([ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md)).
- Sign-in runs on the **customer host**; staff sign in on the **admin host** with the same login, password and code rules; there is no
  global host and no hand-off (ADR-037).
- **Revision 3b (owner decision D-R2, SEC-086):** on the admin host staff use the **authenticator app code only** (no e-mailed code for
  staff sign-in or re-authentication); a staff login keeps the app on (the customer host refuses the switch-off for it); onboarding by a
  one-time set-up link and recovery by the platform owner are in ADR-038 §3a. Customers are unchanged.

## Amendment (CR-020 revision 3c, 2026-12-18, proposed): backup codes for every authenticator-app user

Status stays **Accepted**. Owner decision of 2026-12-18 22:29 UTC in chat (answer to CR-020 Q-10, wider than proposed): **backup codes apply
to every login that uses the authenticator app** (customers, organization members, staff, sub-admins and the platform owner). RULE-136,
FR-150, US-133, US-134, EC-244..EC-247, API-219..API-222. Where this amendment and the CR-017 amendment differ ("4. Recovery codes are
removed", "No recovery codes" in RULE-091), this one wins. The staff side (admin host) is in
[ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md) §3a; this amendment holds the rules shared by both hosts.

**1. What the person sees (owner decision).** When the authenticator app is turned on (customer host: API-119; admin host: API-217) the
answer carries **10 one-time backup codes, shown once** and never retrievable again (only the count is). A backup code may be typed
**instead of the app code** to sign in or re-authenticate. Each code works once; Settings → Security (and the admin host's security page)
shows how many are left. A **new set** can be made at any time after a fresh re-authentication; the old set stops working at once. Every use
sends an **alert e-mail** to the person; for a staff login it is also written to the staff audit log the platform owner sees.

**2. Where a backup code is accepted (P).** Wherever the authenticator app code is accepted as the second factor: customer sign-in
(API-003), customer re-authentication (API-007), change password (API-124), the app-code step of a password reset (API-127), staff sign-in
(API-199) and staff re-authentication (API-201). The request sends `method: backup_code`. It is **never** accepted to confirm a new app
(API-119, API-217: the first code must prove the scan), and never while the app is off (the codes do not exist then). The browser never
submits a backup code automatically (as recovery codes under CR-008).

**3. Format and storage (P).** 10 codes of 10 characters from the Crockford base-32 alphabet (digits and capital letters without I, L, O,
U), about 50 bits each, shown as `XXXXX-XXXXX`, generated from a cryptographic random source. Input is case-insensitive; spaces and
hyphens are removed and O, I, L are read as 0, 1, 1. Table `identity.mfa_backup_code` (one table for every login, because the app belongs
to the login, RULE-100, RULE-104; [data-model.md §2.12.2](../data-model.md)): `user_id`, `set_id`, `code_hash`, `created_at`, `used_at`.
`code_hash` is an **HMAC-SHA-256 with a key derived from the existing keyring** (purpose label `mfa_backup_code`, no new secret), as for
`ops.auth_email_code`. A slow password hash is not needed: the codes are random (not chosen by people) and a database copy without the
keyring key cannot be tested offline. Checking: the server computes the HMAC of the normalised input and compares it in **constant time**
with each unused hash of that login (at most 10); a match is consumed by `update … set used_at = now() where id = $1 and used_at is null`
(only one of two parallel requests wins). A wrong, used or old-set code is the same `401 MFA_CODE_INVALID` as a wrong app code and counts
towards the RULE-066 lockout at the same places; the endpoints' rate limits are unchanged.

**4. A new set (P).** API-220 (customer host) and API-222 (admin host) need a fresh re-authentication token (API-007 or API-201, 5 minutes)
and the app on (`409 CONFLICT` otherwise). In one transaction, with the `identity.login` row locked: every row of the login is deleted and
10 new rows with a new `set_id` are inserted; the codes are returned once with `Cache-Control: no-store`. **A staff login makes a new set
only on the admin host** (the customer host answers `403 AUTHENTICATOR_APP_REQUIRED`), so the customer host's re-authentication, which also
accepts the e-mailed code, can never produce codes that open the admin host (D-R2).

**5. When the codes are deleted.** In the same transaction that turns `identity.login.totp_enabled` false: the customer switch-off (API-117,
non-staff only, EC-242 unchanged), the platform owner's reset of a sub-admin's app (API-218), the repair to off of EC-119, and the
last-resort runbook step for the platform owner (ADR-038 §3a). Turning the app on again or replacing it always makes a new set. "Delete
everything" (API-104) never touches them (sign-in data, as SEC-023).

**6. Alerts and records.** Using a code writes `identity.login_activity` `mfa_backup_code_used` (host, codes left; never the code) and
enqueues an alert e-mail that is sent whatever the notification choices (like the lockout e-mail): "A backup code was used to sign in to
your account on <host> at <time>. <n> codes are left. If this was not you, change your password and make new codes." With 2 or fewer codes
left (P) the e-mail and the security page suggest a new set. For a login with an active `platform.staff` row, a use on **either** host also
writes the staff audit entry `staff.backup_code_used` (P). Making a set writes `mfa_backup_codes_created` (reason `enrolled`,
`regenerated` or `replaced`); staff also `staff.backup_codes_created`.

**7. Never leak (RULE-094).** The codes exist in plain text only in the one function that makes them and in the single response that shows
them; `code` stays on the redaction list of §6d (it already covers every code field); the activity and audit metadata allow-list holds only
the host, the count and the reason; tests read codes only from that response.

**8. Option not chosen: Supabase Auth's own recovery codes.** Supabase Auth v2.197.0 (2026-09-03) added MFA recovery codes
(`/factors/recovery-codes`, off by default: `GOTRUE_MFA_RECOVERY_CODES_ENROLL_ENABLED` / `_VERIFY_ENABLED`; Context7 `/supabase/auth`
`internal/api/recovery_codes.go`, `example.env`, 2026-12-18). They need a provider **user session** and their verify step upgrades that
session to AAL2 and revokes the person's AAL1 provider sessions. The app keeps no provider session (CR-005), the public reset step (API-127)
and the admin host need the same check, and the alert, audit and count are app-side anyway; availability on the hosted plan is not
verified. So the codes stay in the app's own table (P); the provider switches stay off.

Contract: `openapi.yaml` 0.8.0 (API-003, API-007, API-117, API-119, API-124, API-127, API-199, API-201, API-216..API-218; new API-219..API-222)
and `api-documentation.md` §3.26; sequence diagram [wave-c-backup-codes](../api-sequence-diagrams.md#wave-c-backup-codes). Built in slice C3
(staff) and, for the customer host, in the same slice (P: one shared module); reviewed in phase 07 before merge.

Approval: pending (owner, by merging CR-020).

## Amendment (CR-020 revision 3d, 2026-12-18, proposed): customer logins only; a new secret every time the app is turned on

Status stays **Accepted**. Owner decisions of 2026-12-18 22:44 UTC in chat. RULE-137, FR-151, EC-242 (changed), EC-248..EC-250.

**1. This ADR covers customer logins only.** Staff and customer accounts are **separate identities**, also for the same e-mail
([ADR-042](ADR-042-separate-staff-identities.md)): Supabase Auth, `identity.login`, `identity.mfa_backup_code`, `ops.user_session` and
`ops.auth_lockout` hold customer logins only; a staff identity has its own password hash, TOTP factor, backup codes, lockout counter and
sessions in the `platform` schema and is never a Supabase user. Where the revision 3, 3b and 3c amendments above say that staff sign in
"with the same login", that "a staff login keeps the app on (the customer host refuses the switch-off for it)", that "a staff login makes a
new set only on the admin host" (§4), that the switch-off deletes codes for "non-staff only" (§5), or that a use on the customer host writes
`staff.backup_code_used` (§6), those parts are **withdrawn**: the customer host never asks whether a login is staff. API-117, API-119 and
API-220 treat every login the same; the backup-code rules of §1..§8 above apply unchanged to customer logins, and ADR-042 §3 applies the
same rules to staff in a separate table with its own HMAC purpose label.

**2. Re-enabling the app always creates a new secret (owner decision 2; checked).** The CR-016 / CR-017 design already does this, and it
is now an explicit rule: switching **off** (API-117) removes every TOTP factor of the user at Supabase with the admin key and, since
revision 3c, deletes the login's backup codes in the same transaction that sets `totp_enabled = false`; switching **on** (API-118) first
removes **every** factor of the user (verified or not; SEC-020 fix kept) and then enrols a **new** factor, so Supabase generates a new secret
and a new QR code; API-119 confirms it with its first code and returns a new backup-code set. No path re-uses or re-confirms an old factor.
After a switch-off and switch-on, codes from the old authenticator entry and old backup codes are refused (`401 MFA_CODE_INVALID`). The
EC-119 repair to off also deletes the codes; the next switch-on is again a new secret. Test: TC-495.

**3. Password reset and change touch only the customer login.** API-122..API-128 change only the Supabase user's password and end only
customer sessions (`ops.user_session`); they never change a staff identity with the same e-mail or end a staff session (EC-249). The
lockout of RULE-066 is counted per customer login; failures on the admin host never count here.

Approval: pending (owner, by merging CR-020).
