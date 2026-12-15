# Change Request CR-017 — Sign-in security: a code by e-mail instead of "password only", optional authenticator app, change password, sessions, and the "Delete everything" list

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-15 on the CR-016 slice A5 security review (PR #88, `docs/07-security/security-review.md` §8 on branch `feat/ENH-009-optional-mfa`: SEC-018..SEC-026, decisions D-A5-1..D-A5-3). Written up by the business-analyst |
| Raised in phase | 08 (UAT) / pre-production, during the review of CR-016 slice A5 |
| Date | 2026-12-15 |
| Affects approved phase(s) | 03, 04 (and the approved CR-016: Q-11, Q-12, RULE-088, FR-112, US-096, UC-025, P-14, TC-314..TC-318) |
| Priority | High (PR #88 is on hold until this CR is merged; production stays on hold) |
| Status | Proposed |

> **Summary for the owner**
>
> You made four decisions on 2026-12-15. This CR turns them into rules, screens and tests. **No code is changed here**; PR #88
> is reworked afterwards (§8).
>
> 1. **The password alone never opens your account (SEC-018).** After the password you always give a second, short code. By
>    default the app **e-mails you a 6-digit code** (valid 10 minutes, usable once). The **authenticator app** (the 6-digit
>    code on your phone) becomes **optional and off by default**. If you turn it on, you can sign in with **either** the app
>    code **or** an e-mailed code, as you asked.
>    **The honest trade-off:** because an e-mailed code always works, your account is **as safe as your mailbox**. Anyone who
>    has your password **and** can read your e-mail can sign in. Turning the app on gives you a **second way in** (for example
>    when e-mail is slow or down); it does **not** make the lock stronger while e-mail codes are still accepted. Please protect
>    your mailbox with its own 2-step sign-in. If you ever want "app only, no e-mail codes", that is one switch more (§7 Q-2).
> 2. **Turning the app on or off no longer signs out your other sessions (SEC-026, reverses CR-016 Q-12).** You still get
>    an alert e-mail and an activity entry each time.
> 3. **New: Change password** in Settings → Security. You type your current password, a code (e-mail or app) and the new
>    password twice. The new password needs **at least 12 characters** and must not be a known leaked password. When it is
>    changed, **every session is signed out, including the one you are using**, and you sign in again with the new password.
>    You get an alert e-mail. The alerts that today say "change your password" then point to this screen (SEC-022).
>    "Forgot password" is **not** added for now (only you use the app; the reset is done in the Supabase dashboard), §7 Q-18.
> 4. **"Delete everything" shows the full list first (RULE-062).** Before you type the confirmation phrase you see exactly
>    what will be removed and what stays (your account, e-mail, password, sign-in settings and this session stay). I propose
>    **no tick boxes**: it stays all or nothing (§7 Q-21). Your authenticator setting is **kept** (SEC-023).
>
> **Also handled:** how the e-mail code is built so that nobody can skip it by talking to Supabase directly (SEC-019), and the
> Supabase settings that must be done **before production** (C-1, C-2, C-4, plus two new ones). **25 questions** are in §7,
> each with a proposed answer; merging this PR accepts every proposed answer you did not change.

## 1. What is wrong or missing

**A. Password-only sign-in (SEC-018).** CR-016 (RULE-088, FR-112, US-096) lets the owner turn the second factor off, and then
"sign-in and re-authentication need only the password". PR #88 built that (`AuthService.signIn` returns `signedIn: true` after the
password; `reauthenticate` skips the code). The phase 07 review of A5 rated it Medium (CWE-308): with the factor off the account is
single-factor and NFR-004 (ASVS level 2) is not met. The owner decided on 2026-12-15: *"we can solve it with OTP sent to mail and MFA
is off by default, in case i switch it to on then user will have the ability to get OTP via mail or use MFA for OTP"*.

**B. Sessions on a second-factor change (SEC-026, CR-016 Q-12).** CR-016 Q-12 signs out every other session when the factor is turned
off or on. The owner decided: *"MFA shouldn't affect any other sessions"*.

**C. No change-password feature (SEC-022).** There is no endpoint or screen to change the password (checked: `src/app/api/v1/auth/*`
has `sign-in`, `mfa/*`, `reauthenticate`, `sign-out` only), yet two alerts tell the owner to change it (`messages/en.json`
`lockout.body`: "If this was not you, change your password after the lock ends."; `telegramLinked.body`: "… unlink it in Settings now
and change your password."). The owner decided: *"regarding change password i wanna add this feature please"* and *"changing
password successfully force logout the sessions and re login again"*.

**D. "Delete everything" does not say what it removes (RULE-062).** The dialog asks for a re-authentication and a phrase, but does not
list what goes and what stays. The owner: *"you should give the list of what to remove"*. Related: SEC-023 (PR #88 resets the
second-factor setting to "on" on "delete everything", which can leave "on without a factor").

**E. Direct access to Supabase Auth (SEC-019, SEC-009).** Supabase Auth's public endpoints accept the password directly with the
public key, outside the app's lockout. The new e-mail code must not be skippable there, and the phase 09 Supabase settings
C-1, C-2, C-4 become a precondition.

## 2. Why it matters (evidence)

- Phase 07 review of CR-016 A5 (PR #88, `security-review.md` §8, 2026-12-15): SEC-018 Medium (password-only, ASVS V2 L2 not met),
  SEC-019 Medium (direct Supabase Auth), SEC-022 Medium (no password change, ASVS 2.1.5/2.1.6), SEC-023 Low, SEC-026 Low; owner
  decisions D-A5-1..D-A5-3 asked.
- Owner decisions of 2026-12-15 (quoted in §1).
- Supabase documentation read through Context7 on 2026-12-15 (`/websites/supabase`, `/supabase/auth`):
  - Supabase MFA factors are **TOTP** (stable), **phone** and **WebAuthn** (experimental); there is **no e-mail factor**. Supabase's
    own e-mail OTP / magic link (`POST /otp`) is a **first** sign-in method (result `aal1`), not a second factor, and with
    `create_user: false` it still sends a sign-in link to an **existing** user. `POST /recover` (password reset e-mail) is public.
  - A **Send Email Hook** can replace Supabase's own e-mail sending; when the hook answers with an error, Supabase returns that error
    to the caller and sends nothing. Notification e-mails for "password changed" and "MFA factor enrolled" exist
    (`GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED`, `…_MFA_FACTOR_ENROLLED_ENABLED`, default off) and pass through the hook
    with their own action type. **Not verified:** whether these switches and the hook are available on the hosted **free** plan.
  - Password settings: minimum length, required characters and **leaked-password protection (HaveIBeenPwned)**; the documentation
    says leaked-password protection is **"available on the Pro Plan and above"**. Staging is on the **free plan**
    (`docs/08-qa-uat/staging-status.md`). The check is applied by Supabase on sign-up, on the user's own password update
    (`PUT /user`) and on admin user creation; the **admin update** (`PUT /admin/users/{id}`) does **not** run it (source
    `internal/api/password.go`, `admin.go`). On an HIBP outage Supabase lets the password through unless "fail closed" is set.
  - A password change through `PUT /user` with a session signs out the user's **other** provider sessions; through the admin API it
    signs out **all** of them. `same_password` is refused. (The app keeps its own sessions, so it must end them itself.)

## 3. Proposed change

### 3.1 Rules (proposed answers of §7 included)

| Topic | Before (CR-016 as approved; PR #88 as built) | After (CR-017) |
|---|---|---|
| Second step | Required unless the owner turned it off; off = password alone (RULE-088) | **RULE-089:** every sign-in, every re-authentication, turning the app on or off and changing the password need the password **and** a code. **The password alone never signs in and never re-authenticates.** Methods: **e-mail code** (always available) and **authenticator app code** (only when the owner turned the app on). Recovery codes are no longer used (Q-7) |
| E-mail code | — | **RULE-090:** 6 random digits; valid **10 minutes**; single use; only the latest code of a purpose is valid; bound to its purpose and to its sign-in attempt or session; **5 wrong entries end the code**; each wrong entry counts towards the lockout (RULE-066); sent **only** after a correct password (sign-in) or from a signed-in session (other purposes); "Send a new code" after **60 seconds**; at most **5 codes per account in any 60 minutes**; sent at once to the verified address; the e-mail says what the code is for, when it expires, and holds no link; the code is not in the subject; stored only as a keyed hash; if the e-mail cannot be sent the owner is told and **nothing** falls back to the password alone |
| Authenticator app | "Second factor" on by default, off allowed (RULE-088) | **RULE-091:** the app is **optional, off by default** for a new account. Turning **on**: password + e-mail code, then QR code + first app code. Turning **off**: warning + password + a code (app **or** e-mail, so a lost phone is no problem). Both: alert e-mail (forced) and in-app alert, activity entry; **other sessions stay signed in** (Q-12, reverses CR-016 Q-12). No recovery codes. "Delete everything" keeps the setting. Existing owner with a verified app keeps it on (Q-9) |
| First sign-in of a new account | Enrol the app at first sign-in (CR-016 Q-11) | Password + e-mail code; **no forced enrolment**; Settings → Security suggests the app (Q-8). **Supersedes CR-016 Q-11** |
| Change password | Not available | **RULE-092:** Settings → Security → Change password: current password, a code (e-mail or app), new password twice. Policy: **at least 12 characters**, at most 64 (P), different from the current one, not a known leaked password, any characters (Arabic, spaces), no composition rules. On success: **every session ends, including the current one**; alert e-mail and in-app alert; activity entry `password_changed`; Telegram links stay (Q-16). Failures count towards RULE-066. No "forgot password" in v1 (Q-18) |
| Delete everything | Re-authentication and phrase; nothing listed | **RULE-093:** the dialog shows the full list of what is removed and what stays **before** the phrase; all or nothing (no ticks, Q-21); the account, e-mail address, password, authenticator setting and this session stay (SEC-023) |
| Password minimum | 8 characters (RULE-065, CR-005) | **12** for every new password (change password and `owner:create`); an existing shorter password works until changed, and the app shows a reminder after sign-in (Q-19) |

**CR-016 items superseded by CR-017** (kept in the documents, marked "Superseded by CR-017"):
- **RULE-088** (optional second factor, password-only when off) → RULE-089 + RULE-091.
- **CR-016 Q-11** (on by default, enrol at first sign-in) → Q-8 here.
- **CR-016 Q-12** (other sessions signed out on a change) → Q-12 here (they stay signed in).
- **CR-016 Q-13 / Q-14** (turning off needs password + current app code, recovery codes cancelled; turning on gives 10 new recovery
  codes) → Q-10, Q-11 and Q-7 here.
- FR-112, US-096, UC-025, P-14 are **rewritten** for the authenticator app; TC-314, TC-315, TC-316, TC-318 are **superseded** by
  TC-338..TC-341; TC-317 stays and is updated; EC-105 and EC-106 are rewritten.

New edge cases (BRD §7): **EC-110** e-mail cannot be sent; **EC-111** code or sign-in attempt expired; **EC-112** old or used code;
**EC-113** new code asked too soon or too often; **EC-114** code used for another purpose or another sign-in attempt; **EC-115**
lockout while a code is pending; **EC-116** mailbox lost or bouncing; **EC-117** code typed with spaces or Arabic-Indic digits;
**EC-118** an authenticator added directly at the identity provider; **EC-119** app "on" without a factor at the identity provider;
**EC-120** new-password boundaries; **EC-121** leaked-password check unavailable; **EC-122** wrong current password or code on
change password; **EC-123** other sessions, tabs, re-authentication tokens and Telegram on change password; **EC-124** password
changed at the identity provider but sessions not ended; **EC-125** two password changes at once; **EC-126** password changed
outside the app / forgotten password; **EC-127** a new kind of data must appear in the delete list; **EC-128** delete everything
with the app on; **EC-129** new account whose e-mail cannot receive the code; **EC-130** existing owner with an app and recovery
codes at the update; **EC-131** phone lost while the app is on.

### 3.2 Exact text changes

| Document | Section | Before | After |
|---|---|---|---|
| `03-analysis/BRD.md` | Version table | last row 0.10 (CR-016) | row **0.11** (CR-017) |
| `03-analysis/BRD.md` | BR-018, BR-020 | CR-016 notes | CR-017 notes (delete list; two steps always, change password) |
| `03-analysis/BRD.md` | RULE-062, RULE-063, RULE-065, RULE-066 | as approved | CR-017 sentences: RULE-062 → RULE-093; RULE-063 "password only when off" superseded (always password + code); RULE-065 "unless turned off" superseded, minimum 12 for new passwords; RULE-066 counts e-mail-code failures, no code while locked |
| `03-analysis/BRD.md` | RULE-088 | CR-016 text | Marked **Superseded by CR-017** (text kept, struck through) |
| `03-analysis/BRD.md` | New §6.17 "Sign-in security (CR-017)" | — | **RULE-089..RULE-093** |
| `03-analysis/BRD.md` | §7 Edge cases | ends at EC-109; EC-105, EC-106 | **EC-110..EC-131**; EC-105, EC-106 rewritten |
| `03-analysis/BRD.md` | §9 Constraints, §10 Dependencies, §12 | — | e-mail delivery is now on the sign-in path; **OQ-26** |
| `03-analysis/PRD.md` | Version table; FR-063, FR-065, FR-067, FR-112; NFR-004; new FR-114, FR-115, NFR-024; §7 screens 1 and 9 | — | row **0.12**; amendments; **FR-114** second step with an e-mailed code; **FR-115** change password; **NFR-024** e-mail code delivery |
| `03-analysis/use-cases.md` | UC-001, UC-021, UC-025, new UC-026, overview | — | UC-001 main flow with the e-mail code; UC-021 delete list; UC-025 rewritten ("Turn the authenticator app on or off"); **UC-026** Change password |
| `03-analysis/process-diagrams.md` | P-09; P-14; new P-15, P-16 | — | P-09 list step; P-14 rewritten; **P-15** sign-in as-is / to-be; **P-16** change password |
| `03-analysis/user-stories.md` | US-001, US-056, US-096; new US-098, US-099; epic table | — | **US-098** sign in with an e-mailed code; **US-099** change my password; US-096 rewritten; US-001 and US-056 scenarios |
| `03-analysis/test-cases.md` | Intro; TC-001, TC-172, TC-314..TC-318; new §14b | ends at TC-323 | **TC-324..TC-350** (§3.3); TC-314, TC-315, TC-316, TC-318 superseded; TC-317 updated |
| `03-analysis/impact-analysis.md` | §1; §2 | R-17 | rows "Sign-in security (CR-017)", "Change password", "Delete everything list"; R-17 updated; **R-19**, **R-20**, **R-21** |
| `04-design/adr/ADR-004-auth.md` | New amendment (CR-017) | CR-016 amendment | E-mail code issued by the app (options table), methods, authenticator app, change password, sessions, recovery codes dropped, bypass analysis, hardening checklist. Marks the CR-016 amendment superseded where they differ |
| `04-design/adr/ADR-011-email.md` | New amendment (CR-017) | — | Security codes sent at once (not queued); Send Email Hook that refuses Supabase's own sign-in link and reset e-mails |
| `04-design/adr/ADR-016-tenancy-ready-data-model.md` | New amendment (CR-017) | CR-016 amendment | `aal2` policies unchanged; an e-mail code never creates a provider AAL2 token; `app_user.totp_enabled` per person, not writable through the Data API |
| `04-design/openapi.yaml` | `info`; API-002, API-003, API-004, API-005, API-007, API-008, API-104, API-117..API-119; schemas; new API-120..API-123 | 0.5.0, 119 operations | **0.6.0**, 123 operations (§3.4) |
| `04-design/api-documentation.md` | Version table; §1 conventions; §2 error codes; §3.2; API-104; API-123 (webhooks) | row 0.13 | row **0.14**; `EMAIL_CODE_NOT_SENT`, `PASSWORD_TOO_WEAK` (when built); entries for every changed and new operation |
| `04-design/data-model.md` | Version table; §2.9; new §2.10; §5; §6 | row 0.13 | row **0.14**; §2.9 `second_factor_enabled` superseded; **§2.10**: `app_user.totp_enabled`, `ops.auth_email_code`, `ops.mfa_recovery_code` removed, challenge purposes, activity events, delete everything keeps the setting. **Designed, not applied** |
| `04-design/api-sequence-diagrams.md` | Sign-in, re-authentication, change password | as approved | **Not changed in this CR** (CR-016 convention): the build PRs update the sign-in, re-authentication, authenticator and change-password sequences with the code; the API documentation describes the steps |
| `traceability-matrix.md` | Intro; §1; §2; §4; §5; §16 note; new §17 | — | new and changed links; §17 map; counts |
| `backlog/v2-backlog.md` | ENH-009 | In CR-016 | reworked by CR-017 |
| `gates/03-analysis.approved` | `revision` | 12 | **13** |
| `gates/04-design.approved` | `revision` | 13 | **14** |

### 3.3 New and changed test cases

Highest TC before this CR: TC-323 (CR-016), also on the PR #88 branch (checked by `grep`).

| TC | Covers | What it proves | Automation |
|---|---|---|---|
| TC-324 | US-098, FR-114, RULE-089, RULE-090 | Sign-in with password + e-mailed code (app off, default): the code is e-mailed at once after the correct password, verified by itself after six digits; session; activity `sign_in` with method `email_code`; e-mail content (purpose, expiry, no link, code not in the subject, owner's language) | Integration + E2E |
| TC-325 | RULE-089, NFR-004, US-001 | **The password alone never signs in or re-authenticates**, with the app on and off: API-002 never creates a session; API-003 without a code, API-007 without a code, API-117, API-118 and API-122 without a code are refused | Security (Integration) |
| TC-326 | RULE-090, EC-111 | Boundaries: code used at 9 min 59 s works, at 10 min 00 s refused ("expired, send a new code"); sign-in attempt closes 10 minutes after the last code and at most 30 minutes after the password | Integration (clock) |
| TC-327 | RULE-090, EC-112 | A used code cannot be used again; after "Send a new code" the older code is refused | Integration |
| TC-328 | RULE-090, RULE-066, EC-115 | 5 wrong codes end the code and lock sign-in (5 failures in 15 minutes); while locked no code is sent or accepted; asking for a code is not a failure | Integration |
| TC-329 | RULE-090, EC-113 | "Send a new code" at 59 s refused with the wait time, at 60 s sent; the 6th code within 60 minutes refused until the oldest is 60 minutes old; not counted as failures | Integration |
| TC-330 | RULE-090, EC-114 | A sign-in code does not work for re-authentication, change password or the app switch, and vice versa; the code of sign-in attempt A does not work for attempt B (two browsers) | Integration |
| TC-331 | RULE-090, NFR-024, EC-110, EC-116 | Mail service refuses or times out: `503 EMAIL_CODE_NOT_SENT`, no usable code, message offers "try again" and (app on) "use the app"; **no password-only fallback**; a later bounce gives an in-app alert | Integration |
| TC-332 | RULE-089, US-098, US-001 | App on: sign-in and re-authentication offer the app code first and "E-mail me a code instead"; no e-mail is sent until asked; both methods work; a wrong app code counts | Integration + E2E |
| TC-333 | RULE-089, RULE-063, US-056, US-055, US-002 | Re-authentication always needs a code: export, delete everything, AI keys, Telegram linking, with the app off (e-mail code) and on (either) | Integration |
| TC-334 | RULE-091, US-098, EC-129 | New account: first sign-in with password + e-mailed code, no app set-up asked; Settings shows the suggestion; an unverified or undeliverable address cannot finish sign-in and says so | Integration + E2E |
| TC-335 | RULE-091, EC-130 | Update of existing data (staging copy): owner with a verified app → app on; recovery codes deleted; owner without a factor → app off; both sign in afterwards; the staging smoke test still signs in with its app secret | Integration (migration) + Manual (staging) |
| TC-336 | RULE-090, EC-117 | Code typed with spaces, pasted, in Arabic-Indic or Persian digits → accepted; the screen offers no recovery-code option | E2E |
| TC-337 | RULE-089, NFR-004, EC-118, SEC-019 | Direct identity-provider access: (a) the password at Supabase Auth directly gives no app session and its AAL1 token reads nothing through the Data API; (b) Supabase's own sign-in link and reset e-mail are refused (Send Email Hook); (c) a TOTP factor enrolled directly while the app is off is removed at the next sign-in, with alert and activity entry; (d) the app never calls Supabase's e-mail OTP | Security (Supabase stack in CI) + Manual (hosted settings) |
| TC-338 | RULE-091, US-096, FR-112, EC-105 | Turn the app on: password + e-mail code, QR code, first app code; setting on; **no recovery codes**; **other sessions stay signed in**; alert e-mail and in-app alert; activity `mfa_enrolled` | Integration + E2E |
| TC-339 | RULE-091, US-096, EC-131 | Turn the app off: warning accepted; password + app code, and again with password + **e-mail** code (lost phone); every verified factor removed; other sessions stay; alert; activity `mfa_disabled`; next sign-in by e-mail code | Integration + E2E |
| TC-340 | RULE-091, EC-103, EC-104, EC-106 | Wrong password or code when turning on or off: refused, counted, unchanged; alert e-mail fails: change stands, in-app alert and activity written, e-mail retried; set-up abandoned: stays off | Integration |
| TC-341 | RULE-091, EC-119, SEC-020 | Setting on but no verified factor at the provider → repaired to off at the next sign-in with an alert and activity entry; a leftover verified factor is removed before a new set-up (SEC-020 fix kept) | Integration |
| TC-342 | RULE-092, US-099, FR-115, EC-123 | Change password: current password + code + new password twice; **every session ends including the current one**; the page goes to sign-in; the new password works and the old does not; re-authentication tokens die; the other browser's next request is `401`; Telegram link still works; alert e-mail and in-app alert; activity `password_changed` | Integration + E2E |
| TC-343 | RULE-092, EC-120, EC-121 | Policy: 11 characters refused, 12 accepted, 64 accepted, 65 refused; same as current refused; the two new fields differ → not sent; a known leaked password refused; Arabic letters and spaces accepted; leaked-password check unreachable → accepted with a warning and logged (Q-17) | Integration (fake check) + Unit |
| TC-344 | RULE-092, RULE-066, EC-122 | Wrong current password or wrong code: refused, counted, password unchanged, sessions unchanged; 5 failures lock | Integration |
| TC-345 | RULE-092, EC-124, EC-125 | Identity provider accepted the new password but the database step failed: sessions still end through the retried job within 1 minute, the owner is told to sign in; two changes at once: exactly one succeeds | Integration |
| TC-346 | RULE-092, RULE-066, RULE-042, SEC-022 | Alert texts (Arabic and English): lockout and "Telegram linked" point to Settings → Security → Change password; "password changed", "app turned on", "app turned off" texts as in §3.5 | Unit (messages) + Manual (read) |
| TC-347 | RULE-092, EC-126 | No "Forgot password" link or endpoint; Supabase's reset e-mail refused (hook); runbook C-14 reset on staging works and every app session is ended by its last step | Manual (staging) + Integration |
| TC-348 | RULE-093, US-056, FR-065, EC-127 | The delete dialog shows the full list (removed / stays) in Arabic and English before the phrase; guard test: every table emptied by "delete everything" belongs to a listed category | Unit (guard) + E2E |
| TC-349 | RULE-093, RULE-091, EC-128, SEC-023 | After "delete everything" with the app on: setting and factor kept, password unchanged, sign-in works with the app and with an e-mail code | Integration |
| TC-350 | NFR-024 | 20 e-mailed codes on staging with the production sender: p95 arrival ≤ 60 s (P); every request answered within 10 s or reported as not sent | Manual (staging) |

Updated: **TC-001** (password + e-mailed code by default; app code when on), **TC-172** (list shown, authenticator kept), **TC-211**
(no recovery-code option), **TC-317** (column `totp_enabled`; an e-mail code never yields a provider AAL2 token). **Superseded:**
TC-314, TC-315, TC-316, TC-318 (by TC-338..TC-341 and TC-325).

### 3.4 Design summary (ADR-004 amendment CR-017; details in the design documents)

**How the e-mail code is built (SEC-019).** Options compared:

| Option | Result |
|---|---|
| A. Supabase e-mail OTP / magic link (`POST /otp`, `verifyOtp`) | **Rejected.** It is a **first** sign-in method (AAL1), not a second step. Anyone could ask Supabase directly for a link to the owner's address and sign in at Supabase **without the password**. Our server would have to trust a Supabase result it did not start |
| B. Supabase MFA "phone" factor with a custom sender | **Rejected.** It is for phone numbers (SMS / WhatsApp); there is no e-mail factor in Supabase MFA |
| **C. App-issued code (P)** | The app makes the code, stores only its keyed hash in `ops.auth_email_code`, sends it through the existing Resend adapter (ADR-011) and checks it itself, after Supabase accepted the password. Nothing at Supabase can produce or verify this code, so it cannot be skipped there |

Why option C cannot be bypassed: "signed in" is decided by **our** session table, which is created only by API-003 after (1) Supabase
accepted the password and (2) our server accepted the e-mail or app code. A Supabase session obtained directly (password at
`/token`) is **AAL1**, gives no app session, and reads nothing through the Data API (restrictive `<table>_require_aal2` policies,
CR-007; Data API off, C-1). The e-mail code never creates an AAL2 Supabase token (only a verified TOTP factor can). Remaining
direct paths and their controls:

| Direct path at Supabase Auth | Control |
|---|---|
| Password guessing at `/token` (skips RULE-066) | C-2 lowest Auth rate limits; C-4 minimum length and leaked-password check; a correct guess still needs the e-mail or app code in the app |
| Supabase sign-in link (`/otp`) or reset e-mail (`/recover`) to the owner's mailbox | **C-15 (new, P):** a Send Email Hook pointing to the app that **refuses** these actions, so Supabase sends nothing and returns an error. The app never needs them |
| Enrolling a TOTP factor directly while the app is off (AAL1 suffices when no verified factor exists) → AAL2 token | C-1 (Data API off) makes the token useless; the app removes an unknown verified factor at the next sign-in and alerts the owner (EC-118); turning the app on removes stale factors first (SEC-020 fix) |
| Changing the password directly with a Supabase session (`PUT /user`) | Needs the password already; C-16 (new, P): Supabase's "password changed" and "factor enrolled" notification e-mails on (if the plan allows), delivered through the hook; runbook C-14 ends every app session after a dashboard reset (EC-126) |

**Production precondition (P, Q-14):** C-1 (Data API off / no exposed schemas), C-2 (lowest Auth rate limits), C-4 (minimum length 12;
leaked-password protection where the plan offers it, otherwise the app's own check of §3.6), C-15 (hook refusing Supabase sign-in
links and reset e-mails), C-16 (Supabase notifications, if available) are done on production **before the first production sign-in**,
and on staging **before the reworked A5 is deployed there** (staging already has the Data API off). The phase 07 re-review checks them.

**Contract (openapi.yaml 0.6.0, 123 operations).** New: **API-120** `POST /auth/mfa/email-code` (send or resend the sign-in code,
challenge token), **API-121** `POST /auth/email-code` (send a code for re-authentication, change password or the app switch,
signed-in), **API-122** `POST /auth/password` (change password), **API-123** `POST /webhooks/auth-email` (the Send Email Hook of
C-15: refuses Supabase's own sign-in links and reset e-mails with the hook error format; answers notification types and raises the
app's own alert, C-16). Changed: API-002 (`SignInChallenge` gains `methods`, `emailCodeSent`,
`emailHint`, `codeExpiresAt`, `resendAvailableAt`; `signedIn` removed: the password alone never signs in), API-003 (`method`), API-007
(`code` required again, `method`), API-008 (`Me.authenticatorAppEnabled` replaces the unshipped `secondFactorEnabled`), API-104
(description), API-117 (`AuthenticatorOffRequest` with `method`; response `AuthenticatorState`), API-118 (password **and** e-mail
code), API-119 (no recovery codes; response `AuthenticatorState`). **Deprecated:** API-004, API-005 (no enrolment during sign-in;
the routes are removed by the rework). New error codes, listed as "CR-017 (when built)" until they are in the error catalogue:
`EMAIL_CODE_NOT_SENT` (503) and `PASSWORD_TOO_WEAK` (422, `reasons`). New fields are optional until the rework ships them, so the
contract tests stay green (CR-016 convention). Removing API-004/API-005 and making `code` required are not additive changes in v1;
they stay in `/api/v1` because the only client is the app's own web front end, deployed together with the server in one build (no
other client exists), so no `/api/v2` is needed (§7 Q-25).

**Data (designed, not applied).** `app_user.totp_enabled boolean not null default false` replaces the never-applied
`second_factor_enabled` (the A5 migration `20261215000000_optional_second_factor.sql` is rewritten before it is applied anywhere);
new table `ops.auth_email_code`; `ops.mfa_recovery_code` dropped; `ops.auth_challenge.purpose` values `sign_in`, `authenticator_on`;
`activity_log.event` gains `mfa_disabled` and `password_changed`. Details in data-model.md §2.10.

### 3.5 Alert and screen texts (English; Arabic written in the build and shown to the owner in the PR)

| Where | Text (P) |
|---|---|
| E-mail code, subject | "Your MoaazTech Squad sign-in code" (other purposes: "… confirmation code") — never the code itself |
| E-mail code, body | "Your code is **123456**. It is for: signing in / confirming a sensitive action / changing your password / turning the authenticator app on / off. It expires at 14:32 (your time zone) and works once. If this was not you, someone knows your password: change it in Settings → Security." No link |
| Lockout alert (SEC-022) | "If this was not you, sign in after the lock ends and change your password in Settings → Security." |
| Telegram linked (SEC-022) | "… If this was not you, unlink it in Settings now and change your password in Settings → Security." |
| Password changed | "Your password was changed and every session was signed out. If this was not you, someone has your password and access to your e-mail or authenticator app: secure your mailbox and follow the account recovery steps (operations runbook)." |
| Authenticator app turned on | "The authenticator app was turned on for your account. You can now sign in with an app code or an e-mailed code. If this was not you, change your password in Settings → Security and turn the app off." |
| Authenticator app turned off | "The authenticator app was turned off. Sign-in now uses a code sent to this e-mail address. If this was not you, change your password in Settings → Security." |
| Turn-off warning | "Without the app, sign-in uses a code sent to your e-mail. Anyone who has your password and can read your e-mail can then sign in. Keep your mailbox protected." |
| App on, honest note | "With the app on you can sign in with an app code **or** an e-mailed code. The e-mail code stays available, so your account is still only as safe as your mailbox." |
| Reminder after sign-in (Q-19) | "Your password is shorter than 12 characters. Change it in Settings → Security." |
| Delete-everything list | §3.7 |

### 3.6 Change password: how it works (ADR-004 amendment CR-017)

1. API-122 receives `currentPassword`, `newPassword`, `code`, `method` with the session cookie and the CSRF header (the "repeat" field
   is checked in the browser only). Lockout checked first (RULE-066).
2. The server checks the current password at Supabase (`signInWithPassword`); a failure counts towards RULE-066.
3. It checks the code (e-mail code of purpose `change_password`, or the app code); a failure counts.
4. Policy: 12..64 characters (P), not equal to the current one, leaked-password check: Supabase's own check when the plan has it;
   otherwise (free plan, staging today) **the app's own check (P)** against the Pwned Passwords range service (only the first 5
   characters of the SHA-1 hash leave the server, k-anonymity); unreachable → accepted with a warning and a log line (Q-17).
5. The new password is set with the **user's own** Supabase update (`PUT /user` with the provider session of step 2), so Supabase's
   policy and leaked-password check also apply (the admin update would skip them). Supabase refusals (`weak_password`,
   `same_password`) become `422 PASSWORD_TOO_WEAK` with `reasons`.
6. One transaction: every `ops.user_session` of the owner revoked (**including the current one**), `reauth_grant` rows gone with
   them, open challenges and e-mail codes closed, activity `password_changed`, security alert (in-app + forced e-mail, retried).
   If this step fails after step 5, a retried job ends the sessions (EC-124). Provider sessions signed out.
7. Answer `200 {signedOut: true}` and the session cookie is cleared; the browser goes to the sign-in page with "Password changed. Sign
   in with your new password."

### 3.7 "Delete everything": the list (RULE-093)

Built from the purge list in `src/modules/privacy/account-data.ts` (`PURGE_ORDER`, `KEPT_AFTER_DELETE`), grouped for the owner:

| Removed | Stays |
|---|---|
| Conversations, their messages, sources, ratings and chat attachments | Your account and e-mail address |
| Knowledge: knowledge files, knowledge items and suggestions | Your password |
| Coordinator: notes, reminders and tasks | Your sign-in settings: the authenticator app (on or off) and its link to your phone (SEC-023) |
| Meetings: recordings, transcripts and minutes | This session (you stay signed in); other sessions are signed out |
| Daily reports, scheduled tracking tasks and their runs | The 8 built-in agents, back to their original setup |
| Notifications and their history | Default settings in your current language |
| Your custom agents and every change to the built-in agents (instructions, aliases, colours) | A receipt of this deletion and one activity entry "Delete everything" |
| AI connections and keys, usage figures, budget alerts | |
| Telegram links and linking codes | |
| Data exports (ready or pending) | |
| Security activity log, data-transfer acknowledgements, notification choices, your display name | |
| Stored files (removed by a background job); backups are purged within 30 days | |

A guard test fails the build when a table is emptied by "delete everything" but is in no listed category (EC-127, TC-348).

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | RULE-089..RULE-093, EC-110..EC-131, FR-114, FR-115, NFR-024, UC-026, US-098, US-099, TC-324..TC-350 added; BR-018, BR-020, RULE-062, RULE-063, RULE-065, RULE-066, FR-063, FR-065, FR-067, FR-112, NFR-004, UC-001, UC-021, UC-025, US-001, US-056, US-096, EC-105, EC-106, TC-001, TC-172, TC-211, TC-317 updated; RULE-088, TC-314, TC-315, TC-316, TC-318 superseded. 350 TCs (4 superseded); 90 v1 business rules (89 in force, RULE-088 superseded); 128 edge cases; 87 FRs; 76 user stories; 24 NFRs |
| Design / API / data model | Contract **0.6.0**, 123 operations: API-120..API-123 new; API-002, 003, 007, 008, 104, 117..119 changed; API-004, API-005 deprecated. Data: `app_user.totp_enabled`, `ops.auth_email_code`, `mfa_recovery_code` dropped, challenge purposes, activity events. **Designed, not applied**; the A5 migration is rewritten before it is applied anywhere. ADR-004, ADR-011, ADR-016 amendments |
| Security | Removes the password-only state (SEC-018 reduced: second step always, but the e-mail code makes the account as safe as the mailbox; residual stated in R-19). Closes SEC-022 (change password), SEC-023 (setting kept), SEC-026 (no session revocation on the app switch, so nothing to expire). SEC-019 handled by app-issued codes plus C-1, C-2, C-4, C-15, C-16. **Needs the phase 07 re-review before PR #88 and the change-password PR are merged** |
| Privacy | The owner's e-mail address now also receives sign-in codes (already the alert address, RULE-046). The leaked-password check sends only a 5-character hash prefix. No new personal data; `auth_email_code` rows are deleted after 24 hours (P) |
| Operations / cost | Sign-in now depends on e-mail delivery when the app is off (R-20). Resend free plan: 100 e-mails a day (ADR-011, not re-verified); codes are limited to 5 per hour. Production needs the sending domain (C-10). No new paid service |
| Code already written | PR #88 (A5) reworked: the password-only path, recovery codes on/off and session revocation on the app switch are removed; the SEC-020, SEC-021, SEC-024 fixes and the column grants are kept and renamed. New code: e-mail codes, change password, delete list. §8 |
| Owner effort | Answer §7; approve the staging migration; set the Supabase options C-15/C-16 (and C-1, C-2, C-4 on production); protect the mailbox with its own 2-step sign-in; read the Arabic texts in the PR |
| Schedule | Rework B1..B4 with security re-review (§8). Production stays on hold until the owner says all enhancements are done |

## 5. Affected IDs

Changed: BR-018, BR-020, RULE-062, RULE-063, RULE-065, RULE-066, EC-105, EC-106, FR-063, FR-065, FR-067, FR-112, NFR-004, UC-001,
UC-021, UC-025, US-001, US-056, US-096, TC-001, TC-172, TC-211, TC-317, API-002, API-003, API-007, API-008, API-104, API-117, API-118,
API-119, ADR-004, ADR-011, ADR-016 (amendments), P-09, P-14, R-17. Superseded: RULE-088, TC-314, TC-315, TC-316, TC-318, CR-016 Q-11,
Q-12, Q-13, Q-14. Deprecated: API-004, API-005. New: RULE-089, RULE-090, RULE-091, RULE-092, RULE-093, EC-110..EC-131, FR-114, FR-115,
NFR-024, UC-026, US-098, US-099, TC-324..TC-350, API-120, API-121, API-122, API-123, P-15, P-16, R-19, R-20, R-21, OQ-26. Security findings:
SEC-018, SEC-019, SEC-020 (fix kept), SEC-021 (fix kept), SEC-022, SEC-023, SEC-024 (fix kept, text updated), SEC-025 (deploy order
kept), SEC-026. Linked, unchanged: RULE-042, RULE-046, RULE-050, RULE-072, NFR-021, SEC-001, SEC-009, TD-062, ENH-009.

## 6. Out of scope

- **"Forgot password" (self-service reset):** not in v1 (Q-18). The owner is also the operator and resets in the Supabase dashboard
  (runbook C-14). For Wave C (customers): a reset by e-mailed link **and** a code, plus the app code when the app is on.
- **"App only" (refuse e-mail codes when the app is on):** not now (Q-2); a later small CR if wanted.
- Changing the account e-mail address; passkeys (WebAuthn); SMS codes; per-organisation enforcement (Wave C); choosing which
  categories "delete everything" removes (Q-21).
- **Delete account (ENH-014):** stays in Wave C (CR-016).

## 7. Open questions for the owner

Merging this PR accepts the proposed answers unless you answer otherwise in the PR.

| # | Question | Proposed answer (P) |
|---|---|---|
| Q-1 | Is our reading of your SEC-018 decision right: the password alone never signs in; by default password + a code e-mailed to your verified address; the authenticator app is optional and off by default; when it is on, each sign-in and re-authentication accepts either the app code or an e-mailed code? | **Yes** |
| Q-2 | Do you accept the trade-off that, with e-mail codes always accepted, the account is as safe as your mailbox (the app adds a second way in, not a stronger lock)? Do you want an extra "app only" option? | **Accept; no "app only" for now.** Protect the mailbox with its own 2-step sign-in. "App only" can be added later in a small CR |
| Q-3 | E-mail code rules | **6 digits, valid 10 minutes, usable once, only the newest code works, bound to its purpose and sign-in attempt; 5 wrong entries end the code; every wrong entry counts towards the lockout (5 in 15 minutes → 15 minutes locked + e-mail, RULE-066)** |
| Q-4 | Sending limits | Codes are sent **only after a correct password** (sign-in) or **from a signed-in session**; "Send a new code" after **60 seconds**; at most **5 codes per hour**; asking for a code is not a failure; while locked no code is sent |
| Q-5 | How long does the sign-in step stay open after the password? | **10 minutes after the last code was sent, and at most 30 minutes after the password**; then the password is asked again (was 5 minutes) |
| Q-6 | What if e-mail is down or slow? | The app says the code could not be sent; you try again or, if it is on, use the app. **Never the password alone.** If you need to sign in even when e-mail fails, turn the app on as a backup |
| Q-7 | Recovery codes: still needed? | **No; they are removed** (existing ones deleted). A lost phone is covered by the e-mail code; a lost mailbox is covered by the app when it is on; both lost: the operator steps (runbook C-14) |
| Q-8 | First sign-in of a new account (replaces CR-016 Q-11) | Password + e-mailed code; **no forced app set-up**; Settings → Security shows "Add an authenticator app" as a suggestion |
| Q-9 | Your staging account has the app verified today and 10 recovery codes | **The app stays on** (you can also use e-mail codes); the recovery codes are deleted; the staging smoke test keeps signing in with its app secret |
| Q-10 | Turning the app on | Password **and** an e-mailed code, then QR code and the first app code; alert e-mail and in-app alert; activity entry; **no** recovery codes; other sessions stay |
| Q-11 | Turning the app off: what is required now? | Read and accept the warning, then password **and** a code from the app **or** from e-mail (so a lost phone is no problem); every app factor is removed at the identity provider; alert e-mail and in-app alert; activity entry; other sessions stay |
| Q-12 | Sessions when the app is turned on or off (reverses CR-016 Q-12, your decision) | **Other sessions are not signed out**; alert e-mail and activity entry kept |
| Q-13 | How is the e-mail code built? | **By the app**, not with Supabase's e-mail sign-in (that would be a password-free login, open to direct use). Supabase's own sign-in link and reset e-mails are switched off through a "Send Email Hook" that refuses them (C-15). An app factor added directly at Supabase is removed at the next sign-in and you are alerted |
| Q-14 | Supabase settings as a production precondition | **Yes:** C-1, C-2, C-4, C-15 and (if the plan allows) C-16 done on production before the first production sign-in, and on staging before the reworked A5 is deployed there. Leaked-password protection is a Supabase **Pro** feature; on the free plan the app checks new passwords itself |
| Q-15 | Change password: fields and policy | Current password, a code (e-mail or app), new password twice; **12 to 64 characters**, any characters (Arabic, spaces), different from the current one, not a known leaked password; no "must contain a symbol" rules |
| Q-16 | After a successful change | **Every session ends, including this one** (your words: "force logout the sessions and re login again"); you sign in with the new password; alert e-mail; activity entry. **Telegram links stay** (they are not sessions; the alert says how to unlink) |
| Q-17 | The leaked-password list cannot be reached | **Accept the new password with a warning**, and log it; refusing would block an urgent change |
| Q-18 | "Forgot password" in v1? | **No.** Only you use v1; the reset is done in the Supabase dashboard (runbook C-14, which also signs out every app session). Self-service reset comes with customers (Wave C): e-mailed link **and** code, plus the app code if on |
| Q-19 | Your current password may be shorter than 12 characters | It keeps working; after sign-in the app shows a reminder to change it (the app sees the length only at sign-in, never stores it) |
| Q-20 | Alert texts that say "change your password" (SEC-022) | Reworded to point to **Settings → Security → Change password**; new texts in §3.5 |
| Q-21 | "Delete everything": tick which categories to remove? | **No, all or nothing.** The dialog lists everything that goes and what stays (§3.7). Deleting single items is already possible (Trash) |
| Q-22 | Does "delete everything" keep the sign-in settings? (SEC-023) | **Yes:** account, e-mail, password, the app setting and its factor, and this session stay; other sessions are signed out (as today) |
| Q-23 | How is PR #88 reworked? | **In the same PR** (merge `main` into it, no rebase): slices B1 and B2; then change password (B3) and the delete list (B4) as separate PRs; the phase 07 re-review before each security merge (§8) |
| Q-24 | Staging | The rewritten migration and the Supabase hook on staging, **each with your approval at that moment** (CLAUDE.md §6) |
| Q-25 | Two contract changes are not "additive" (API-004/API-005 removed; a code always required). Keep them in `/api/v1`? | **Yes.** The only client is the app's own web front end, shipped together with the server, so nothing outside breaks; no `/api/v2` |

## 8. Build plan (after this CR is merged)

Models and effort follow CLAUDE.md §6; the main session states the choice in one line. IDs go in commit messages and test names.
PR #88 stays open and is reworked in place (merge `main`, no rebase, no force-push).

| Slice | Content | Model and effort | Tests |
|---|---|---|---|
| **B1** (PR #88) | Rewrite the A5 migration (never applied): `app_user.totp_enabled` (default false; true where a verified TOTP factor exists), column grants as in A5, `ops.auth_email_code`, drop `mfa_recovery_code`, challenge purposes, activity events. E-mail code service (keyed hash, limits, Resend sent at once, `EMAIL_CODE_NOT_SENT`); API-002, API-003, API-007, API-120, API-121, API-123 (hook endpoint, signature check, refusal, alert); remove the password-only path and recovery codes; sign-in screen with "E-mail me a code instead"; repair of out-of-step factors (EC-118, EC-119); `openapi.yaml` new fields made required and new error codes added to the catalogue; sequence diagrams for sign-in and re-authentication | **Strongest model, high** (authentication, migration) | TC-324..TC-337, TC-001, TC-211, TC-317 |
| **B2** (PR #88) | Authenticator app on/off: API-117..API-119 reworked (keep the SEC-020, SEC-021, SEC-024 fixes; no session revocation; no recovery codes; e-mail code on turn-on; either code on turn-off), Settings → Security texts (§3.5), `Me.authenticatorAppEnabled`, remove API-004/API-005; sequence diagram | **Strongest model, high** | TC-338..TC-341 |
| **B1/B2 review** | **Phase 07 re-review of PR #88 before merge**: RULE-089..RULE-091, SEC-018 restated, SEC-019 controls, SEC-023, SEC-026 closed, NFR-004 / ASVS wording for e-mail codes (to verify: NIST SP 800-63B, which ASVS level 2 follows, restricts e-mail as an out-of-band authenticator), hosted settings C-1, C-2, C-4, C-15, C-16 checklist | Strongest, high | `security-review.md` §8 updated; TC-317, TC-325, TC-337 evidence |
| **B3** (new PR) | Change password: API-122, policy and leaked-password check (Supabase or the app's own), `PUT /user` with the provider session, revoke every session, alert, activity `password_changed`, retried revocation job, Settings → Security form; alert wording (SEC-022); `owner:create` minimum 12; reminder for short passwords; runbook C-14 text | **Strongest model, high** (authentication) | TC-342..TC-347 |
| **B3 review** | Phase 07 review of B3 before merge | Strongest, high | SEC findings for B3 |
| **B4** (new PR) | "Delete everything" list (§3.7) in Arabic and English, guard test against `PURGE_ORDER`; keep `totp_enabled` and the factor on delete (remove the reset to "on") | Cheaper model, medium | TC-348, TC-349, TC-172 |
| **B5** (owner + devops) | Supabase settings on staging (C-15 hook, C-16 if available) with the owner; production precondition list C-1, C-2, C-4, C-15, C-16 added to the phase 09 checklist and runbook C-14 | Cheaper model, medium (checklist and runbook text) | TC-337 (manual part), TC-347, TC-350 |

Order: B1 + B2 (PR #88) with the re-review, then B3, then B4 (the owner may reorder B3 and B4). The A5 deploy order of SEC-025 still
applies: the migration first, then the code. One helper agent at a time. Production deploy stays on hold. Each slice updates
`docs/05-development/progress.md` and the Code column of the traceability matrix.

## 9. Decision (owner)

Merging this CR PR approves the changes and the proposed answers in §7 that you did not change. Gate file(s) `revision:` bumped:
`03-analysis` 12 → **13**, `04-design` 13 → **14**.
