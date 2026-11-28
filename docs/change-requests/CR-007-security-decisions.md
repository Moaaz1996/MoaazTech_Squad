# Change Request CR-007 — Record the phase 07 security decisions

| Field | Value |
|---|---|
| Raised by | security-reviewer (phase 07, `docs/07-security/security-review.md` §6), decided by the owner; written up by solution-architect |
| Raised in phase | 07 |
| Date | 2026-11-28 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium (condition of the phase 07 verdict; the phase 08 fixes TD-057, TD-058 and TD-060 are built against these documents) |
| Status | Proposed (every change below was approved by the owner on 2026-11-28; takes effect when this PR is merged) |

> **Plain language:** in the security review you made four decisions. This change request writes them into the approved
> requirements and design, so the developer (phase 08) and the deployment (phase 09) build exactly that:
> 1. **You sign in again at least every 12 hours** (password and 6-digit code), even if you use the app all day. The 60-minute
>    idle sign-out stays. Telegram keeps working; it is not a web session.
> 2. **Before linking Telegram and before exporting all your data, the app asks for your password and code again**, as it
>    already does before "Delete everything". When a Telegram account has been linked, you get a "Telegram linked" alert in the
>    app and by e-mail, even if you turned e-mail off for system alerts.
> 3. **The sign-in cookie gets a safer name** (`__Host-msq_session`), and **an export download link works for 15 minutes**. The
>    export itself is still kept 7 days; clicking Download again gives a new link.
> 4. **The database protections added in phase 07 are documented**: the database itself refuses any access that has not passed
>    the 6-digit code, refuses new records while "Delete everything" is running, and the clean-up waits up to about 6 minutes for
>    background work that is still running.
>
> **This PR changes documents only, no code.** Points 1–3 are built later under the existing technical-debt items: TD-057
> (12 hours) and TD-058 (re-authentication and alert) and TD-060 (15-minute links) in phase 08, TD-059 (cookie name) in phase 09.
> Point 4 is already built (phase 07 PR #23).

## 1. What is wrong or missing
The phase 07 security review found three Medium/Low items that change agreed behaviour or the API contract and therefore needed
the owner (SEC-005, SEC-006, SEC-010, SEC-011), and added two database protections that the data model does not yet describe
(SEC-001, SEC-002). The owner decided D-1..D-4 on 2026-11-28 (`security-review.md` §6.1). Under gate rule 7 the approved phase 03
and phase 04 documents change only through a CR; the phase 07 branch may only add its own gate file.

| Decision | Finding | Approved phase 03/04 text before this CR |
|---|---|---|
| D-1 12-hour absolute session lifetime | SEC-005 (Medium; ASVS 3.3.2 L2) | RULE-065 / ADR-004: idle timeout 60 minutes only; a session in daily use never expires |
| D-2 re-authentication before linking Telegram and before an export; "Telegram linked" alert | SEC-006 (Medium) | ADR-004: re-auth only for delete everything, AI keys and unlinking; API-098 and API-102 need a session only |
| D-3 `__Host-msq_session` cookie; 15-minute export links | SEC-010, SEC-011 (Low; ASVS 3.4.4) | openapi.yaml `cookieAuth` name `msq_session`; API-103 links valid until the export expires (up to 7 days) |
| D-4 data-model documentation | SEC-001 (High, fixed), SEC-002 (Medium, fixed; TD-050, DEF-007) | data-model.md has no `aal2` policies, no deleting-state trigger and no deletion wait |

## 2. Why it matters (evidence)
- `docs/07-security/security-review.md` (phase 07 PR #23, squash-merged to `main`) §4 SEC-001, SEC-002, SEC-005, SEC-006, SEC-010,
  SEC-011; §6 and §6.1 (owner decisions, 2026-11-28); verdict "Ready with conditions: CR-007 documents D-1..D-4".
- `supabase/migrations/20261201000000_security_hardening.sql` and `src/modules/privacy/data-rights.ts` (`runningJobsEnd`,
  `deleteEverything`, `finishDeletion`) on `main` (from PR #23): the data-model text below was written from them.
- `docs/05-development/progress.md` TD-057..TD-060 (phase 07 branch): the code for D-1..D-3 waits for this CR.

## 3. Proposed change

### 3.1 Phase 03 (requirements)
| Document | Section | Change |
|---|---|---|
| `BRD.md` | RULE-065 | Session also ends **12 hours after sign-in**, even while in use; sign in again with password and second factor; Telegram links not affected (D-1) |
| `BRD.md` | RULE-042 | Creating a linking code requires re-authentication; after a link the owner gets a **"Telegram linked"** security alert in-app and by e-mail whatever the notification choices (D-2) |
| `BRD.md` | RULE-063 | Requesting an export requires re-authentication (D-2); the export stays available 7 days and **each download link is valid 15 minutes**, a new one can be requested while the export exists (D-3) |
| `PRD.md` | FR-043, FR-063, FR-064 | Same changes as the rules |
| `use-cases.md` | UC-001 (3b), UC-016 (steps 1, 3, E3), UC-021 (export flow) | Same changes |
| `user-stories.md` | US-001, US-041, US-055 | New scenarios: maximum session length, cookie prefix, code needs re-authentication, "Telegram linked" alert, export needs re-authentication, short-lived download links |
| `test-cases.md` | TC-130, TC-169 updated; **TC-200..TC-205** added | TC-200 12-hour expiry; TC-201 re-auth for the linking code; TC-202 "Telegram linked" alert; TC-203 re-auth for an export; TC-204 15-minute download link; TC-205 `__Host-` cookie |
| `impact-analysis.md` | R-13 mitigation | Mentions the 12-hour session and re-authentication before linking |

No rule, requirement or story is added or removed; all IDs stay stable. The "Telegram linked" alert is part of RULE-042 /
FR-043 (it is a system alert with forced e-mail, like the lockout e-mail of RULE-066), not a new notification type.

### 3.2 Phase 04 (design)
| Document | Section | Change |
|---|---|---|
| `openapi.yaml` | `info.description` | CR-007 note: these changes are planned behaviour until TD-057..TD-060 are built |
| `openapi.yaml` | `components.securitySchemes.cookieAuth` | Name `__Host-msq_session`; description: Secure, `Path=/`, no `Domain`, 12-hour maximum session → `401 UNAUTHENTICATED` (D-1, D-3) |
| `openapi.yaml` | `Session` schema | Description: the session ends 12 hours after sign-in |
| `openapi.yaml` | API-007 | Description lists API-098 and API-102 among the actions that need it |
| `openapi.yaml` | API-098, API-102 | `ReauthToken` parameter (`X-Reauth-Token`, required) and `403` codes `CSRF_CHECK_FAILED, REAUTH_REQUIRED`, exactly as API-015, API-016, API-019, API-099 and API-104 (D-2) |
| `openapi.yaml` | API-100 | A successful `/start <code>` raises one "Telegram linked" alert (D-2) |
| `openapi.yaml` | API-103 | Summary and description: each `downloadUrl` valid 15 minutes (or until `expiresAt` if sooner); `410 GONE` after the export expires, unchanged (D-3) |
| `api-documentation.md` | §1 Auth and Sensitive actions; §2 `REAUTH_REQUIRED`; API-003, API-007, API-098, API-100, API-102, API-103 | Matching text |
| `adr/ADR-004-auth.md` | New "Amendment (CR-007, 2026-11-28)"; Amended row | D-1, D-2, D-3 |
| `adr/ADR-006-file-storage.md` | New amendment; Amended row | Export links valid 15 minutes (replaces the CR-005 "until the export expires") |
| `adr/ADR-016-tenancy-ready-data-model.md` | New amendment; Amended row | RLS also requires `aal2` (restrictive policies) |
| `data-model.md` | §1 Tenancy and Schemas; ERD `user_session.created_at`; §2.5 migration `20261201000000_security_hardening.sql`; §3 new rows (MFA in the database; a job still running during the deletion) and RULE-063, RULE-065/066 rows; §5 delete everything | D-4, plus where D-1 and D-3 touch the data |
| `api-sequence-diagrams.md` | Sign-in, Telegram linking, Delete everything | 12-hour note; re-authentication and alert; job lock, `run_at`, up to ~6 minutes `deleting`, `ACCOUNT_DELETING` trigger |
| `architecture.md` | §8.1, §9 | Security notes for D-1..D-4 |

### 3.3 Records
| Document | Change |
|---|---|
| `docs/traceability-matrix.md` | FR-043, FR-063, FR-064 rows (new TCs, ADR-004, CR column); RULE-038, RULE-042, RULE-063, RULE-065 rows; ADR-004/006/016 status; new §8 CR-007 map and coverage re-check |
| `gates/03-analysis.approved` | `revision` 3 → 4 (`# CR-003, CR-005, CR-007`) |
| `gates/04-design.approved` | `revision` 4 → 5 (`# CR-004, CR-005, CR-006, CR-007`) |

### 3.4 Design choices made while writing this CR (confirmed by the owner on 2026-11-28)
The owner confirmed all three choices below on 2026-11-28.

- **Confirmed:** an expired 12-hour session is answered `401 UNAUTHENTICATED`, the code every endpoint already returns. No new error code is
  added, so the contract and the error list stay unchanged.
- **Confirmed:** the change stays in `/api/v1`. Requiring `X-Reauth-Token` on API-098 and API-102 is a contract change for those two endpoints. The only client is the app's own
  web UI, which is changed in the same phase 08 work (TD-058), so it stays in `/api/v1` and `openapi.yaml` keeps version 0.2.0.
- **Confirmed:** a refused export request (`403 REAUTH_REQUIRED`) does not count towards the 3 exports per day. API-102 states this
  in `openapi.yaml` and `api-documentation.md`; RULE-063 and FR-064 do not set the daily limit (it is an API rate limit, CR-005
  DEV-94), so they need no change for it.

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | 3 rules, 3 FRs, 3 use cases, 3 stories clarified; 6 new test cases (TC-200..TC-205), 2 updated (TC-130, TC-169). No ID added or removed except the new TCs |
| Design / API / data model | `cookieAuth` renamed; API-098 and API-102 need re-authentication; API-103 links 15 minutes; data model documents migration `20261201000000_security_hardening.sql` (already built in PR #23) |
| Code already written | **None changed in this PR.** Until the TD items below are built, the code still behaves as before: no 12-hour limit, no re-authentication for API-098/API-102, cookie `msq_session`, links valid until the export expires. The contract tests (`tests/contract/openapi.test.ts`) pass unchanged: they check paths, schemas and error codes, and `REAUTH_REQUIRED` already exists with status 403 |
| Code to write later | **TD-057** (D-1, 12-hour lifetime, phase 08); **TD-058** (D-2, re-authentication for API-098 and API-102 and the "Telegram linked" alert, phase 08); **TD-060** (D-3, 15-minute export links, phase 08); **TD-059** (D-3, `__Host-msq_session`, phase 09, before the first production sign-in). Each fix adds automated tests named after TC-200..TC-205 |
| Schedule / cost | None for this PR; the TD items were already planned for phases 08 and 09 |

## 5. Affected IDs
- Changed: RULE-042, RULE-063, RULE-065, FR-043, FR-063, FR-064, UC-001, UC-016, UC-021, US-001, US-041, US-055, TC-130, TC-169.
- New: TC-200, TC-201, TC-202, TC-203, TC-204, TC-205.
- Design: API-003, API-007, API-098, API-100, API-102, API-103 (and `cookieAuth`), ADR-004, ADR-006, ADR-016.
- Related: SEC-001, SEC-002, SEC-005, SEC-006, SEC-010, SEC-011; TD-050, TD-057, TD-058, TD-059, TD-060; DEF-007; RULE-038,
  RULE-062, RULE-066, EC-036; NFR-004.

## 6. Decision (owner)
The owner approved D-1, D-2, D-3 and D-4 on 2026-11-28 (`security-review.md` §6.1, PR #23). Merging this CR PR records them in
the approved documents. Gate files bumped: `gates/03-analysis.approved` revision 4, `gates/04-design.approved` revision 5.
The phase 07 PR #23 (the report and migration this CR refers to) is merged to `main`; this branch includes it.
