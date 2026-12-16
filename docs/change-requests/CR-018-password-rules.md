# Change Request CR-018 — Password rules and a certain save result

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-16 in chat, while PR #92 (CR-017 slice B3: change password, forgot password, forced change) is on hold. Written up by the business-analyst |
| Raised in phase | 08 (UAT) / pre-production, during the review of CR-017 slice B3 (PR #92, branch `feat/CR-017-change-password`) |
| Date | 2026-12-16 |
| Affects approved phase(s) | 03, 04 (and the approved CR-017: RULE-092, RULE-095, RULE-096, FR-115, FR-116, US-099, US-100, UC-026, UC-027, P-16, P-17, EC-120, EC-138, EC-140, TC-343, TC-357, TC-358; the as-built deviation DEV-170 in PR #92) |
| Priority | High (the owner holds PR #92 until this CR is merged; its changes are then built into PR #92 itself) |
| Status | Proposed. The owner's decisions A to D of 2026-12-16 are recorded in §7 as decided; **§7.2 lists the questions still open, each with a recommended answer**. Merging this PR approves the CR and every recommended answer the owner does not change |

> **Summary for the owner**
>
> This CR turns your four decisions of 2026-12-16 into rules, screens, tests and design. **No code is changed here**; the changes
> are built into PR #92 afterwards (§8).
>
> 1. **New password rules (your decision A).** 8 to 20 characters; at least one English capital letter (A-Z), one English small
>    letter (a-z), one digit (0-9) and one special character; only English letters, digits and special characters are allowed
>    (**no spaces, no Arabic letters**); not your current password; typed the same twice; not a password known from data leaks
>    (the existing leak check stays). "Special character" means the 32 symbols of a standard English keyboard
>    (`` ! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \ ] ^ _ ` { | } ~ ``); you may narrow the list (§7.2 Q-1).
> 2. **Your old password keeps working until your next web sign-in.** If it does not meet the new rules, the app signs you in
>    (password and code) and then shows only the "choose a new password" screen, as it already does for passwords under 8
>    characters. Telegram and the background jobs keep working.
> 3. **The rules are shown and checked live (your decision B).** Under the password field the five rules (your exact Arabic text,
>    with matching English) turn green one by one while you type; the button stays disabled until every rule passes and both
>    fields match. The server checks the same rules again, so nothing slips through. Same on every screen that sets a password:
>    change password, forgot password, the forced change, and the `owner:create` command.
> 4. **The save result is never "unknown" (your decision D, replaces DEV-170).** When Supabase does not answer while saving the new
>    password, the app asks Supabase again. You see one of three things: **"Password changed"** (every session ends and you get
>    an alert e-mail), **"Your password was not changed. Try again"** (nothing else happens), or, only when Supabase cannot be
>    reached at all, **"We couldn't confirm the change yet"**: the app keeps checking in the background and finishes in exactly
>    one of the first two ways as soon as Supabase answers.
> 5. **What needs your answer (§7.2):** the exact list of special characters; four extra messages (disallowed characters, leaked
>    password, "confirm the password", the save results) in Arabic and English; whether you accept that the new rules differ from
>    the security standard we follow (it prefers long passphrases without required character types); and how the background check
>    keeps the new password safe while it waits (recommended: encrypted with the app's key, for at most 24 hours, deleted as soon as
>    Supabase answers).
>
> **Also handled:** the corrections the B3 security review asked for (condition B3-C5): CR-017 and ADR-004 now say the change uses
> Supabase's admin update, not `PUT /user`; the 72-byte Supabase limit (SEC-032) no longer matters, because a password now has at
> most 20 English characters (20 bytes).

## 1. What is wrong or missing

**A. Password rules.** CR-017 (RULE-092, RULE-096) allows 8 to 64 characters of any kind (Arabic letters and spaces included),
not leaked, not the current one, with no composition rules. The owner decided on 2026-12-16 to replace this with: 8 to 20
characters; at least one English capital letter, one English small letter, one digit and one special character; only English
letters, digits and special characters; no spaces and no Arabic letters; different from the current password; new and confirm must
match. Passwords that do not meet the new rules must be changed at the next web sign-in.

**B. How the rules are shown and checked.** The documents say the browser compares the two new values and the server returns every
failed rule after submit (DEV-168), but nothing requires the rules to be listed on the screen, updated live, or applied identically
on every screen; and the confirm field is never sent, so the server cannot check it. The owner asked for: validation on the frontend
**and** the backend; the rules under the password field with a live status per rule; submission blocked until every rule passes;
Arabic and English messages; the same behaviour on every screen that creates, changes or resets a password, and the same backend rule
in `owner:create`.

**C. Messages.** The owner gave the exact Arabic texts of the rules list and of nine validation messages (§3.5).

**D. The save result can be unknown.** In PR #92 the new password is set with Supabase's admin update. When Supabase does not answer
(time-out, network failure, 5xx), the outcome is unknown. DEV-170 first ended every session and sent the alert anyway; the owner
revised it on 2026-12-16 to "treat it as a refusal" (`503`, "The password was not changed. Try again."), accepting that the password
might in fact have changed while the other sessions stay signed in. The owner has now decided that the app must **never** leave the
result unknown: it checks with Supabase whether the new password is in effect and shows exactly one of "saved", "not saved" or, only
when Supabase cannot be reached at all, "we couldn't confirm yet", followed by a background check that ends in one of the first two.

**E. Document corrections asked by the B3 security review (condition B3-C5, `security-review.md` §10.4/§10.6 on PR #92).** CR-017
§2 (third Supabase bullet), CR-017 §3.6 step 3 and the ADR-004 CR-017 amendment §6 say the change uses `PUT /user` "so Supabase's
policy applies; the admin update would skip it". Current GoTrue runs the policy in both, and `PUT /user` is refused with an AAL1
session whenever a factor is verified (SEC-031); the build uses the admin update for both change and reset. RULE-092 needed the note
"and at most 72 bytes" (SEC-032).

## 2. Why it matters (evidence)

- Owner decisions of 2026-12-16 in chat (recorded in §7.1).
- As-built behaviour on the PR #92 branch (`git show origin/feat/CR-017-change-password:<path>`, read on 2026-12-16):
  - `src/modules/auth/password-policy.ts`: `PASSWORD_MIN = 8`, `PASSWORD_MAX = 64`, length in Unicode characters after NFC,
    `PASSWORD_MAX_BYTES = 72` (SEC-032), reasons `too_short`, `too_long`, `same_as_current`, `found_in_breach`; `isShortPassword`
    drives the forced change; Pwned Passwords range check with a 3-second time-out.
  - `src/modules/auth/service.ts` `claimAndSetPassword`: the attempt is claimed together with the job `auth.revoke_sessions`, then
    `setPasswordAsAdmin` is called; a thrown error (no answer) is logged as `auth.password_update_unknown`, the job is cancelled and
    `503 SERVICE_UNAVAILABLE` "The password was not changed. Try again." is returned (DEV-170 revised); a definite refusal cancels the
    job and answers `422` or `503`; `finishPasswordChange` ends every session exactly once.
  - `docs/05-development/progress.md` §3al and §4: DEV-167..DEV-171 (DEV-170 as revised by the owner on 2026-12-16: "Accepted residual
    risk: if Supabase did set the password without answering, other sessions stay signed in until the owner changes it again").
  - `docs/07-security/security-review.md` §10: SEC-031..SEC-036; condition **B3-C5**; ASVS 4.0.3 table §10.2 (2.1.2 "at least 64
    allowed", 2.1.4 "any printable Unicode", 2.1.9 "no composition rules" were passes under the CR-017 policy).
- Supabase Auth source read through Context7 on 2026-12-16 (`/supabase/auth`): a password sign-in can **rewrite the stored hash**
  (`internal/api/token.go`, `internal/models/user.go` `Authenticate` and `ReEncryptPassword`: bcrypt cost upgrade or re-encryption,
  written back only if the hash is unchanged). So "has the stored hash changed?" is **not** a reliable sign that a password changed
  (§3.6, option B rejected). The admin create endpoint accepts a `password_hash`; whether the admin **update** does was not verified
  and is not used.
- Security standard: NFR-004 targets OWASP ASVS 4.0.3 level 2. The new rules differ from ASVS 2.1.2 (at least 64 characters
  allowed), 2.1.4 (any printable Unicode, spaces included) and 2.1.9 (no composition rules). The analyst reads these requirements from
  the review table §10.2 of PR #92; the full ASVS text was not re-read for this CR. Recorded as risk R-24 and question Q-5.

## 3. Proposed change

### 3.1 Rules (owner decisions of 2026-12-16)

| Topic | Before (CR-017 as approved; PR #92 as built) | After (CR-018) |
|---|---|---|
| Password rules | RULE-092 / RULE-096: 8..64 Unicode characters after NFC, any characters (Arabic, spaces), no composition rules, not the current one, not leaked; plus at most 72 bytes (SEC-032, as built) | **RULE-097 (new, owner decision A):** a new password has **8 to 20 characters**; at least **one English capital letter (A-Z)**, **one English small letter (a-z)**, **one digit (0-9)** and **one special character**; **only** English letters, digits and special characters are allowed (**no spaces, no Arabic letters**, no other character); it is **not the current password**; the **new and confirm values are equal**; it is **not a known leaked password** (the existing check stays, fail-open as CR-017 Q-17). Special characters are the 32 printable ASCII symbols `` ! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \ ] ^ _ ` { \| } ~ `` (interpretation stated to the owner; Q-1). Letters are case-sensitive; nothing is trimmed or normalised **(P)**. Applies to change password, password reset, the forced change and `owner:create`; **never** to the sign-in password or the "current password" field (EC-158). The 72-byte Supabase limit (SEC-032) and NFC counting are moot: at most 20 ASCII characters = at most 20 bytes |
| How rules are shown and checked | Browser compares the two new values; server returns every failed rule after submit (DEV-168); no list on screen | **RULE-098 (new, owner decision B):** on every screen that creates, changes or resets a password, the rules list (§3.5, the owner's Arabic text and the English text) is shown **under the new-password field**; each rule shows its status (met / not met) and **updates while typing**; the submit button stays **disabled** until every rule is met and the confirm value matches; the messages are shown in the UI language (Arabic or English). The **server checks the same rules again** (the confirm value is sent and compared too) and answers every failed rule at once; the frontend and backend use one rule definition and one reason list. The leaked-password and same-as-current checks need the server, so they show after submit |
| Existing passwords | RULE-096: a password **under 8 characters** forces a change at the next web sign-in | **RULE-096 (amended):** **any existing password that does not meet RULE-097** (too short, longer than 20, a character type missing, a space, an Arabic letter or any other disallowed character) still signs in with password and code, and the session is marked "password change required" (same mechanism; only the yes/no is kept). Telegram and jobs keep working (CR-017 owner decision, unchanged) |
| Save result | DEV-170 (as revised 2026-12-16): no answer from Supabase = "not changed, try again", sessions kept; residual risk accepted | **RULE-099 (new, owner decision D):** the result of saving a new password (change or reset) is **never left unknown**. When Supabase does not answer, the app checks with Supabase whether the new password is in effect. **Saved** → "Password changed" (reset: "Password reset"), every session ends, alert e-mail and in-app alert, activity entry. **Not saved** → "Your password was not changed. Try again." and nothing else (no session ends, no alert, no activity entry for a change). **Supabase cannot be reached to check** → "We couldn't confirm the change yet", and the app keeps checking in the background and finishes **exactly once** in one of the two ways as soon as Supabase answers. The new password is never stored in clear; how the background check works is in §3.6 (Q-6, Q-7). **Replaces DEV-170 in both its original and revised forms** |

Edge cases (BRD §7, new): **EC-153** spaces, tabs or line breaks in a new password; **EC-154** Arabic letters, Arabic-Indic or
Persian digits, or an Arabic keyboard layout; **EC-155** other non-ASCII characters (accented letters, full-width letters or digits,
emoji, invisible characters, non-ASCII symbols such as `€`, `×`, `،`, `؟`); **EC-156** boundaries (7/8/20/21 characters) and one or
more character types missing; **EC-157** an existing password that does not meet RULE-097 at sign-in; **EC-158** the sign-in and
"current password" fields receive an old password that breaks RULE-097; **EC-159** a password that meets every rule but is a known
leaked one; **EC-160** the browser checks are bypassed (direct request, old cached page); **EC-161** the new password differs from
the current one only in letter case; **EC-162** the confirm field is empty or different; **EC-163** `owner:create` with a password
that breaks RULE-097; **EC-164** Supabase does not answer but saved the password; **EC-165** Supabase does not answer and did not
save it; **EC-166** Supabase cannot be reached to check (the owner may close the browser); **EC-167** a new change or reset while a
check is still pending; **EC-168** the pending check outlasts the keep window; **EC-169** a restart, deploy or two workers during a
pending check.

Rewritten: **EC-120** (limits become 7/8, 20/21; Arabic letters and spaces refused), **EC-138** (reset policy is RULE-097),
**EC-140** (forced change for any non-compliant password). Unchanged and still valid: EC-121 (leaked list unreachable: accepted with
a warning), EC-124 (sessions not ended after a saved password: retried job), EC-125, EC-141, EC-142.

### 3.2 Exact text changes

| Document | Section | Before | After |
|---|---|---|---|
| `03-analysis/BRD.md` | Version table | last row 0.11 (CR-017) | row **0.12** (CR-018) |
| `03-analysis/BRD.md` | RULE-065, RULE-092, RULE-095, RULE-096 | CR-017 text | CR-018 notes: policy is RULE-097; save result RULE-099; RULE-096 forces a change for any non-compliant password; RULE-092 notes the B3-C5 corrections (admin update; 72 bytes moot) |
| `03-analysis/BRD.md` | New §6.18 "Password rules and a certain save result (CR-018)" | — | **RULE-097, RULE-098, RULE-099** |
| `03-analysis/BRD.md` | §7 | ends at EC-152 | **EC-153..EC-169**; EC-120, EC-138, EC-140 rewritten |
| `03-analysis/BRD.md` | §12 | ends at OQ-26 | **OQ-27** (CR-018 §7.2) |
| `03-analysis/PRD.md` | Version table; FR-063, FR-115, FR-116, NFR-004; new **FR-117**, **FR-118**, **NFR-026**; §7 screens 1 and 9 | row 0.12 | row **0.13**; amendments; live rules on every password screen; certain save result; save-check security and timing |
| `03-analysis/use-cases.md` | Header note; UC-001 3g; UC-026; UC-027 | CR-017 | CR-018 policy, live rules, save outcomes (alternative flows 5d..5f, 6a..6c) |
| `03-analysis/process-diagrams.md` | Index; P-16; P-17; new **P-18** | CR-017 | P-16/P-17 policy text and save check; **P-18** "Confirm whether a new password was saved" |
| `03-analysis/user-stories.md` | Epic table; US-099; US-100; new **US-101**, **US-102** | CR-017 | rules scenarios updated; US-101 live rules; US-102 certain save result |
| `03-analysis/test-cases.md` | Intro; TC-343, TC-357, TC-358; new §14c | ends at TC-363 | **TC-364..TC-379** (§3.3); TC-343, TC-357, TC-358 updated |
| `03-analysis/impact-analysis.md` | §1; §2 | R-23 | row "Password rules and certain save result (CR-018)"; **R-24**, **R-25** |
| `04-design/adr/ADR-004-auth.md` | Header; CR-017 amendment §6; new amendment (CR-018) | `PUT /user` text | §6 corrected (B3-C5); CR-018 amendment: policy module, live rules, confirm sent, save check and its options |
| `04-design/openapi.yaml` | `info`; API-122, API-124, API-128; new API-129; schemas | 0.6.0, 128 operations | **0.7.0**, 129 operations (§3.4) |
| `04-design/api-documentation.md` | Version table; §1 count; §2 error codes; API-122, API-124, API-128; new API-129 | row 0.14 | row **0.15**; `PASSWORD_TOO_WEAK` reasons; new `PASSWORD_NOT_SAVED`, `PASSWORD_SAVE_PENDING` |
| `04-design/api-sequence-diagrams.md` | Version table; new "Confirm whether a new password was saved (CR-018)" | 0.12 on `main` | row **0.14** (0.13 is the CR-017 B3 as-built row of PR #92); new flow |
| `04-design/data-model.md` | Version table; new §2.11; §5 | row 0.14 on `main` | row **0.16** (0.15 is the CR-017 B3 as-built row of PR #92); `ops.auth_challenge` save columns (sealed pending copy), job `auth.password_save_check`; retention. **Designed, not applied** |
| `change-requests/CR-017-sign-in-security.md` | §2 (third Supabase bullet), §3.6 step 3 | `PUT /user`; "the admin update would skip them" | corrected with a "Corrected by CR-018 (B3-C5)" note; original kept struck through |
| `traceability-matrix.md` | Intro; §1; §2; §4; new §18 | — | new and changed links; counts |
| `gates/03-analysis.approved` | `revision` | 13 | **14** |
| `gates/04-design.approved` | `revision` | 14 | **15** |

### 3.3 New and changed test cases

Highest TC before this CR: TC-363 (CR-017), also on the PR #92 branch (checked with `git grep`).

| TC | Covers | What it proves | Automation |
|---|---|---|---|
| TC-364 | RULE-097, EC-156, US-101 | Boundaries and character types: 7 refused, 8 accepted, 20 accepted, 21 refused; each type missing alone and all four missing → every failed rule named; exactly one of each type accepted | Unit + Integration |
| TC-365 | RULE-097, EC-153, EC-154, EC-155 | Disallowed characters: a leading, trailing and middle space, a tab, a line break, an Arabic letter, Arabic-Indic and Persian digits, `é`, a full-width `Ａ`, an emoji, a no-break space, a zero-width space, `€`, `،`, `؟` → `disallowed_character`; nothing trimmed; Arabic-Indic digits never count as digits | Unit + Integration |
| TC-366 | RULE-097, Q-1 | Each of the 32 special characters alone satisfies the special-character rule (data-driven); a password without any of them fails it | Unit |
| TC-367 | RULE-098, FR-117, US-101, NFR-010 | Live rules list on each screen (change, forced change, reset): shown under the field in Arabic and English with the exact texts, each rule turns met / not met while typing (also on paste and delete), the button disabled until all rules pass and the confirm matches; RTL layout; the status is announced to a screen reader | E2E |
| TC-368 | RULE-098, US-101 | Message catalogue: the Arabic texts equal the owner's texts of §3.5 character for character; the English texts match §3.5; every reason code has a message in both languages; the save-result messages exist in both languages | Unit (messages) + Manual (owner reads) |
| TC-369 | RULE-098, EC-160, EC-163, US-101 | Same rules everywhere: direct API calls to API-122, API-124 and API-128 with each kind of bad password and a mismatched confirm → `422 PASSWORD_TOO_WEAK` with every reason, no code sent, nothing changed; `owner:create` refuses the same passwords with the same reasons | Integration + Unit (CLI) |
| TC-370 | EC-158, RULE-097 | Old passwords still work where a password is checked, not set: sign-in and the "current password" field accept a 25-character password, one with a space and one with Arabic letters (set through the admin API in the test); no rules list is shown on those fields | Integration + E2E |
| TC-371 | RULE-096, EC-157, US-099 | Forced change for non-compliant passwords: owners whose passwords are 12 small letters, 25 characters, or contain a space or an Arabic letter sign in with password and code and get only the change screen (`403 PASSWORD_CHANGE_REQUIRED` elsewhere); a compliant password is not marked; Telegram keeps working; nothing about the password is stored or logged | Integration + E2E |
| TC-372 | RULE-097, EC-159, EC-121 | A password that meets every rule but is leaked (`Password1!` in the fake list) → refused with the leaked message after submit; the leak service unreachable → accepted with the warning | Integration (fake service) |
| TC-373 | RULE-097, EC-161, EC-162 | Case-only difference from the current password accepted; the exact current password refused; empty and different confirm values: button disabled and message shown; the same mistakes sent directly are refused by the server (`required`, `confirm_mismatch`) | Unit + Integration + E2E |
| TC-374 | RULE-099, FR-118, US-102, EC-164 | Supabase saves the password but does not answer the first call; the retry answers → "Password changed" (reset: "Password reset"), every session ends, alert e-mail and in-app alert, activity entry, exactly once; for change and reset | Integration (fake provider) |
| TC-375 | RULE-099, EC-165 | No answer, then a definite refusal that the first call would also have got → "Your password was not changed. Try again."; no session ends, no alert, no activity entry for a change; the reset stays usable for another password | Integration |
| TC-376 | RULE-099, EC-166, API-129, US-102 | Supabase unreachable: `202` with a `saveToken` and "We couldn't confirm the change yet"; API-129 says `pending`; Supabase comes back → the background check finishes as saved (sessions end, alert) in one run and as not saved (in-app notice per Q-8) in another; API-129 then says `saved` / `not_saved`; an unknown or expired token answers `404` and reveals nothing | Integration (fake provider and clock) + E2E |
| TC-377 | RULE-099, EC-167, EC-169 | While pending: a new change (API-122) and a reset completion (API-128) answer `409 PASSWORD_SAVE_PENDING`; sign-in with the old password still works; a restart during pending resumes the check; the request and two job runs racing produce exactly one outcome, one alert and one activity entry | Integration |
| TC-378 | RULE-099, EC-168, NFR-026 | Keep window: the sealed copy is deleted at the first definite answer; with Supabase unreachable for the whole window it is deleted at the window end and the attempt ends as decided in Q-7 | Integration (clock) |
| TC-379 | RULE-099, NFR-026, RULE-094 | No password in clear: while pending, the database holds only the sealed copy (AES-256-GCM with the key-encryption key, bound to the attempt); the password never appears in a log, error report, job payload, response or table; after the result the sealed copy is gone | Security (Integration) |

Updated: **TC-343** (boundaries 7 / 8 / 20 / 21, each character type, disallowed characters, same as current, leaked, unreachable
check; Arabic letters and spaces now refused), **TC-357** (reset policy is RULE-097: 7, 21, a missing type, a space, leaked, the current
one refused; 8 and 20 compliant accepted), **TC-358** (the forced change is triggered by any non-compliant password, not only under 8;
TC-371 holds the new cases). The PR #92 test "DEV-170 no answer from the provider counts as a refusal" is **replaced** by TC-374..TC-377.

### 3.4 Design summary (ADR-004 amendment CR-018; details in the design documents)

**One rule definition (RULE-097, RULE-098).** One policy module is used by the browser forms and by the server (the developer may
share the code or keep two copies tested against one shared table of cases; P). It returns reasons in this order: `required`,
`too_short`, `too_long`, `no_uppercase`, `no_lowercase`, `no_digit`, `no_special`, `disallowed_character`, `confirm_mismatch`
(browser and server), then `same_as_current` and `found_in_breach` (server only). Character classes are exact ASCII ranges: capital
`A-Z` (0x41..0x5A), small `a-z` (0x61..0x7A), digit `0-9` (0x30..0x39), special = the 32 printable ASCII symbols (0x21..0x2F,
0x3A..0x40, 0x5B..0x60, 0x7B..0x7E); every other character (space 0x20 included) is `disallowed_character`. No trimming, no NFC.
Length = number of characters (= bytes, as every allowed character is ASCII). `PASSWORD_MAX_BYTES` and the 72-byte note of SEC-032
are removed; `samePassword` compares exactly (case-sensitive). The sign-in request keeps `password` 1..256 characters, and the
change request keeps `currentPassword` up to 256 characters (EC-158). `owner:create` uses the same module.

**Confirm value sent (RULE-098 "validate on the backend").** API-122 and API-128 gain `confirmPassword`; the server compares it with
`newPassword` (reason `confirm_mismatch`). API-124 keeps sending `newPassword` (bound to step 1 by the keyed hash). The new field is
optional in the contract until B3b ships it, then required (CR-016 convention).

**Contract (openapi.yaml 0.7.0, 129 operations).** `Problem.reasons` gains `required`, `no_uppercase`, `no_lowercase`, `no_digit`,
`no_special`, `disallowed_character`, `confirm_mismatch`. A reusable `NewPassword` schema documents RULE-097 (`minLength: 8`,
`maxLength: 20`, an ECMA-262 `pattern`); as built (DEV-168, kept) the server answers **every** violation with
`422 PASSWORD_TOO_WEAK` and all reasons, never `400`, so the schema documents the rule rather than rejecting early. API-124 and
API-128 answer `200` (saved), `202 PasswordSavePending` (`saveToken`, `checkAgainAfterSeconds`) or `503 PASSWORD_NOT_SAVED`
(new code; replaces the DEV-170 `503 SERVICE_UNAVAILABLE` "not changed"); API-122 and API-128 answer `409 PASSWORD_SAVE_PENDING`
(new code) while an earlier save of the same person is still being checked. **New API-129** `POST /auth/password/save-status`
(public, body `saveToken`, answers `pending`, `saved` or `not_saved`; `404` for an unknown or expired token). `Me.passwordSavePending`
(optional) lets Settings show the pending note after a reload.

**Certain save result (RULE-099).** §3.6.

**Data (designed, not applied).** `ops.auth_challenge` gains `save_state` (`pending`, `saved`, `not_saved`), `save_token_hash`,
`save_deadline` and `pending_password` (the sealed copy, allowed only while `save_state = 'pending'`); job `auth.password_save_check`
in the existing `ops.job` table (ids only in the payload). One small migration in PR #92 (or folded into its not-yet-applied
`20261216000000_password_change.sql`, P; it is applied to staging only with the owner's approval, migration first, SEC-025).

### 3.5 Messages (owner's Arabic texts used exactly; English written to match)

**Rules list** (under the new-password field; each line shows met / not met):

| # | Arabic (owner, exact) | English |
|---|---|---|
| L1 | يجب أن تتكون كلمة المرور من 8 إلى 20 خانة. | The password must be 8 to 20 characters long. |
| L2 | يجب أن تحتوي على حرف إنجليزي كبير واحد على الأقل (A-Z). | It must contain at least one English capital letter (A-Z). |
| L3 | يجب أن تحتوي على حرف إنجليزي صغير واحد على الأقل (a-z). | It must contain at least one English small letter (a-z). |
| L4 | يجب أن تحتوي على رقم واحد على الأقل (0-9). | It must contain at least one digit (0-9). |
| L5 | يجب أن تحتوي على رمز خاص واحد على الأقل (مثل: @، #، $، !، %، &، *). | It must contain at least one special character (e.g. @, #, $, !, %, &, *). |
| L6 (proposed, Q-2) | يجب أن تحتوي فقط على أحرف إنجليزية وأرقام ورموز خاصة، بدون مسافات أو أحرف عربية. | It may contain only English letters, digits and special characters, with no spaces or Arabic letters. |

**Validation messages** (reason code → message):

| Reason | Arabic (owner, exact) | English |
|---|---|---|
| `required` (Required) | يرجى إدخال كلمة المرور. | Please enter the password. |
| `too_short` (Minimum Length) | يجب ألا تقل كلمة المرور عن 8 خانات. | The password must be at least 8 characters. |
| `too_long` (Maximum Length) | يجب ألا تتجاوز كلمة المرور 20 خانة. | The password must not be longer than 20 characters. |
| `no_uppercase` (Uppercase Letter) | يجب أن تحتوي كلمة المرور على حرف إنجليزي كبير واحد على الأقل. | The password must contain at least one English capital letter. |
| `no_lowercase` (Lowercase Letter) | يجب أن تحتوي كلمة المرور على حرف إنجليزي صغير واحد على الأقل. | The password must contain at least one English small letter. |
| `no_digit` (Number) | يجب أن تحتوي كلمة المرور على رقم واحد على الأقل. | The password must contain at least one digit. |
| `no_special` (Special Character) | يجب أن تحتوي كلمة المرور على رمز خاص واحد على الأقل. | The password must contain at least one special character. |
| `same_as_current` (Current Password) | يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور الحالية. | The new password must be different from the current password. |
| `confirm_mismatch` (Password Mismatch) | كلمتا المرور غير متطابقتين. | The passwords do not match. |

**Messages the analyst proposes (not given by the owner; Q-2, Q-3, Q-4):**

| Where | Arabic (proposed) | English (proposed) |
|---|---|---|
| `disallowed_character` | يجب أن تحتوي كلمة المرور على أحرف إنجليزية وأرقام ورموز خاصة فقط، بدون مسافات أو أحرف عربية. | The password may contain only English letters, digits and special characters, with no spaces or Arabic letters. |
| `found_in_breach` | كلمة المرور هذه ضعيفة: ظهرت في تسريب بيانات معروف. يرجى اختيار كلمة مرور أخرى. | This password is weak: it has appeared in a known data leak. Please choose a different one. |
| Confirm field empty | يرجى تأكيد كلمة المرور. | Please confirm the password. |
| Current-password field empty | يرجى إدخال كلمة المرور الحالية. | Please enter your current password. |
| Forced change screen (RULE-096) | كلمة المرور الحالية لا تستوفي قواعد كلمة المرور الجديدة. يرجى اختيار كلمة مرور جديدة للمتابعة. | Your password does not meet the new password rules. Choose a new one to continue. |
| Saved (change) | تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة. | Password changed. Sign in with your new password. |
| Saved (reset) | تمت إعادة تعيين كلمة المرور. سجّل الدخول بكلمة المرور الجديدة ورمز التحقق. | Password reset. Sign in with your new password and a code. |
| Not saved | لم يتم تغيير كلمة المرور. يرجى المحاولة مرة أخرى. | Your password was not changed. Try again. |
| Could not confirm yet | لم نتمكن من تأكيد التغيير بعد. سنواصل التحقق وسننهي العملية تلقائيًا، وستظهر النتيجة هنا. إذا تم الحفظ فسيتم تسجيل الخروج من جميع الجلسات وستصلك رسالة بالبريد الإلكتروني. | We couldn't confirm the change yet. We'll keep checking and finish it automatically, and the result will appear here. If it was saved, every session will be signed out and you'll get an e-mail. |
| A save is still being checked (`PASSWORD_SAVE_PENDING`) | ما زلنا نتحقق من تغيير سابق لكلمة المرور. يرجى المحاولة بعد بضع دقائق. | An earlier password change is still being confirmed. Please try again in a few minutes. |
| Background result "not saved" (in-app notice, Q-8) | لم يتم حفظ تغيير كلمة المرور الذي طلبته، وما زالت كلمة المرور السابقة سارية. يرجى المحاولة مرة أخرى. | The password change you asked for was not saved; your previous password still works. Please try again. |

The CR-017 alerts "Your password was changed …" and "Your password was reset …" (CR-017 §3.5) are unchanged. The B3 texts
`changePassword.rules` and `changePassword.reason_too_long` (SEC-032 wording "at most 72 bytes") are replaced by the texts above
(condition B3-C3 then covers the new texts).

### 3.6 Certain save result: how it works (RULE-099, ADR-004 amendment CR-018)

**What counts as an answer.** Supabase's admin update (`PUT /admin/users/{id}`) either answers `2xx` (the password is set) or a
definite refusal, or gives **no answer** (time-out, network failure, `5xx`). After a call without an answer, a later refusal is
trusted as "not saved" **only** when the first call would have been refused the same way (policy `422 weak_password`, `400`
validation, `401`/`403` key, `404` user); `408`, `409`, `429` and `5xx` count as "no answer" (the first call may still have been
applied).

**Why "retry the same update" is the check.** Setting the same new password again is idempotent in effect: whatever the first call
did, a `2xx` to the retry means the new password **is** in effect now. So the retry turns an unknown result into a certain one
without reading Supabase internals and without a race (an earlier call that commits late sets the same password). The admin update
has no same-password check (SEC-036 note), so a repeat is accepted.

**In the request (password in memory only).**
1. The attempt is claimed with the job `auth.revoke_sessions` (as built). First call, time-out 8 s **(P)**.
2. `2xx` → **saved**: the CR-017 step-3 transaction (every session ends, activity, alert), answer `200`.
3. Definite refusal → **not saved**: job cancelled, answer `422 PASSWORD_TOO_WEAK` (policy) or `503 PASSWORD_NOT_SAVED`.
4. No answer → retry the same update up to 2 times (after 2 s and 5 s, P); the whole request answers within **30 s (P)**. The first
   `2xx` → saved; a trusted refusal → not saved.
5. Still no answer → **pending**: the attempt gets `save_state = 'pending'`, a fresh `saveToken` (only its hash stored), a deadline,
   and the job `auth.password_save_check`; the answer is `202 PasswordSavePending` and the screen says "We couldn't confirm the change
   yet". The current session continues; nothing else changes yet.

**In the background (the options; the owner chooses, Q-6).** The background job must be able to ask Supabase again after the
request has ended, without keeping the password in clear.

| Option | How | Assessment |
|---|---|---|
| **A. Sealed copy, retry the same update (recommended)** | When (and only when) the request goes pending, the new password is sealed with the app's key-encryption key (AES-256-GCM, the existing keyring of ADR-014, additional data = attempt id and user id) into `ops.auth_challenge.pending_password`. The job opens it in memory, retries the admin update every 30 s for 10 minutes, then every 2 minutes **(P)**, and applies the same answer rules. The sealed copy is deleted in the same transaction as the result, when the attempt ends, and at the latest at the keep-window end (24 h, P, Q-7) | Uses only Supabase's public admin API; no race; certain result as soon as Supabase answers. Cost: an encrypted copy of a password exists while pending (usually seconds to minutes). Reaching it needs the database **and** the key-encryption key, the same protection as the owner's AI keys, which are kept sealed indefinitely. New risk R-25 |
| B. No copy: compare a fingerprint of Supabase's stored hash | A database function returns a keyed hash of `auth.users.encrypted_password` before the first call and later; changed = saved | **Not recommended.** Supabase rewrites the stored hash on some sign-ins (cost upgrade or re-encryption; Context7, `token.go`, `user.go`), so "changed" can be wrong; a late commit can turn "unchanged" into wrong; it depends on Supabase's internal `auth` schema, which is not a public contract |
| C. Sealed copy, verify by signing in with the new password | As A, but the job signs in at Supabase with the new password; success = saved, "invalid credentials" = not saved | **Not recommended.** Needs the copy as well; a sign-in can race a late commit (wrong "not saved"); each check creates a provider session and uses Supabase's low Auth rate limits (C-2) |
| D. Memory only, no background | Retry only inside the request | **Rejected:** cannot meet the owner's requirement when Supabase is down for longer than one request |

**Finishing (exactly once).** The result is written by one transaction that moves `save_state` from `pending` to `saved` or
`not_saved` (`… where save_state = 'pending'`), so the request, a job run and a retry can never both finish it (EC-169). **Saved:** the
CR-017 step-3 transaction runs in the same transaction (every session ends, this one included; activity `password_changed` or
`password_reset`; alert in-app and by e-mail), the sealed copy is deleted. **Not saved:** the sealed copy is deleted; for a change,
the attempt closes and an in-app notice is written (Q-8); for a reset, the reset reopens for another password if it is still within
its 30 minutes. The browser that is still open polls API-129 every 10 s **(P)** and shows the result; after "saved" its session is
gone and it shows the sign-in page with "Password changed".

**While pending (EC-167).** A new change (API-122) or reset completion (API-128) of the same person answers
`409 PASSWORD_SAVE_PENDING`; signing in keeps working with the password Supabase has (the old one until the result is known). The
Supabase "password changed" notification (API-123, C-16) during a pending save and up to 10 minutes after its result is treated as the
app's own (no "changed outside the app" alert; extends DEV-160).

**Keep window end (EC-168, Q-7).** If Supabase stays unreachable for the whole window (24 h, P), the sealed copy is deleted. The
recommended ending is fail-safe for security: **every session ends** and the owner gets an e-mail "We could not confirm your password
change for 24 hours. For your safety every session was signed out. Try your new password first; if it does not work, your previous
password still works." This is the only case that does not end as "saved" or "not saved"; it happens only after a full day in which no
sign-in could work either. Alternative: keep the sealed copy and keep checking with no limit.

### 3.7 Corrections asked by the B3 security review (B3-C5)

| Document | Before | After |
|---|---|---|
| CR-017 §2, third Supabase bullet | "the **admin update** (`PUT /admin/users/{id}`) does **not** run it (source `internal/api/password.go`, `admin.go`)" | Struck through; "Corrected by CR-018 (B3-C5): current GoTrue runs the strength check in both `PUT /user` and the admin update (security review §10, Context7 2026-12-15)" |
| CR-017 §3.6 step 3 | "set with the **user's own** Supabase update (`PUT /user` …) … (the admin update would skip them)" | Struck through; "Corrected by CR-018 (B3-C5): set with the admin update (`PUT /admin/users/{id}`), as the reset; `PUT /user` is refused with an AAL1 session whenever a factor is verified (SEC-031), and the admin update runs the same policy" |
| ADR-004, CR-017 amendment §6 | Same `PUT /user` statement; "The upper limit of Supabase's password length is counted in bytes (not verified)" | Corrected in place (struck through with the correction); the 72-byte limit is verified (SEC-032) and moot under RULE-097 |
| RULE-092 | No byte note | Note: "at most 72 bytes" (SEC-032) applied in B3; moot under RULE-097 (at most 20 ASCII characters) |

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | RULE-097, RULE-098, RULE-099, EC-153..EC-169, FR-117, FR-118, NFR-026, US-101, US-102, TC-364..TC-379 added; RULE-065, RULE-092, RULE-095, RULE-096, EC-120, EC-138, EC-140, FR-063, FR-115, FR-116, NFR-004, UC-001, UC-026, UC-027, US-099, US-100, P-16, P-17, TC-343, TC-357, TC-358 updated; P-18 added. Counts after CR-018: business rules 96 v1 IDs (95 in force), edge cases 166, TCs 379 (4 superseded), FRs 90, user stories 79, NFRs 26, use cases 27 |
| Design / API / data model | Contract **0.7.0**, 129 operations: API-129 new; API-122, API-124, API-128, API-008 (`Me.passwordSavePending`) changed; `Problem.reasons` extended; error codes `PASSWORD_NOT_SAVED` (503), `PASSWORD_SAVE_PENDING` (409). Data: `ops.auth_challenge` save columns, job `auth.password_save_check`. **Designed, not applied.** ADR-004 amendment (CR-018) and the B3-C5 corrections |
| Security | Stronger certainty: a saved password always ends every session (the DEV-170 residual risk is removed). New: R-24 (the rules differ from ASVS 2.1.2 / 2.1.4 / 2.1.9 and NIST guidance: maximum 20, composition rules, ASCII only; patterns such as `Password1!` become likely and are caught by the leak check), R-25 (sealed copy of a new password while a save is pending, option A). SEC-032 becomes moot (closed by design). **Phase 07 review of B3b before PR #92 is merged** |
| Privacy | The new password is never stored in clear; with option A a sealed copy exists only while pending and at most 24 h (P); never logged (RULE-094 practices extended to passwords) |
| Operations / cost | No new service. The owner's current password probably does not meet the new rules (Arabic letters or a missing character type), so the first web sign-in after B3b asks for a new one |
| Code already written | PR #92 (not merged): `password-policy.ts` rewritten (RULE-097), `owner:create`, the change, reset and forced-change forms (live rules list, `confirmPassword`), `isShortPassword` → "does not meet RULE-097", `claimAndSetPassword` (retries, pending, job `auth.password_save_check`, API-129), messages in `ar` and `en`, migration columns, tests (DEV-170 test replaced). §8 |
| Owner effort | Answer §7.2; read the Arabic texts in PR #92 (B3-C3); approve the migration on staging at that moment; choose a new password at the first sign-in after B3b |
| Schedule | One slice B3b inside PR #92 plus its security review (§8). Production stays on hold |

## 5. Affected IDs

Changed: RULE-065, RULE-092, RULE-095, RULE-096, EC-120, EC-138, EC-140, FR-063, FR-115, FR-116, NFR-004, UC-001, UC-026, UC-027,
US-099, US-100, P-16, P-17, TC-343, TC-357, TC-358, API-008, API-122, API-124, API-128, ADR-004 (amendment and B3-C5 correction),
CR-017 §2 and §3.6 (B3-C5 correction). Replaced: DEV-170 (original and revised). Closed by design: SEC-032 (72 bytes moot).
New: RULE-097, RULE-098, RULE-099, EC-153..EC-169, FR-117, FR-118, NFR-026, US-101, US-102, TC-364..TC-379, API-129, P-18, R-24, R-25,
OQ-27; error codes `PASSWORD_NOT_SAVED`, `PASSWORD_SAVE_PENDING`. Linked, unchanged: RULE-066, RULE-089, RULE-090, RULE-094, EC-121,
EC-124, EC-125, EC-141, EC-142, NFR-021, NFR-025, SEC-031, SEC-035, SEC-036, DEV-160, DEV-168 (kept), DEV-169.

## 6. Out of scope

- Telling the owner how strong a compliant password is (a strength meter).
- Changing the sign-in form (it never shows the rules; old passwords still sign in until changed).
- Password expiry or password history beyond "not the current one".
- SEC-035 and SEC-036 (owner decisions pending from the B3 review; not changed here).

## 7. Owner decisions and open questions

### 7.1 Owner decisions (2026-12-16, in chat)

| # | Topic | Owner decision 2026-12-16 |
|---|---|---|
| A-1 | Length | **8 to 20 characters** |
| A-2 | Character types | **At least one English capital letter (A-Z), one English small letter (a-z), one digit (0-9) and one special character** (examples given by the owner: `@ # $ ! % & *`). Interpretation stated to the owner: special characters = the standard printable ASCII keyboard symbols (`@ # $ ! % & * ? - _ . +` and the rest of ASCII punctuation); he may narrow the list (Q-1) |
| A-3 | Allowed characters | **English letters, digits and those special characters only. No spaces, no Arabic letters** |
| A-4 | Current and confirm | **The new password must differ from the current one; new and confirm must match** |
| A-5 | Leaked-password check | **Keep the existing check (Pwned Passwords)** unless it conflicts; the analyst found no conflict (Q-3 only asks for the message text) |
| A-6 | Existing passwords | **Passwords that do not meet the new rules: forced change at the next web sign-in** (same mechanism as the CR-017 under-8 rule; Telegram and jobs keep working) |
| A-7 | 72-byte limit | **Moot** with ASCII only and at most 20 characters (SEC-032) |
| B-1 | Where validated | **Frontend and backend** |
| B-2 | On screen | **The rules under the password field; each rule's status updates live while typing; form submission blocked until all rules pass** |
| B-3 | Languages | **Arabic and English messages** |
| B-4 | Which screens | **Identical on every screen that creates, changes or resets a password** (change password, forgot/reset password, forced change) **and `owner:create` for the backend rule** |
| C-1 | Texts | **The owner's Arabic rules list and nine validation messages, used exactly** (§3.5); matching English written by the analyst |
| D-1 | Save result | **Never "unknown".** When Supabase does not answer while setting a new password (change or reset), the app checks with Supabase whether the new password is in effect |
| D-2 | Outcomes | **Saved** → "password changed", every session ends, alert sent; **not saved** → "not changed, try again", nothing else; **Supabase fully unreachable so it cannot be checked** → "we couldn't confirm yet", the app keeps checking in the background and finishes in exactly one of the two ways once Supabase answers |
| D-3 | Security | **Strongest security; the background check must not store the password in clear**; options with a recommendation (§3.6, Q-6) |
| D-4 | DEV-170 | **Replaced** by D-1..D-3 in both its original and revised forms |
| Q-1..Q-8 | Answers to §7.2 (2026-12-16, in chat) | **Q-1, Q-2, Q-4, Q-6, Q-8: approved as recommended. Q-3: keep the check, and the message must tell the user the password is weak** (text of `found_in_breach` updated in §3.5). **Q-5: keep the maximum at 20** (gap to ASVS / NIST accepted as R-24). **Q-7: approved as stated to the owner in chat:** after 24 hours without an answer the encrypted copy is deleted, the attempt is recorded as "not saved", every session of that user ends, and an e-mail asks the user to reset the password |

### 7.2 Open questions (all answered by the owner on 2026-12-16, see 7.1 row Q-1..Q-8)

| # | Question | Recommended answer |
|---|---|---|
| Q-1 | Which symbols count as "special characters"? | **All 32 printable ASCII symbols** `` ! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \ ] ^ _ ` { \| } ~ ``. Narrowing to `@ # $ ! % & *` would refuse common symbols such as `-`, `_`, `.` and `?` and make passwords harder to choose without adding safety |
| Q-2 | Message for disallowed characters, and a sixth line in the rules list | **Use the proposed text** (§3.5 `disallowed_character`) and **add line L6** to the rules list, so the "no spaces, no Arabic letters" rule is visible while typing like the other five |
| Q-3 | Message for a leaked password; keep the check | **Keep the check** (no conflict with the new rules; it catches compliant but common passwords such as `Password1!`), unreachable list still accepted with a warning (CR-017 Q-17); **use the proposed text** |
| Q-4 | Other messages not given by the owner (confirm empty, current password empty, forced-change screen, saved, not saved, could not confirm yet, still being confirmed, background "not saved" notice) | **Use the proposed Arabic and English texts** of §3.5; the owner reads them again in PR #92 (B3-C3) |
| Q-5 | The new rules differ from the security standard the project follows (ASVS level 2 / NIST prefer allowing at least 64 characters, any characters including spaces, and no required character types). Accept? | **Accept as the owner's decision** and record it (R-24): the two-step sign-in (password and code), the lockout and the leak check limit the effect. Alternative if the owner prefers the standard: keep the four character types but allow up to 64 characters |
| Q-6 | How does the background check work without keeping the password in clear? | **Option A**: when (and only when) a save is pending, keep the new password encrypted with the app's key-encryption key, retry the same Supabase update until it answers, and delete the encrypted copy at once with the result. Option B (fingerprint) is unreliable; option C adds load and races; option D cannot meet the requirement |
| Q-7 | How long may the encrypted copy be kept, and what happens if Supabase is still unreachable then? | **At most 24 hours**; then delete it, **end every session** for safety and e-mail the owner that the change could not be confirmed (try the new password first, otherwise the previous one). Alternative: keep checking without a time limit |
| Q-8 | How does the owner learn a background result of "not saved"? | **Change:** an in-app notice ("The password change you asked for was not saved …") and the Settings → Security screen; **no e-mail** (the owner said "nothing else"). **Reset:** only the reset page if it is still open (the previous password keeps working) |

**Details the analyst filled in within the decisions (P):** change them in the PR if you disagree; otherwise merging accepts them.

| Detail | Value (P) | Where |
|---|---|---|
| Spaces and trimming | Nothing is trimmed; a space anywhere (also at the start or end of a paste) is refused with the disallowed-character message | RULE-097, EC-153 |
| Letter case | Passwords are case-sensitive; a new password that differs from the current one only in letter case is accepted | RULE-097, EC-161 |
| Arabic-Indic digits | Never count as digits in a password (unlike one-time codes, EC-117); they are disallowed characters | RULE-097, EC-154 |
| Where the rules are not applied | Sign-in password and "current password" fields accept any old password (up to 256 characters) | RULE-097, EC-158 |
| Existing sessions at release | Sessions opened before B3b are not marked; they end within 12 hours (RULE-065); the next sign-in marks them | RULE-096, EC-157 |
| Request time limits | First Supabase call 8 s; up to 2 retries after 2 s and 5 s; the request answers within 30 s | RULE-099, NFR-026 |
| Background rhythm | Every 30 s for 10 minutes, then every 2 minutes, until the keep window ends | RULE-099, NFR-026 |
| Polling | The open page asks API-129 every 10 s; a `saveToken` is valid until 10 minutes after the result | API-129 |
| Pending blocks | A new change or reset completion of the same person answers `409 PASSWORD_SAVE_PENDING` while a save is pending | RULE-099, EC-167 |

## 8. Build plan (after this CR is merged)

Models and effort follow CLAUDE.md §6 (authentication: strongest model, high effort); the main session states the choice in one line.
PR #92 stays open and is updated in place (merge `main`, no rebase, no force-push). IDs go in commit messages and test names.

| Slice | Content | Model and effort | Tests |
|---|---|---|---|
| **B3b: built into PR #92** | `password-policy.ts` rewritten for RULE-097 (ASCII classes, 8..20, disallowed characters, exact same-as-current; remove `PASSWORD_MAX_BYTES` and NFC counting) and shared with the forms; `owner:create` on the same module; `isShortPassword` → "does not meet RULE-097" at sign-in (RULE-096); forms for change, forced change and reset with the live rules list (RULE-098), button blocked, `confirmPassword` sent; `ar`/`en` messages of §3.5 (as answered in §7.2); API-122/API-128 `confirmPassword` and new reasons; `claimAndSetPassword`: retries, pending state, sealed copy (option A unless the owner chooses otherwise), job `auth.password_save_check`, exactly-once finish, `409 PASSWORD_SAVE_PENDING`, `503 PASSWORD_NOT_SAVED`, API-129, `Me.passwordSavePending`, hook suppression during pending (DEV-160); migration columns (not applied; owner approves staging); replace the DEV-170 test; update `openapi.yaml` (fields required, codes in the catalogue), `api-documentation.md`, the sequence diagrams and `progress.md` §3al (DEV-170 marked replaced by CR-018) | **Strongest model, high effort** (authentication, migration) | TC-364..TC-379, TC-343, TC-357, TC-358, TC-351 (code secrecy extended to the sealed copy) |
| **B3b review** | Phase 07: update `security-review.md` §10 for B3b before PR #92 is merged: RULE-097 enforcement on every path, sealed copy (R-25), exactly-once finish, API-129 (no information leak), ASVS deviation R-24 stated, B3-C1..B3-C5 re-checked | **Strongest model, high effort** | SEC findings for B3b |

Order: B3b, then its review, then the owner merges PR #92 (B3-C1: migration on staging before the code). B4 and B5 of CR-017 are
unchanged.

## 9. Decision (owner)

Merging this CR PR approves the changes, the owner decisions of §7.1, the recommended answers of §7.2 that the owner does not change and
the (P) details. Gate file(s) `revision:` bumped: `03-analysis` 13 → **14**, `04-design` 14 → **15**.
