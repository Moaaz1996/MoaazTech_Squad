# Change Request CR-017 — Sign-in security: a code by e-mail instead of "password only", optional authenticator app, change password, forgot password, codes that never leak, and a "Delete everything" where you choose what goes

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-15 on the CR-016 slice A5 security review (PR #88, `docs/07-security/security-review.md` §8 on branch `feat/ENH-009-optional-mfa`: SEC-018..SEC-026, decisions D-A5-1..D-A5-3), and the owner's answers to §7 of this CR in chat on 2026-12-15. Written up by the business-analyst |
| Raised in phase | 08 (UAT) / pre-production, during the review of CR-016 slice A5 |
| Date | 2026-12-15 (first draft); 2026-12-15 (owner decisions on §7 applied) |
| Affects approved phase(s) | 03, 04 (and the approved CR-016: Q-11, Q-12, RULE-088, FR-112, US-096, UC-025, P-14, TC-314..TC-318) |
| Priority | High (PR #88 is on hold until this CR is merged; production stays on hold) |
| Status | Proposed. **Every question of §7 answered by the owner on 2026-12-15**; merging this PR approves the CR |

> **Summary for the owner**
>
> You answered every question of §7 on 2026-12-15. This CR turns your answers into rules, screens and tests. **No code is
> changed here**; PR #88 is reworked afterwards and three more PRs follow (§8).
>
> 1. **The password alone never opens your account (SEC-018).** After the password you always give a 6-digit code. By default
>    the app **e-mails you the code** (valid 10 minutes, usable once). The **authenticator app** is **optional and off by
>    default**. When it is on, after the password **you choose**: "E-mail me a code" or "Use my app".
>    **The honest trade-off:** while e-mailed codes are accepted, your account is **as safe as your mailbox**. Protect the
>    mailbox with its own 2-step sign-in.
> 2. **Codes never leak (new rule, your words).** No code (e-mail code, app code, reset code) ever appears in an answer of the
>    app, a page, a log, an error, analytics or the activity log. Only a scrambled fingerprint (hash) is stored. E-mail is the
>    only way a code travels. A test checks this.
> 3. **The authenticator app is a simple switch.** **On:** no password, no code; each time you switch it on you get a **new QR
>    code** (any old link to a phone is removed) and you type the first app code **once** to confirm the scan; until then it stays
>    off. **Off:** no warning, no password, no code. Switching never signs anyone out and sends **no e-mail**; only an activity
>    entry is written. Your reason: the e-mailed code still protects every sign-in. **What that means (honest):** someone who
>    sits at a computer where you are still signed in can switch the app on with their own phone or off, and you would only see it
>    in the activity log or in Settings; they still need your password and a code to sign in again (§7 Q-12).
> 4. **Change password, in your order.** Settings → Security → Change password: current password, new password, new password
>    again → the app checks them (8 to 64 characters, not your current one, not a known leaked password) → **then** a code is
>    sent (e-mail, or your app if it is on and you choose it) → typing it confirms the change. **Every session ends, including
>    this one**; you sign in again with the new password; you get an alert e-mail.
> 5. **Forgot password, now (not later).** Sign-in page → "Forgot password" → your e-mail → the app always answers the same way
>    (nobody can learn whether an address has an account) → a reset code is e-mailed → you type it → **if the app is on, also an
>    app code** → the new password twice → every session ends → you sign in with the new password; you get "your password was
>    reset" by e-mail. **Honest:** while the app is off, whoever can read your mailbox can reset your password and then sign in;
>    turning the app on closes that gap.
> 6. **8 characters is the minimum, for everyone.** If your current password is shorter, you can still sign in (password and
>    code), but the app then **makes you change it before anything else works** (the server blocks every other action).
> 7. **"Delete everything": you choose what goes.** A tick box per category (chats, knowledge, notes and tasks, reminders,
>    meetings, reports and tracking, notifications, agents, AI connections and keys, Telegram link, data exports, activity log,
>    preferences). Before you type the confirmation phrase you see exactly what will be removed and what stays. Your account,
>    e-mail, password and sign-in settings can never be removed this way. **No session is signed out**; other open windows show
>    the emptied data when they refresh.
>
> **Also handled:** the e-mailed code is made by the app, so nobody can skip it by talking to Supabase directly (SEC-019); the
> Supabase settings C-1, C-2, C-4, C-15, C-16 must be done **before production** (§3.4).

## 1. What is wrong or missing

**A. Password-only sign-in (SEC-018).** CR-016 (RULE-088, FR-112, US-096) lets the owner turn the second factor off, and then
"sign-in and re-authentication need only the password". PR #88 built that (`AuthService.signIn` returns `signedIn: true` after the
password; `reauthenticate` skips the code). The phase 07 review of A5 rated it Medium (CWE-308): with the factor off the account is
single-factor and NFR-004 (ASVS level 2) is not met. The owner decided on 2026-12-15: *"we can solve it with OTP sent to mail and MFA
is off by default, in case i switch it to on then user will have the ability to get OTP via mail or use MFA for OTP"*.

**B. Sessions on a second-factor change (SEC-026, CR-016 Q-12).** CR-016 Q-12 signs out every other session when the factor is turned
off or on. The owner decided: *"MFA shouldn't affect any other sessions"*, and on 2026-12-15 (§7 Q-10..Q-12) that the switch needs no
password, no code, no alert e-mail.

**C. No change-password feature (SEC-022).** There is no endpoint or screen to change the password (checked: `src/app/api/v1/auth/*`
has `sign-in`, `mfa/*`, `reauthenticate`, `sign-out` only), yet two alerts tell the owner to change it (`messages/en.json`
`lockout.body`: "If this was not you, change your password after the lock ends."; `telegramLinked.body`: "… unlink it in Settings now
and change your password."). The owner decided: *"regarding change password i wanna add this feature please"* and *"changing
password successfully force logout the sessions and re login again"*; on 2026-12-15 the owner also asked for a self-service
**"Forgot password"** now (§7 Q-18) and made **8 characters mandatory** (§7 Q-19).

**D. "Delete everything" does not say what it removes (RULE-062).** The dialog asks for a re-authentication and a phrase, but does not
list what goes and what stays. The owner: *"you should give the list of what to remove"*, and on 2026-12-15: the owner **chooses**
what to remove with tick boxes, and no session is signed out (§7 Q-21, Q-22). Related: SEC-023 (PR #88 resets the second-factor
setting to "on" on "delete everything", which can leave "on without a factor").

**E. Direct access to Supabase Auth (SEC-019, SEC-009).** Supabase Auth's public endpoints accept the password directly with the
public key, outside the app's lockout. The new e-mail code must not be skippable there, and the phase 09 Supabase settings
C-1, C-2, C-4 become a precondition.

**F. One-time codes must never leak (owner, 2026-12-15).** Nothing in the documents forbade a code in a response, a log line or an
error report (for example a debug echo, request-body logging, or an error report holding the request). The owner made it a rule.

## 2. Why it matters (evidence)

- Phase 07 review of CR-016 A5 (PR #88, `security-review.md` §8, 2026-12-15): SEC-018 Medium (password-only, ASVS V2 L2 not met),
  SEC-019 Medium (direct Supabase Auth), SEC-022 Medium (no password change, ASVS 2.1.5/2.1.6), SEC-023 Low, SEC-026 Low; owner
  decisions D-A5-1..D-A5-3 asked.
- Owner decisions of 2026-12-15 (quoted in §1 and recorded in §7).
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
    (`PUT /user`) and on admin user creation; ~~the **admin update** (`PUT /admin/users/{id}`) does **not** run it (source
    `internal/api/password.go`, `admin.go`)~~ **Corrected by CR-018 (security review condition B3-C5):** current GoTrue runs the
    strength check in `PUT /user` **and** in the admin update (`checkPasswordStrength`, which also refuses more than 72 bytes;
    security review §10, Context7 2026-12-15). On an HIBP outage Supabase lets the password through unless "fail closed" is set.
  - A password change through `PUT /user` with a session signs out the user's **other** provider sessions; through the admin API it
    signs out **all** of them. `same_password` is refused. (The app keeps its own sessions, so it must end them itself.)
  - **Not re-checked on 2026-12-15 for the forgot-password flow:** nothing new at Supabase is used; the app's own reset sets the
    password with the admin update, so the app's own policy and leaked-password check apply (§3.6b).

## 3. Proposed change

### 3.1 Rules (owner decisions of §7 included)

| Topic | Before (CR-016 as approved; PR #88 as built) | After (CR-017) |
|---|---|---|
| Second step | Required unless the owner turned it off; off = password alone (RULE-088) | **RULE-089:** every sign-in, every re-authentication and every password change need the password **and** a code; a password reset needs a reset code (and the app code when the app is on). **The password alone never signs in and never re-authenticates.** Methods: **e-mailed code** (always available) and **authenticator app code** (only when the app is on). With the app on, after the password **the owner chooses** "E-mail me a code" or "Use my app"; no e-mail is sent until chosen. Turning the app on or off needs no password and no code (RULE-091). Recovery codes are no longer used (Q-7) |
| E-mailed code | — | **RULE-090:** 6 random digits; valid **10 minutes**; single use; only the newest code of a purpose is valid; bound to its purpose (sign-in, sensitive action, change password, password reset) and to its attempt or session; **5 wrong entries end the code**; each wrong entry counts towards the lockout (RULE-066); sent **only** after a correct password (sign-in), from a signed-in session after the checks (sensitive action, change password), or by "Forgot password" to the account's verified address; "Send a new code" after **60 seconds**; at most **5 codes per account in any 60 minutes**; sent at once; the e-mail says what the code is for and when it expires, holds no link, the subject never holds the code; if the e-mail cannot be sent the owner is told and **nothing** falls back to the password alone |
| Codes never leak | — | **RULE-094 (new, owner):** no one-time code (e-mailed, app or reset code) ever appears in an API response, a page, a URL, a log, an error or error report, analytics, the activity log or its metadata, a notification, a job payload or the export; only a keyed hash of an e-mailed code is stored, an app code is not stored; e-mail is the only channel; no debug or test switch that shows a code exists in staging or production |
| Authenticator app | "Second factor" on by default, off allowed (RULE-088) | **RULE-091:** optional, **off by default**. A **simple switch**. **On:** no password, no code; every time it goes from off to on, old factors are removed, a **new** factor and QR code are made, and the first app code is typed **once** to confirm the scan; until confirmed the app stays off. **Off:** no warning, no password, no code; every factor removed. Neither change signs out a session, and neither sends an alert e-mail or an in-app alert: **only an activity entry** (Q-10..Q-12). No recovery codes. "Delete everything" never touches it. Existing owner with a verified app keeps it on (Q-9) |
| First sign-in of a new account | Enrol the app at first sign-in (CR-016 Q-11) | Password + e-mailed code; **no forced enrolment**; Settings → Security suggests the app (Q-8). **Supersedes CR-016 Q-11** |
| Change password | Not available | **RULE-092:** Settings → Security → Change password, in the owner's order: current password, new password, confirm → the system checks (8..64 characters, not the current one, not a known leaked password; a wrong current password counts towards RULE-066 and **no code is sent**) → **then** a code is sent (e-mail; or the app when it is on and the owner chooses it) → entering it confirms. On success **every session ends, including the current one**; alert e-mail and in-app alert; activity `password_changed`; Telegram links stay (Q-15, Q-16) |
| Forgot password | Not available (draft: not in v1) | **RULE-095 (new):** sign-in page → "Forgot password" → e-mail → **identical answer** whether or not the address exists → reset code e-mailed (RULE-090 rules) → code → **app code as well when the app is on** → new password twice (RULE-092 policy) → every session ends → sign in with the new password; alert e-mail "Your password was reset"; activity `password_reset`. Supabase's own reset e-mails stay refused (C-15) (Q-18) |
| Password minimum | 8 characters (RULE-065, CR-005); 12 was proposed earlier on 2026-12-15 and replaced by 8 the same day | **RULE-096 (new):** **8** characters (owner decision 2026-12-15: minimum 8, changed from 12; the same minimum as RULE-065) for every password, mandatory. An existing shorter password still signs in (password + code), but the server marks that session "password change required" and refuses everything except the change-password steps, the own profile and sign-out until it is changed (Q-19) |
| Delete everything | Re-authentication and phrase; nothing listed | **RULE-093:** the owner **ticks the categories** to remove (13 categories, "Select all"); nothing ticked → the button is disabled; before the phrase a summary shows exactly what is removed (with its effects on other data) and what stays; the account, e-mail address, password and sign-in settings can never be removed this way; **no session is signed out** (Q-21, Q-22) |

**CR-016 items superseded by CR-017** (kept in the documents, marked "Superseded by CR-017"):
- **RULE-088** (optional second factor, password-only when off) → RULE-089 + RULE-091.
- **CR-016 Q-11** (on by default, enrol at first sign-in) → Q-8 here.
- **CR-016 Q-12** (other sessions signed out on a change) → Q-12 here (they stay signed in; no alert e-mail).
- **CR-016 Q-13 / Q-14** (turning off needs password + current app code, recovery codes cancelled; turning on gives 10 new recovery
  codes) → Q-10, Q-11 and Q-7 here.
- FR-112, US-096, UC-025, P-14 are **rewritten** for the authenticator app; TC-314, TC-315, TC-316, TC-318 are **superseded** by
  TC-338..TC-341; TC-317 stays and is updated; EC-103..EC-106 are rewritten (EC-104 superseded: no alert e-mail any more).

Edge cases (BRD §7): **EC-110** e-mail cannot be sent; **EC-111** code or attempt expired; **EC-112** old or used code; **EC-113**
new code asked too soon or too often; **EC-114** code used for another purpose or attempt; **EC-115** lockout while a code is
pending; **EC-116** mailbox lost or bouncing; **EC-117** code typed with spaces or Arabic-Indic digits; **EC-118** an authenticator
added directly at the identity provider; **EC-119** app "on" without a factor at the identity provider; **EC-120** new-password
boundaries; **EC-121** leaked-password check unavailable; **EC-122** wrong current password or code on change password; **EC-123**
other sessions, tabs, re-authentication tokens and Telegram on change password; **EC-124** password changed at the identity
provider but sessions not ended; **EC-125** two password changes at once; **EC-126** password changed outside the app; **EC-127** a
new kind of data must belong to a delete category; **EC-128** delete everything with the app on; **EC-129** new account whose
e-mail cannot receive the code; **EC-130** existing owner with an app and recovery codes at the update; **EC-131** phone lost while
the app is on. New after the owner's answers: **EC-132** a code could reach a response, log or report; **EC-133** "Forgot password"
for an unknown or foreign address; **EC-134** reset asked again and again (e-mail bombing, probing); **EC-135** reset while locked
or wrong reset codes; **EC-136** reset with the app on and the phone lost or a wrong app code; **EC-137** reset steps out of time
or the reset token reused; **EC-138** new password at reset equal to the current one, leaked or out of bounds; **EC-139** sessions,
grants and open attempts at reset; **EC-140** existing password shorter than 8 at sign-in; **EC-141** change password left after
the checks, before the code; **EC-142** the new password changed between the checks and the code; **EC-143** wrong first app code
when turning the app on; **EC-144** the switch used in two tabs at once; **EC-145** someone using an open session switches the app;
**EC-146** nothing ticked in "Delete everything"; **EC-147** dependencies between delete categories; **EC-148** data added between
opening the dialog and confirming; **EC-149** other sessions open during the delete; **EC-150** a ready or pending export when
other categories are deleted; **EC-151** the activity log is deleted; **EC-152** the change-password or reset e-mail cannot be sent.

### 3.2 Exact text changes

| Document | Section | Before | After |
|---|---|---|---|
| `03-analysis/BRD.md` | Version table | last row 0.10 (CR-016) | row **0.11** (CR-017, with the owner decisions of 2026-12-15) |
| `03-analysis/BRD.md` | BR-018, BR-020 | CR-016 notes | CR-017 notes (delete by category; code every time, change and forgot password, codes never leak) |
| `03-analysis/BRD.md` | RULE-062, RULE-063, RULE-065, RULE-066 | as approved | CR-017 sentences: RULE-062 → RULE-093 (choose categories, no session signed out); RULE-063 "password only when off" superseded; RULE-065 "unless turned off" superseded, minimum 8 (RULE-096); RULE-066 counts code failures (sign-in, re-authentication, change password, reset), no code while locked |
| `03-analysis/BRD.md` | RULE-088 | CR-016 text | Marked **Superseded by CR-017** (text kept, struck through) |
| `03-analysis/BRD.md` | New §6.17 "Sign-in security (CR-017)" | — | **RULE-089..RULE-096** |
| `03-analysis/BRD.md` | §7 Edge cases | ends at EC-109; EC-103..EC-106 | **EC-110..EC-152**; EC-103..EC-106 rewritten (EC-104 superseded) |
| `03-analysis/BRD.md` | §9 Constraints, §10 Dependencies, §12 | — | e-mail delivery on the sign-in and reset path; **OQ-26** answered |
| `03-analysis/PRD.md` | Version table; FR-063, FR-065, FR-067, FR-112; NFR-004; FR-114, FR-115, new **FR-116**, NFR-024, new **NFR-025**; §7 screens 1 and 9 | — | row **0.12**; amendments; FR-114 second step; FR-115 change password; **FR-116** forgot password; NFR-024 e-mail code delivery; **NFR-025** codes never leak |
| `03-analysis/use-cases.md` | UC-001, UC-021, UC-025, UC-026, new **UC-027**, overview | — | UC-001 with the choice of method and the forced change; UC-021 delete by category; UC-025 simple switch; UC-026 change password in the owner's order; **UC-027** Reset a forgotten password |
| `03-analysis/process-diagrams.md` | P-09; P-14; P-15, P-16, new **P-17** | — | P-09 categories; P-14 simple switch; P-15 sign-in with the choice; P-16 change password in the owner's order; **P-17** forgot password |
| `03-analysis/user-stories.md` | US-001, US-056, US-096, US-098, US-099, new **US-100**; epic table | — | **US-100** reset a forgotten password; US-096 simple switch; US-099 owner's order and forced change; US-056 categories |
| `03-analysis/test-cases.md` | Intro; TC-001, TC-172, TC-211, TC-314..TC-318; §14b | ends at TC-323 | **TC-324..TC-363** (§3.3); TC-314, TC-315, TC-316, TC-318 superseded; TC-317 updated |
| `03-analysis/impact-analysis.md` | §1; §2 | R-17 | rows "Sign-in security", "Change and forgot password", "Delete by category"; R-17 updated; **R-19..R-23** |
| `04-design/adr/ADR-004-auth.md` | Amendment (CR-017) | CR-016 amendment | e-mailed code issued by the app, sign-in choice, simple authenticator switch, change password in two steps, forgot password, forced change, codes never leak, bypass analysis, hardening checklist |
| `04-design/adr/ADR-011-email.md` | Amendment (CR-017) | — | security codes (incl. reset codes) sent at once; no alert for the app switch; "password reset" alert; Send Email Hook |
| `04-design/adr/ADR-016-tenancy-ready-data-model.md` | Amendment (CR-017) | CR-016 amendment | `aal2` policies unchanged; `app_user.totp_enabled`; `ops.auth_email_code`; session flag; reset challenges |
| `04-design/openapi.yaml` | `info`; API-002, 003, 004, 005, 007, 008, 104, 117..122; schemas; new API-124..API-128 | 0.5.0, 119 operations | **0.6.0**, 128 operations (§3.4) |
| `04-design/api-documentation.md` | Version table; §1; §2 error codes; §3.2; API-104; API-123 | row 0.13 | row **0.14**; `EMAIL_CODE_NOT_SENT`, `PASSWORD_TOO_WEAK`, `PASSWORD_CHANGE_REQUIRED` (when built); every changed and new operation |
| `04-design/api-sequence-diagrams.md` | Version table; new "Change password (CR-017)" and "Forgot password (CR-017)" | 0.10 | row **0.11**; two new flows, to be built. Sign-in, re-authentication and the switch are updated by the build PRs (CR-016 convention) |
| `04-design/data-model.md` | Version table; §2.9; §2.10; §5; §6 | row 0.13 | row **0.14**; **§2.10**: `app_user.totp_enabled`, `ops.auth_email_code`, challenge purposes, session flag, `deletion_request.categories`, activity events, `mfa_recovery_code` dropped. **Designed, not applied** |
| `traceability-matrix.md` | Intro; §1; §2; §4; §5; §16 note; §17 | — | new and changed links; §17 map; counts |
| `backlog/v2-backlog.md` | ENH-009 | In CR-016 | reworked by CR-017 |
| `gates/03-analysis.approved` | `revision` | 12 | **13** |
| `gates/04-design.approved` | `revision` | 13 | **14** |

### 3.3 New and changed test cases

Highest TC before this CR: TC-323 (CR-016), also on the PR #88 branch (checked by `grep`).

| TC | Covers | What it proves | Automation |
|---|---|---|---|
| TC-324 | US-098, FR-114, RULE-089, RULE-090 | Sign-in with password + e-mailed code (app off, default): the code is e-mailed at once after the correct password, verified by itself after six digits; session; activity `sign_in` with method `email_code`; e-mail content (purpose, expiry, no link, code not in the subject, owner's language) | Integration + E2E |
| TC-325 | RULE-089, NFR-004, US-001 | **The password alone never signs in, re-authenticates or changes the password**, with the app on and off: API-002 never creates a session; API-003, API-007 and API-124 without a code are refused; the reset cannot complete without the verified codes | Security (Integration) |
| TC-326 | RULE-090, EC-111 | Boundaries: code used at 9 min 59 s works, at 10 min 00 s refused; sign-in attempt closes 10 minutes after the last code and at most 30 minutes after the password | Integration (clock) |
| TC-327 | RULE-090, EC-112 | A used code cannot be used again; after "Send a new code" the older code is refused | Integration |
| TC-328 | RULE-090, RULE-066, EC-115 | 5 wrong codes end the code and lock sign-in; while locked no code is sent or accepted; asking for a code is not a failure | Integration |
| TC-329 | RULE-090, EC-113 | "Send a new code" at 59 s refused, at 60 s sent; the 6th code within 60 minutes refused; not counted as failures | Integration |
| TC-330 | RULE-090, EC-114 | A sign-in code does not work for re-authentication, change password or reset, and vice versa; the code of attempt A does not work for attempt B | Integration |
| TC-331 | RULE-090, NFR-024, EC-110, EC-116 | Mail service refuses or times out: `503 EMAIL_CODE_NOT_SENT`, no usable code, "try again" and (app on) "use my app"; **no password-only fallback**; a later bounce gives an in-app alert | Integration |
| TC-332 | RULE-089, US-098, US-001 | App on: after the password the screen offers **"E-mail me a code" and "Use my app"** with no default; no e-mail is sent until "E-mail me a code"; both work; the owner can switch method on the code screen; a wrong app code counts | Integration + E2E |
| TC-333 | RULE-089, RULE-063, US-056, US-055, US-002 | Re-authentication always needs a code: export, delete everything, AI keys, Telegram linking, with the app off (e-mail) and on (choice) | Integration |
| TC-334 | RULE-091, US-098, EC-129 | New account: first sign-in with password + e-mailed code, no app set-up asked; Settings shows the suggestion; an undeliverable address cannot finish sign-in | Integration + E2E |
| TC-335 | RULE-091, EC-130 | Update of existing data (staging copy): owner with a verified app → app on; recovery codes deleted; owner without a factor → app off; the staging smoke test still signs in with its app secret | Integration (migration) + Manual (staging) |
| TC-336 | RULE-090, EC-117 | Code typed with spaces, pasted, in Arabic-Indic or Persian digits → accepted; no recovery-code option | E2E |
| TC-337 | RULE-089, NFR-004, EC-118, SEC-019 | Direct identity-provider access: password at Supabase gives no app session and its AAL1 token reads nothing; Supabase's sign-in link and reset e-mail refused (hook); a factor enrolled directly while the app is off is removed at the next sign-in with an alert; the app never calls Supabase's e-mail OTP | Security (Supabase CI job) + Manual (hosted settings) |
| TC-338 | RULE-091, US-096, FR-112, EC-105 | Turn the app on: **switch, no password, no code**; a new QR code; first app code once; app on; no recovery codes; **no alert e-mail and no in-app alert**; activity `mfa_enrolled`; other sessions stay; off then on again gives a **different** QR code and the first phone's codes stop working | Integration + E2E |
| TC-339 | RULE-091, US-096, FR-112, EC-105, EC-131 | Turn the app off: **switch, no warning, no password, no code**; every verified factor removed; no alert e-mail; activity `mfa_disabled`; other sessions stay; next sign-in by e-mailed code; lost phone: sign in by e-mail, switch off | Integration + E2E |
| TC-340 | RULE-091, EC-103, EC-104, EC-106, EC-143, EC-144 | Wrong first app code (refused, not counted towards the lockout, 5 wrong → set-up cancelled, stays off); abandoned set-up stays off; switch pressed in two tabs → one state; a mail outage has no effect on the switch | Integration |
| TC-341 | RULE-091, EC-119, SEC-020 | Setting on but no verified factor → repaired to off at the next sign-in with an activity entry and alert; a leftover factor removed before a new set-up | Integration |
| TC-342 | RULE-092, US-099, FR-115, EC-123 | Change password in the owner's order: current, new, confirm → checks → code → confirm; **every session ends including the current one**; old password refused, new works; re-authentication tokens die; Telegram works; alert e-mail and in-app alert; activity `password_changed` | Integration + E2E |
| TC-343 | RULE-092, RULE-096, EC-120, EC-121 | Policy at the check step, before any code: 11 refused, 12 accepted, 64 accepted, 65 refused; same as current refused; fields differ → not sent; leaked refused; Arabic letters and spaces accepted; leaked check unreachable → accepted with a warning and logged | Integration (fake check) + Unit |
| TC-344 | RULE-092, RULE-066, EC-122 | Wrong current password: refused at the check step, **no code sent**, counted; wrong code at the confirm step: refused, counted; 5 failures lock | Integration |
| TC-345 | RULE-092, EC-124, EC-125 | Provider accepted the new password but the database step failed: sessions ended by the retried job within 1 minute; two confirmations at once: exactly one succeeds | Integration |
| TC-346 | RULE-092, RULE-066, RULE-042, RULE-095, SEC-022 | Alert texts (Arabic and English): lockout and "Telegram linked" point to Settings → Security → Change password; "password changed" and "password reset" texts as in §3.5; **no alert text exists for the app switch**; no code or password in any alert | Unit (messages) + Manual (read) |
| TC-347 | RULE-095, EC-126 | Password reset outside the app: Supabase's own reset e-mail refused (hook); runbook C-14 dashboard reset ends every app session | Manual (staging) + Integration |
| TC-348 | RULE-093, US-056, FR-065, EC-127, EC-146 | The dialog shows 13 tick boxes and "Select all", nothing ticked at first, Delete disabled; the summary of removed and staying items appears before the phrase (Arabic and English); no box for account, e-mail, password or sign-in settings; guard test: every table emptied by any category belongs to exactly one category or the "never removed" list | Unit (guard) + E2E |
| TC-349 | RULE-093, RULE-091, EC-128, SEC-023 | All categories ticked with the app on: setting and factor kept, password unchanged, sign-in works with the app and with an e-mailed code | Integration |
| TC-350 | NFR-024 | 20 e-mailed codes on staging with the production sender: p95 arrival ≤ 60 s (P); every request answered within 10 s | Manual (staging) |
| **TC-351** | RULE-094, NFR-025, EC-132 | **Codes never leak:** with a fixed test code (`739214`) and a fixed app code, run sign-in, re-authentication, change password, forgot password (also with wrong, expired and mail-failure paths); capture every response body and header, rendered page, URL, log line, error report, analytics event, activity entry and metadata, notification, job payload and the export: the code appears **only** in the fake mail adapter's message body; `ops.auth_email_code` holds a 64-hex keyed hash; the build has no switch that returns or logs a code | Security (Integration) + Unit (log redaction) |
| **TC-352** | RULE-095, US-100, FR-116, UC-027 | Forgot password, app off: identical answer, reset code e-mailed ("resetting your password"), code → new password twice → every session ends → sign in with the new password (password + code); alert "Your password was reset"; activity `password_reset`; Telegram stays | Integration + E2E |
| **TC-353** | RULE-095, RULE-091, EC-136 | Forgot password, app on: after the e-mailed code an app code is required; without it the new-password step is refused; a wrong app code is refused and counted; phone lost → reset impossible, message points to signing in and switching the app off, or to the operator | Integration |
| **TC-354** | RULE-095, EC-133 | No enumeration: the owner's address, an unknown address, the owner's address in upper case and with spaces, a locked account → same status, body and headers (except the request id); median response time over 20 requests each within 100 ms (P) of each other; a wrong code for an unknown address and for the owner's address give the same error | Security (Integration) |
| **TC-355** | RULE-095, RULE-090, RULE-066, EC-134, EC-135, EC-152 | Reset limits: second request within 60 s and 6th within 60 minutes → identical answer, no e-mail; per-IP limit → `429` for any address; while locked → identical answer, no e-mail, codes refused; 5 wrong reset codes end the code and lock sign-in; mail service down → identical answer, nothing reveals the failure | Integration |
| **TC-356** | RULE-095, EC-137 | Reset timing: reset code at 10 min refused; new password set more than 10 minutes after the codes were accepted → start again; whole reset over 30 minutes → start again; the reset token works once and not after a newer reset started | Integration (clock) |
| **TC-357** | RULE-095, RULE-092, EC-138, EC-139 | Reset policy and effects: 7 and 65 characters, leaked, same as the current one → refused with the reason (not counted as failures); success ends every session, removes re-authentication grants and closes an open change-password attempt | Integration |
| **TC-358** | RULE-096, US-099, EC-140 | Short password: an owner whose password has 6 characters signs in with password + code; every request except API-008, API-006, API-121 (`change_password`), API-122 and API-124 answers `403 PASSWORD_CHANGE_REQUIRED`; the app shows only the change-password screen; after the change all sessions end and the next sign-in is not marked; an 8-character Arabic password is not marked; the length and the password are found nowhere in the database or logs; Telegram keeps working | Integration + E2E |
| **TC-359** | RULE-092, EC-141, EC-142, EC-152 | Change password left after the checks: nothing changes, the attempt closes after 10 minutes; a different new password sent with the code → refused, start again; the code e-mail cannot be sent → `503`, nothing changes | Integration |
| **TC-360** | RULE-091, EC-145 | Silent switch from an open session (accepted risk R-22): a second session turns the app on with another authenticator; the owner gets no e-mail; the activity log shows `mfa_enrolled` with the time; the owner's next sign-in still offers "E-mail me a code"; turning off and on again replaces the other authenticator | Integration |
| **TC-361** | RULE-093, US-056, FR-065, EC-149 | Delete by category: tick Chats, Reminders and Telegram → summary lists exactly those as removed and the other 10 as staying → phrase and re-authentication → only those are removed; **no session signed out**: a second browser stays signed in and shows the emptied lists after a refresh | Integration + E2E |
| **TC-362** | RULE-093, EC-147 | Dependencies: Agents only (custom agents' tracking tasks removed, knowledge only they could use goes to the Trash, chats keep their messages); AI connections only (agents stay without a connection); Chats only (knowledge from chats stays, Telegram link stays); Knowledge only (cited answers show "source removed"); Meetings only (tasks stay without the link); Preferences only (data-transfer notices asked again) | Integration |
| **TC-363** | RULE-093, EC-146, EC-148, EC-150, EC-151 | Empty or unknown category list → `400`; data added after the dialog opened is removed when its category is ticked; a pending export is cancelled whenever anything is deleted, a ready export stays unless "Data exports" is ticked and the summary warns that it still holds the removed data; Activity log ticked → emptied, then one entry naming the removed categories | Integration |

Updated: **TC-001** (password + e-mailed code by default; with the app on the owner chooses), **TC-172** (all categories
ticked = the full reset; the sign-in settings and every session kept), **TC-211** (no recovery-code option), **TC-317** (column
`totp_enabled`; an e-mailed code never yields a provider AAL2 token). **Superseded:** TC-314, TC-315, TC-316, TC-318 (by
TC-338..TC-341 and TC-325).

### 3.4 Design summary (ADR-004 amendment CR-017; details in the design documents)

**How the e-mailed code is built (SEC-019).** Options compared:

| Option | Result |
|---|---|
| A. Supabase e-mail OTP / magic link (`POST /otp`, `verifyOtp`) | **Rejected.** It is a **first** sign-in method (AAL1), not a second step. Anyone could ask Supabase directly for a link to the owner's address and sign in at Supabase **without the password**. Our server would have to trust a Supabase result it did not start |
| B. Supabase MFA "phone" factor with a custom sender | **Rejected.** It is for phone numbers (SMS / WhatsApp); there is no e-mail factor in Supabase MFA |
| **C. App-issued code (chosen, Q-13)** | The app makes the code, stores only its keyed hash in `ops.auth_email_code`, sends it through the existing Resend adapter (ADR-011) and checks it itself, after Supabase accepted the password (or, for a reset, after the address was matched). Nothing at Supabase can produce or verify this code, so it cannot be skipped there |

Why option C cannot be bypassed: "signed in" is decided by **our** session table, which is created only by API-003 after (1) Supabase
accepted the password and (2) our server accepted the e-mailed or app code. A Supabase session obtained directly (password at
`/token`) is **AAL1**, gives no app session, and reads nothing through the Data API (restrictive `<table>_require_aal2` policies,
CR-007; Data API off, C-1). The e-mailed code never creates an AAL2 Supabase token (only a verified TOTP factor can). Remaining
direct paths and their controls:

| Direct path at Supabase Auth | Control |
|---|---|
| Password guessing at `/token` (skips RULE-066) | C-2 lowest Auth rate limits; C-4 minimum length 8 and leaked-password check; a correct guess still needs the e-mailed or app code in the app |
| Supabase sign-in link (`/otp`) or reset e-mail (`/recover`) to the owner's mailbox | **C-15:** a Send Email Hook pointing to the app that **refuses** these actions, so Supabase sends nothing and returns an error. The app's own "Forgot password" (RULE-095) never uses them |
| Enrolling a TOTP factor directly while the app is off (AAL1 suffices when no verified factor exists) → AAL2 token | C-1 (Data API off) makes the token useless; the app removes an unknown verified factor at the next sign-in and alerts the owner (EC-118); turning the app on removes stale factors first (SEC-020 fix) |
| Changing the password directly with a Supabase session (`PUT /user`) | Needs the password already; C-16: Supabase's "password changed" and "factor enrolled" notification e-mails on (if the plan allows), delivered through the hook; runbook C-14 ends every app session after a dashboard reset (EC-126) |

**Production precondition (Q-14):** C-1 (Data API off / no exposed schemas), C-2 (lowest Auth rate limits), C-4 (minimum length 8;
leaked-password protection where the plan offers it, otherwise the app's own check of §3.6), C-15 (hook refusing Supabase sign-in
links and reset e-mails), C-16 (Supabase notifications, if available) are done on production **before the first production
sign-in**, and on staging **before the reworked A5 is deployed there** (staging already has the Data API off). The phase 07
re-review checks them.

**Switch without a password (Q-10, Q-11).** Supabase enrols a TOTP factor only for a user session (`POST /factors`), and the app
keeps no provider session after sign-in (CR-005). Since the owner's switch asks for no password, the server mints a short provider
session with the Admin API (`POST /admin/generate_link`, type `magiclink`, which sends no e-mail; its hashed token is exchanged
server-side), first removes old factors with the admin key, enrols and verifies the new factor, and signs the provider session out.
Switching off needs only the admin key (`DELETE /admin/users/{id}/factors/{factorId}`). This server-side mint is a new
security-sensitive path: it is used only from a signed-in app session or a verified reset, never exposed, and reviewed in phase 07
(B1/B2 review). **Not verified:** that the hashed-token exchange behaves the same on the hosted plan with the Send Email Hook set.

**Codes never leak (RULE-094, NFR-025).** Built into the design, not only tested: (1) the code is produced, hashed and handed to the
mail adapter inside one function; only the hash leaves it; (2) request bodies of `/auth/*` are never logged, and the structured
logger and the Sentry `beforeSend` hook redact the fields `code`, `password`, `currentPassword`, `newPassword`, `resetToken`,
`changeToken`, `challengeToken` everywhere; (3) the mail adapter never logs or reports the message body, and a provider error is
reduced to its status and id; (4) activity metadata is built from an allow-list (method, purpose, categories), never from the
request; (5) responses carry only the masked address, times and tokens; (6) no environment switch prints or returns codes, also in
development; tests read codes from the fake mail adapter only; (7) TC-351 checks all of it.

**Contract (openapi.yaml 0.6.0, 128 operations).** New: **API-120** `POST /auth/mfa/email-code` (send or resend the sign-in code),
**API-121** `POST /auth/email-code` (send a code for re-authentication or change password, signed-in), **API-122** `POST /auth/password`
(change password, step 1: check current and new password, open the change attempt, send the e-mailed code when the app is off),
**API-123** `POST /webhooks/auth-email` (Send Email Hook of C-15/C-16), **API-124** `POST /auth/password/confirm` (change password,
step 2: the code confirms), **API-125** `POST /auth/password-reset` (forgot password: identical answer, reset code e-mailed when the
address is the account's), **API-126** `POST /auth/password-reset/verify` (reset code → reset token, says whether an app code is
needed), **API-127** `POST /auth/password-reset/app-code` (app code when the app is on), **API-128** `POST /auth/password-reset/complete`
(new password; every session ends). Changed: API-002 (`SignInChallenge` gains `methods`, `emailCodeSent`, `emailHint`,
`codeExpiresAt`, `resendAvailableAt`; `signedIn` removed), API-003 (`method`), API-007 (`code` required again, `method`), API-008
(`Me.authenticatorAppEnabled`, `Me.passwordChangeRequired`), API-104 (`categories`), API-117 and API-118 (no body: no password, no
code), API-119 (no recovery codes; a wrong first code does not count towards the lockout). **Deprecated:** API-004, API-005 (no
enrolment during sign-in; removed by the rework). New error codes, listed as "CR-017 (when built)" until they are in the error
catalogue: `EMAIL_CODE_NOT_SENT` (503), `PASSWORD_TOO_WEAK` (422, `reasons`), `PASSWORD_CHANGE_REQUIRED` (403). New fields are
optional until the rework ships them, so the contract tests stay green (CR-016 convention). Removing API-004/API-005 and making
`code` required are not additive changes in v1; they stay in `/api/v1` because the only client is the app's own web front end,
deployed together with the server (Q-25).

**Data (designed, not applied).** `app_user.totp_enabled boolean not null default false` replaces the never-applied
`second_factor_enabled` (the A5 migration `20261215000000_optional_second_factor.sql` is rewritten before it is applied anywhere);
new table `ops.auth_email_code` (purposes `sign_in`, `reauthenticate`, `change_password`, `password_reset`); `ops.mfa_recovery_code`
dropped; `ops.auth_challenge.purpose` values `sign_in`, `authenticator_on`, `password_change`, `password_reset`;
`ops.user_session.password_change_required`; `public.deletion_request.categories`; `activity_log.event` gains `mfa_disabled`,
`password_changed`, `password_reset`. Details in data-model.md §2.10.

### 3.5 Alert and screen texts (English; Arabic written in the build and shown to the owner in the PR)

| Where | Text |
|---|---|
| E-mailed code, subject | "Your MoaazTech Squad sign-in code" (other purposes: "… confirmation code", "… password reset code") — never the code itself |
| E-mailed code, body (sign-in, sensitive action, change password) | "Your code is **123456**. It is for: signing in / confirming a sensitive action / changing your password. It expires at 14:32 (your time zone) and works once. If this was not you, someone knows your password: change it in Settings → Security → Change password." No link |
| Reset code, body | "Your code is **123456**. It is for: resetting your password. It expires at 14:32 (your time zone) and works once. If you did not ask for it, ignore this e-mail: your password stays the same." No link |
| Forgot password, answer (always the same) | "If this address belongs to an account, we sent a code to it. It expires in 10 minutes. Check your spam folder too." |
| Lockout alert (SEC-022, Q-20) | "Someone may be guessing your password: sign-in is locked for 15 minutes. If this was not you, change your password in Settings → Security → Change password once the lock ends." + link to Settings → Security. **Why it helps:** it warns that someone may be guessing the password and links straight to the fix |
| Telegram linked (SEC-022) | "… If this was not you, unlink it in Settings now and change your password in Settings → Security → Change password." |
| Password changed | "Your password was changed and every session was signed out. If this was not you, someone has your password and access to your e-mail or authenticator app: reset your password with "Forgot password" and secure your mailbox." |
| Password reset | "Your password was reset with a code sent to this address, and every session was signed out. If this was not you, someone can read your e-mail: secure your mailbox, then reset your password again." |
| Authenticator app switch | **No alert e-mail and no in-app alert** (Q-12). The Settings screen shows the state; the activity log shows the change |
| App on, honest note (Settings) | "With the app on you choose an app code or an e-mailed code at each sign-in. E-mailed codes stay available, so your account is still only as safe as your mailbox. A password reset will also need the app." |
| Forced change (RULE-096) | "Your password is shorter than 8 characters. Choose a new one to continue." (only the change-password screen and Sign out are available) |
| Delete everything | §3.7 |

### 3.6 Change password: how it works (ADR-004 amendment CR-017)

In the owner's order (Q-15). Two calls; the app never stores a password.

1. **Check (API-122).** The form has current password, new password and confirm; the browser compares the two new values and sends
   `currentPassword` and `newPassword` (session cookie, CSRF header). Lockout checked first (RULE-066). The server checks the
   current password at Supabase (`signInWithPassword`); a failure counts towards RULE-066 and **no code is sent**. Then the policy:
   8..64 characters counted as Unicode characters after NFC normalisation (P), not equal to the current one, not a known leaked
   password (Supabase's own check when the plan has it; otherwise the app's own check against the Pwned Passwords range service,
   only the first 5 characters of the SHA-1 hash leave the server; unreachable → accepted with a warning and a log line, Q-17). Every
   failed rule is returned at once (`422 PASSWORD_TOO_WEAK`, `reasons`). On success the server opens a change attempt
   (`auth_challenge.purpose = password_change`, bound to the session) holding the encrypted provider session of the check and a
   keyed hash of the new password (to bind step 2 to step 1); the new password itself is not stored. App off: the `change_password`
   code is e-mailed at once. App on: no e-mail yet; the owner chooses "E-mail me a code" (API-121 with the `changeToken`) or "Use my
   app".
2. **Confirm (API-124).** `changeToken`, `method`, `code` and `newPassword` again (the browser keeps the form values until the end).
   A wrong code counts towards RULE-066; a `newPassword` whose keyed hash differs from step 1 is refused ("start again"). The attempt
   closes 10 minutes after the last code and at most 30 minutes after step 1.
3. **Corrected by CR-018 (security review condition B3-C5):** the new password is set with Supabase's **admin** update
   (`PUT /admin/users/{id}`), as in the reset: `PUT /user` is refused (`insufficient_aal`) with the AAL1 provider session whenever a
   factor is verified (SEC-031), and the admin update runs the same Supabase policy; "not the current one" is checked at step 1 with
   the verified current password. CR-018 also makes the save result certain (RULE-099). The original text, kept for the record:
   ~~The new password is set with the **user's own** Supabase update (`PUT /user` with the provider session of step 1), so Supabase's
   policy and leaked-password check also apply (the admin update would skip them). Supabase refusals (`weak_password`,
   `same_password`) become `422 PASSWORD_TOO_WEAK`.~~
4. One transaction: every `ops.user_session` of the owner revoked (**including the current one**), `reauth_grant` rows gone with them,
   open challenges and e-mailed codes closed, activity `password_changed`, security alert (in-app + e-mail, retried). If this step
   fails after step 3, a retried job ends the sessions (EC-124). Provider sessions signed out.
5. Answer `200 {signedOut: true}`; the cookie is cleared; the sign-in page says "Password changed. Sign in with your new password."

### 3.6b Forgot password: how it works (RULE-095, ADR-004 amendment CR-017)

1. **Ask (API-125, public).** The owner types the e-mail address. The answer is **always** `202` with the same body, whatever
   happens behind it. Only when the address (trimmed, case-insensitive) is the account's verified address, the account is not
   locked and the limits allow (60 s, 5 per hour, RULE-090), the server opens a reset attempt (`auth_challenge.purpose =
   password_reset`) and e-mails a `password_reset` code at once. For other addresses nothing is stored or sent. The work is done
   so that the answer time does not depend on the address (the e-mail is handed to the adapter after the answer timing is fixed,
   or a constant minimum time is used; the build chooses and TC-354 measures it). Per-IP limit (10 per minute, P) answers `429`
   for any address. A mail failure is logged and not shown (the answer stays the same).
2. **Code (API-126, public).** E-mail and code. The code rules of RULE-090 apply; a wrong code counts towards RULE-066. Unknown
   address, wrong, expired, used or locked: always the same `401 MFA_CODE_INVALID` (the reset endpoints never answer `423`, so a
   lock cannot be used to learn that an account exists; the owner still gets the lockout e-mail). Success returns a single-use
   `resetToken` and `appCodeRequired`.
3. **App code (API-127, public), only when the app is on.** The current app code, checked at Supabase. No provider session exists in
   a reset and Supabase's Admin API can only list, update and delete factors (not challenge them; Context7, `/supabase/auth`
   `internal/api/api.go`, 2026-12-15), so the server mints a short provider session for the user with `POST /admin/generate_link`
   (type `magiclink`; it **sends no e-mail** and does not call the hook, `internal/api/mail.go`) and exchanges its hashed token
   server-side, uses it only for the factor challenge and verify, and signs it out at once; the token never leaves the server
   (RULE-094). The same server-side session serves the authenticator switch, which asks for no password (§3.4, ADR-004 amendment
   §5). A wrong code counts towards RULE-066. Without this step the reset cannot complete: the mailbox alone never takes over an
   account whose app is on.
4. **New password (API-128, public).** `resetToken` and the new password (typed twice in the browser). Policy as in §3.6 (8..64,
   not leaked with the app's own check, not the current one: the server tries the new password at Supabase once and refuses it if it
   matches; that try is not a failure and its provider session is signed out at once). Set with the **admin** update (no provider
   session exists), so the app's own checks are the policy. Must happen within 10 minutes after the codes were accepted; the whole
   reset at most 30 minutes.
5. One transaction: every session ended, grants and open attempts closed, activity `password_reset`, alert "Your password was
   reset" (in-app + e-mail). The owner signs in with the new password (password + code).

### 3.7 "Delete everything": choose what goes (RULE-093)

Built from the purge list in `src/modules/privacy/account-data.ts` (`PURGE_ORDER`, `KEPT_AFTER_DELETE`) and the data model. Each
category has a tick box; "Select all" ticks them all. **Nothing is ticked when the dialog opens (confirmed by the owner 2026-12-15)**; with nothing ticked the
Delete button is disabled. Order on screen: tick → summary → confirmation phrase → re-authentication (password + code) → delete.

| # | Category (API key) | What it removes (tables) | Effect on what stays |
|---|---|---|---|
| 1 | Chats (`chats`) | Conversations, messages, sources, ratings, chat attachments and their stored files (`thread`, `chat_turn`, `message`, `message_citation`, `message_document`, `answer_rating`, attachment `document` rows and chunks) | Knowledge items learned from chats stay (their source link is cleared); Telegram links stay and the next Telegram message starts a new chat |
| 2 | Knowledge (`knowledge`) | Knowledge files and their stored files, knowledge items, suggestions (`document` of kind knowledge, `document_chunk`, `document_agent`, `kb_item`, `kb_item_agent`, `proposal`) | Answers in chats that cited them show "source removed" |
| 3 | Notes and tasks (`notes_tasks`) | Coordinator notes and tasks (`note`, `task`) | — |
| 4 | Reminders (`reminders`) | Reminders and their pending deliveries (`reminder`) | — |
| 5 | Meetings and recordings (`meetings`) | Meetings, recordings, transcripts, minutes (`meeting`, `meeting_chunk`, `mom`, stored audio) | Tasks made from a meeting stay, without the meeting link |
| 6 | Reports and tracking (`reports_tracking`) | Daily reports, scheduled tracking tasks, their runs and reported items (`daily_report`, `scheduled_task`, `task_run`, `reported_item`) | Notifications already sent stay unless "Notifications" is ticked |
| 7 | Notifications (`notifications`) | Notification centre and delivery history (`notification`, `notification_delivery`) | — |
| 8 | Agents (`agents`) | Custom agents and every change to the built-in agents: instructions, aliases, colours (`agent`, `agent_alias`, `agent_instruction_version`); the 8 built-in agents return to their original setup | Tracking tasks of removed custom agents go with them; knowledge that only removed custom agents could use goes to the **Trash** (30 days, restorable) unless "Knowledge" is ticked; chats keep their messages, labelled "deleted agent" |
| 9 | AI connections and keys (`ai_connections`) | Connections, keys, model lists and prices, usage figures, budget alerts (`ai_connection`, `secure.secret` of the connections, `model_list_cache`, `model_price`, `ai_usage`, `budget_alert`, `web_search_usage`) | Agents stay without a connection and cannot answer until a new one is added |
| 10 | Telegram link (`telegram`) | Telegram links, linking codes, pending Telegram messages (`channel_link`, `link_code`, the chat-id secrets, `channel_inbound`, `channel_action`) | Telegram delivery choices fall back to in-app and e-mail |
| 11 | Data exports (`exports`) | Ready and pending exports and their files (`export_job`) | — |
| 12 | Activity log (`activity_log`) | The security activity log (`activity_log`) | One new entry "Delete everything" with the removed categories is written afterwards |
| 13 | Preferences (`preferences`) | Settings back to default (the current UI language kept), notification choices, data-transfer acknowledgements, display name (`owner_settings`, `notification_preference`, `data_transfer_ack`, `app_user.display_name`) | The data-transfer notice is asked again before the next AI use |

**Never removed this way (no tick box):** the account and its e-mail address, the password, the sign-in settings (authenticator-app
setting and its factor), every session (none is signed out, Q-22), the deletion receipt and the new activity entry, the 8 built-in
agents (they can only be reset). **Always, whatever is ticked:** a pending (queued or building) export is cancelled (it may already
hold removed data); jobs and deliveries of the removed categories are cancelled so nothing about them is sent afterwards; stored
files of the removed categories are deleted by the background job; backups age out within 30 days (RULE-062). With every category
ticked the result is the full reset of RULE-062 (TC-172). A guard test fails the build when a table with account data is in no
category and not in the "never removed" list (EC-127, TC-348).

**Summary before the phrase (example):** "Will be removed: Chats (128 conversations and their attachments), Reminders, Telegram link.
Will stay: Knowledge, Notes and tasks, Meetings and recordings, Reports and tracking, Notifications, Agents, AI connections and keys,
Data exports, Activity log, Preferences; your account, e-mail address, password and sign-in settings. Your ready export still holds
the removed chats; tick Data exports to remove it." Counts are shown where they are cheap to compute (P).

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | RULE-089..RULE-096, EC-110..EC-152, FR-114, FR-115, FR-116, NFR-024, NFR-025, UC-026, UC-027, US-098, US-099, US-100, TC-324..TC-363 added; BR-018, BR-020, RULE-062, RULE-063, RULE-065, RULE-066, FR-063, FR-065, FR-067, FR-112, NFR-004, UC-001, UC-021, UC-025, US-001, US-056, US-096, EC-103..EC-106, TC-001, TC-172, TC-211, TC-317 updated; RULE-088, EC-104, TC-314, TC-315, TC-316, TC-318 superseded. 363 TCs (4 superseded); 93 v1 business-rule IDs (92 in force); 149 edge cases; 88 FRs; 77 user stories; 25 NFRs; 27 use cases |
| Design / API / data model | Contract **0.6.0**, 128 operations: API-120..API-128 new; API-002, 003, 007, 008, 104, 117..119 changed; API-004, API-005 deprecated. Data: `app_user.totp_enabled`, `ops.auth_email_code`, challenge purposes, `user_session.password_change_required`, `deletion_request.categories`, `mfa_recovery_code` dropped, activity events. **Designed, not applied**; the A5 migration is rewritten before it is applied anywhere. ADR-004, ADR-011, ADR-016 amendments |
| Security | Removes the password-only state (SEC-018 reduced: second step always, but the e-mailed code makes the account as safe as the mailbox, R-19). **New, accepted by the owner 2026-12-15:** the silent app switch (R-22) and self-service reset (R-23: with the app off, the mailbox alone can take over); R-19 is accepted too. Closes SEC-022 (change password), SEC-023 (setting kept), SEC-026 (no session revocation on the switch). SEC-019 handled by app-issued codes plus C-1, C-2, C-4, C-15, C-16. **Phase 07 re-review before PR #88, before the password PR and before the delete PR are merged** |
| Privacy | Codes never leak (RULE-094). The owner's e-mail address also receives sign-in and reset codes (already the alert address, RULE-046). The leaked-password check sends only a 5-character hash prefix. "Forgot password" stores nothing for unknown addresses. Delete by category: the owner can keep some data on purpose; a ready export may still hold deleted data (EC-150, warned). `auth_email_code` rows are deleted 24 hours after expiry (P) |
| Operations / cost | Sign-in and reset depend on e-mail delivery when the app is off (R-20). Resend free plan: 100 e-mails a day (ADR-011, not re-verified); codes are limited to 5 per hour per account. Production needs the sending domain (C-10). No new paid service |
| Code already written | PR #88 (A5) reworked: the password-only path, recovery codes, the warning and re-authentication on the switch, the alert e-mails on the switch and session revocation are removed; the SEC-020, SEC-021 (now: activity entry only), SEC-024 fixes and the column grants are kept and renamed. New code: e-mailed codes, change and forgot password, forced change, delete by category. §8 |
| Owner effort | Approve the staging migrations; set the Supabase options C-15/C-16 (and C-1, C-2, C-4 on production); protect the mailbox with its own 2-step sign-in; read the Arabic texts in the PRs; if the current password is shorter than 8 characters, change it at the first sign-in after B3 |
| Schedule | B1..B5 with security reviews (§8). Production stays on hold until the owner says all enhancements are done |

## 5. Affected IDs

Changed: BR-018, BR-020, RULE-062, RULE-063, RULE-065, RULE-066, EC-103, EC-105, EC-106, FR-063, FR-065, FR-067, FR-112, NFR-004,
UC-001, UC-021, UC-025, US-001, US-056, US-096, TC-001, TC-172, TC-211, TC-317, API-002, API-003, API-007, API-008, API-104, API-117,
API-118, API-119, ADR-004, ADR-011, ADR-016 (amendments), P-09, P-14, R-17. Superseded: RULE-088, EC-104, TC-314, TC-315, TC-316,
TC-318, CR-016 Q-11, Q-12, Q-13, Q-14. Deprecated: API-004, API-005. New: RULE-089..RULE-096, EC-110..EC-152, FR-114, FR-115, FR-116,
NFR-024, NFR-025, UC-026, UC-027, US-098, US-099, US-100, TC-324..TC-363, API-120..API-128, P-15, P-16, P-17, R-19..R-23, OQ-26.
Security findings: SEC-018, SEC-019, SEC-020 (fix kept), SEC-021 (fix kept, now an activity entry instead of an alert), SEC-022,
SEC-023, SEC-024 (fix kept, text updated), SEC-025 (deploy order kept), SEC-026. Linked, unchanged: RULE-042, RULE-046, RULE-050,
RULE-072, NFR-021, SEC-001, SEC-009, TD-062, ENH-009.

## 6. Out of scope

- **"App only" (refuse e-mailed codes when the app is on):** not now (Q-2); a later small CR if wanted.
- Changing the account e-mail address; passkeys (WebAuthn); SMS codes; per-organisation enforcement (Wave C).
- **Delete account (ENH-014):** stays in Wave C (CR-016). "Delete everything" never removes the account, e-mail, password or sign-in
  settings.
- Deleting single items inside a category from this dialog (single items are deleted on their own pages and the Trash, RULE-064).

## 7. Owner decisions (2026-12-15)

The owner answered every question in chat on 2026-12-15. Each answer below is the owner's decision; nothing here is "proposed"
any more except the small details listed after the table, which the analyst filled in within those decisions.

**Owner decision 2026-12-15: minimum 8 (changed from 12).** The minimum password length is **8** characters (the maximum stays 64; the leaked-password check, "not the same as the current one" and NFC-normalised counting stay). A password shorter than 8 forces a change. Also confirmed by the owner on 2026-12-15: "Delete everything" opens with nothing ticked; risks R-19, R-22 and R-23 are accepted by the owner 2026-12-15. Confirmed by the owner 2026-12-15: while a password change is forced, Telegram and scheduled jobs keep working; only the web app is blocked.

| # | Question | Owner decision 2026-12-15 |
|---|---|---|
| Q-1 | Is our reading of your SEC-018 decision right? | **Yes.** The password alone never signs in; by default password + a code e-mailed to the verified address; the authenticator app is optional and off by default; when it is on, after the password **the owner chooses** "E-mail me a code" or "Use my app" (an explicit choice on the screen; no e-mail until chosen) |
| Q-2 | Trade-off "as safe as your mailbox"; "app only" option? | **Accepted; no "app only".** Protect the mailbox with its own 2-step sign-in |
| Q-3 | E-mailed code rules | **6 digits, valid 10 minutes, usable once, only the newest code works, bound to its purpose and attempt; 5 wrong entries end it; every wrong entry counts towards the lockout (5 in 15 minutes → 15 minutes locked + e-mail, RULE-066)** |
| Q-4 | Sending limits | **Codes only after a correct password (sign-in), from a signed-in session (other purposes) or by "Forgot password" to the account's address; "Send a new code" after 60 seconds; at most 5 per hour; asking is not a failure; while locked no code is sent** |
| Q-5 | How long does the sign-in step stay open? | **10 minutes after the last code, at most 30 minutes after the password** |
| Q-6 | E-mail down or slow? | **The app says the code could not be sent; try again or use the app if it is on. Never the password alone** |
| Q-7 | Recovery codes? | **Removed** (existing ones deleted). Lost phone: e-mailed code; lost mailbox: the app if on; both: operator runbook C-14 |
| Q-8 | First sign-in of a new account | **Password + e-mailed code; no forced app set-up; Settings → Security suggests the app** |
| Q-9 | Staging account with a verified app and 10 recovery codes | **The app stays on; recovery codes deleted; the smoke test keeps signing in with its app secret** |
| Q-10 | Turning the app on | **A simple switch with no password and no e-mailed code.** Every time it goes from off to on, a **new** QR code is shown (a new factor; any old factor removed); the owner types the first app code **once** to confirm the scan; until confirmed the app stays off |
| Q-11 | Turning the app off | **A simple switch: no warning step, no password, no code.** Every app factor is removed |
| Q-12 | Sessions and alerts when the app is turned on or off | **No session is signed out and no alert e-mail (nor in-app alert) is sent; only an activity log entry.** The owner's reasoning: the e-mailed code still protects every sign-in, so the switch alone never lets anyone in. **Security consequence (re-assessed):** someone using an already open session (for example a computer left signed in) can switch the app on with their own phone, or off, and the owner learns it only from the activity log or the Settings screen. They still need the password and a code to sign in again. If they also know the password, their own app then lets them sign in without the owner's mailbox, and a self-service reset would need their app; the owner fixes it by switching off and on again (new QR) and changing the password. Recorded as R-22 and EC-145 |
| Q-13 | How is the e-mailed code built? | **By the app**, not with Supabase's e-mail sign-in. Supabase's own sign-in links and reset e-mails are refused through the Send Email Hook (C-15). An app factor added directly at Supabase is removed at the next sign-in with an alert |
| Q-14 | Supabase settings as a production precondition | **Yes:** hardening C-1, C-2, C-4, C-15, C-16 before production (and on staging before the reworked A5); on the free plan the app checks new passwords against the leaked list itself |
| Q-15 | Change password flow | **In the owner's order:** Settings → Security → Change password: current password, new password, confirm new password → the system validates (8–64 characters, not the current one, not a known leaked password) → **then** a one-time code is sent (e-mail, or the app if it is on and chosen) → entering it confirms the change |
| Q-16 | After a successful change | **Every session ends, including the current one; alert e-mail kept; Telegram links stay** |
| Q-17 | Leaked-password list unreachable | **Accept with a warning and log it** |
| Q-18 | "Forgot password" | **Add self-service "Forgot password" now (not Wave C):** sign-in page → "Forgot password" → e-mail → identical response whether or not the address exists (no enumeration) → reset code e-mailed (same code rules, limits and lockout) → code → **if the authenticator app is on, also an app code** (mailbox compromise alone must not take over) → new password twice (8+, not leaked, not the current one) → every session ends → sign in with the new password; alert e-mail "Your password was reset"; activity entry. Supabase's own reset e-mails stay blocked (C-15); the app owns the flow |
| Q-19 | Passwords shorter than 8 | **A minimum of 8 characters is mandatory (owner decision 2026-12-15: minimum 8, changed from 12).** An existing shorter password still signs in (password + code), but the app then forces a password change before anything else can be used, **enforced by the server**. How the server knows (the length is never stored): at sign-in the server has the typed password in memory, counts its characters there, keeps only a yes/no flag on the sign-in attempt and then on the session (`password_change_required`), and refuses every request of that session except the change-password steps, the own profile and sign-out (`403 PASSWORD_CHANGE_REQUIRED`) |
| Q-20 | Alert texts that say "change your password" | **Reworded to point to Settings → Security → Change password.** Value: the lockout alert warns that someone may be guessing the password and links straight to the fix |
| Q-21 | "Delete everything": tick categories? | **Yes: the owner chooses** with a tick box per category (13 categories, §3.7, derived from RULE-062 and the data model). Before the typed phrase the dialog shows exactly what will be removed and what stays. Never removable this way: account, e-mail address, password, sign-in settings. Dependencies are stated per category (§3.7); nothing ticked → the button is disabled |
| Q-22 | Sessions and sign-in settings on "Delete everything" | **No session is signed out**; other sessions show the emptied data when they refresh. Account, e-mail, password and sign-in settings always stay |
| Q-23 | Build plan | **PR #88 reworked in place** for B1 (sign-in with e-mailed code and the app choice) and B2 (app on/off switch); **B3** change password + forgot password in a separate PR (strongest model, high effort, own security review); **B4** delete by category in a separate PR (strongest model for the deletion logic and any migration); **B5** Supabase settings; a phase 07 review before each security merge (§8) |
| Q-24 | Staging | **The rewritten migrations and the Supabase hook on staging, each with the owner's approval at that moment** (CLAUDE.md §6) |
| Q-25 | Non-additive contract changes in `/api/v1`? | **Yes, keep `/api/v1`**; the only client is the app's own web front end, shipped with the server |
| Q-26 | (Added by the owner) One-time codes | **No code (e-mailed, app or reset code) ever appears in any API response, page, log, error, analytics or activity metadata; only a hash is stored; e-mail is the only channel.** A test asserts that responses and logs never contain the code (RULE-094, NFR-025, TC-351) |

**Details the analyst filled in within the decisions above (P):** change them in the PR if you disagree; otherwise merging accepts them.

| Detail | Value (P) | Where |
|---|---|---|
| Password length counted as | Unicode characters after NFC normalisation (Arabic letters count one each) | RULE-092, RULE-096 |
| Wrong first app code when switching the app on | Refused, **not** counted towards the sign-in lockout (it is not a sign-in); 5 wrong codes cancel the set-up | RULE-091, EC-143 |
| Forced change and Telegram | **Owner decision 2026-12-15:** Telegram and scheduled jobs keep working while a password change is forced; only the web app is blocked (they are not sessions and cannot change a password) | RULE-096, EC-140 |
| Reset steps timing | Reset code 10 minutes; new password within 10 minutes after the codes; whole reset at most 30 minutes | RULE-095, EC-137 |
| Reset and lockout | The reset endpoints never answer "locked" (no enumeration); while locked no code is sent or accepted; the lockout e-mail still goes out | RULE-095, EC-135 |
| No-enumeration timing | Median answer times for known and unknown addresses within 100 ms of each other | TC-354 |
| Per-IP limit on "Forgot password" | 10 requests per minute per IP, same answer for every address when exceeded | RULE-095, API-125 |
| Delete dialog start state | Nothing ticked; "Select all" available (confirmed by the owner 2026-12-15) | RULE-093 |
| Delete and exports | A pending export is always cancelled; a ready export stays unless "Data exports" is ticked, with a warning that it still holds the removed data | RULE-093, EC-150 |
| Custom agents removed, knowledge kept | Knowledge only those agents could use goes to the Trash (30 days) instead of becoming shared | RULE-093, EC-147 |

## 8. Build plan (after this CR is merged)

Models and effort follow CLAUDE.md §6; the main session states the choice in one line. IDs go in commit messages and test names.
PR #88 stays open and is reworked in place (merge `main`, no rebase, no force-push). One helper agent at a time. Production deploy
stays on hold.

| Slice | Content | Model and effort | Tests |
|---|---|---|---|
| **B1** (PR #88) | **Sign-in with the e-mailed code and the app choice.** Rewrite the A5 migration (never applied): `app_user.totp_enabled` (true where a verified TOTP factor exists), column grants as in A5, `ops.auth_email_code`, drop `mfa_recovery_code`, challenge purposes, activity events. E-mail code service (keyed hash, limits, Resend at once, `EMAIL_CODE_NOT_SENT`); **code secrecy (RULE-094): log and Sentry redaction, no debug echo, activity allow-list, guard test**; API-002, API-003, API-007, API-120, API-121 (`reauthenticate`), API-123 (hook, signature check, refusal); remove the password-only path and recovery codes; sign-in screen with the explicit choice "E-mail me a code" / "Use my app"; repair of out-of-step factors (EC-118, EC-119); `openapi.yaml` fields made required and new error codes added to the catalogue; sequence diagrams for sign-in and re-authentication | **Strongest model, high effort** (authentication, migration) | TC-324..TC-337, TC-351, TC-001, TC-211, TC-317 |
| **B2** (PR #88) | **Authenticator app on/off switch.** API-117 and API-118 without password or code; new factor and QR code on every off → on, old factors removed (SEC-020 fix kept); API-119 confirms once (wrong code not counted, 5 wrong cancel); no session revocation, **no alert e-mail or in-app alert**, activity entry only (the SEC-021 alert becomes the activity entry); Settings → Security switch and honest note; `Me.authenticatorAppEnabled`; remove API-004/API-005; sequence diagram | **Strongest model, high effort** | TC-338..TC-341, TC-360 |
| **B1/B2 review** | **Phase 07 re-review of PR #88 before merge**: RULE-089..RULE-091, RULE-094, SEC-018 restated, SEC-019 controls, SEC-023, SEC-026 closed, the silent switch (R-22), NFR-004 / ASVS wording for e-mailed codes (to verify: NIST SP 800-63B, which ASVS level 2 follows, restricts e-mail as an out-of-band authenticator), hosted settings C-1, C-2, C-4, C-15, C-16 checklist | **Strongest model, high effort** | `security-review.md` §8 updated; TC-317, TC-325, TC-337, TC-351 evidence |
| **B3** (new PR) | **Change password + forgot password + forced change.** API-122 (checks first, then the code), API-121 (`change_password`), API-124, API-125..API-128; policy and leaked-password check (Supabase or the app's own); `PUT /user` with the provider session (change) and admin update (reset); revoke every session; alerts "password changed" and "password reset"; activity `password_changed`, `password_reset`; retried revocation job; no-enumeration timing; the session flag `password_change_required` set at sign-in and enforced on every route (`PASSWORD_CHANGE_REQUIRED`); `Me.passwordChangeRequired`; Settings → Security form, sign-in page "Forgot password" link and pages; alert wording (SEC-022, Q-20); `owner:create` minimum 8; runbook C-14 text; sequence diagrams as in `api-sequence-diagrams.md` | **Strongest model, high effort** (authentication) | TC-342..TC-347, TC-352..TC-359 |
| **B3 review** | **Phase 07 review of B3 before merge** (own review: enumeration, reset takeover paths, R-23, forced-change enforcement on every route, code secrecy on the new routes) | **Strongest model, high effort** | SEC findings for B3 |
| **B4** (new PR) | **Delete by category.** `DeleteEverythingRequest.categories`, `DeletionReceipt.categories`, migration `deletion_request.categories` (and any data-model change it needs), the per-category purge with the dependencies of §3.7, **no session revocation**, pending-export cancel, the guard test against `PURGE_ORDER`; keep `totp_enabled` and the factor (remove the A5 reset to "on"); dialog with tick boxes, "Select all", summary in Arabic and English | **Strongest model, high effort** for the deletion logic and the migration (data deletion); the dialog texts in the same run | TC-348, TC-349, TC-361..TC-363, TC-172, TC-173 |
| **B4 review** | **Phase 07 review of B4 before merge** (deletion scope, re-authentication, dependencies, nothing left that should go, nothing removed that should stay) | **Strongest model, high effort** | SEC findings for B4 |
| **B5** (owner + devops) | Supabase settings on staging (C-15 hook, C-16 if available) with the owner; production precondition list C-1, C-2, C-4, C-15, C-16 added to the phase 09 checklist and runbook C-14 | **Cheaper model, medium effort** (checklist and runbook text); the owner sets the switches | TC-337 (manual part), TC-347, TC-350 |

Order: B1 + B2 (PR #88) with the re-review, then B3 with its review, then B4 with its review (the owner may swap B3 and B4); B5 before
the reworked A5 is deployed to staging. The A5 deploy order of SEC-025 still applies: the migration first, then the code. Each
staging migration waits for the owner's approval at that moment (Q-24). Each slice updates `docs/05-development/progress.md` and the
Code column of the traceability matrix.

## 9. Decision (owner)

The owner answered §7 on 2026-12-15. Merging this CR PR approves the changes, those answers and the (P) details listed after the
§7 table that the owner did not change. Gate file(s) `revision:` bumped: `03-analysis` 12 → **13**, `04-design` 13 → **14**.
