# API Documentation — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options (owner, 2026-11-21); CR-003 values included |
| 0.3 | 2026-11-27 | solution-architect | CR-005: aligned with phase 05 as built (DEV-xx in `docs/05-development/progress.md` §4) |
| 0.4 | 2026-11-28 | solution-architect | CR-007: owner's phase 07 security decisions (`__Host-msq_session`, 12-hour maximum session, re-authentication for API-098 and API-102, "Telegram linked" alert, 15-minute export links). Planned behaviour: code in phase 08 (TD-057, TD-058, TD-060) and phase 09 (TD-059) |
| 0.5 | 2026-11-28 | developer | Phase 08 fixes: the CR-007 behaviour is built (TD-057, TD-058, TD-059, TD-060), so the "planned" notes are removed; no contract change |
| 0.6 | 2026-12-03 | solution-architect | CR-008: records the 0.5 edit; reply codes `AI_RATE_LIMITED` and `AI_REQUEST_TOO_LARGE` and the out-of-credit recovery (DEV-99, DEV-100); default model of API-021 (DEV-98); relative reminder times in API-069 (DEF-024); staging base URL. Descriptions only: no path, schema, field or HTTP error code added |
| 0.7 | 2026-12-04 | solution-architect (CR-009) | Knowledge files and chat attachments: API-110, API-111 (agent access per knowledge file), API-112 (answer an in-chat knowledge question); `409 DOCUMENT_NAME_EXISTS` with Replace (API-046 `replaceDocumentId`, API-107 `replace=true`); "upload only" removed; API-038, 039, 041, 046, 049, 050, 054, 056, 057, 058, 107 updated. **To be built** after the CR is merged; contract 0.3.0, 112 operations |
| 0.8 | 2026-12-05 | solution-architect (CR-010) | CR-009 as built: API-041 knowledge card up to 5 lines (DEV-115) and checked after the reply (DEV-111, DEV-112, DEV-114); "to be built" notes removed for API-110..API-112 and `DOCUMENT_NAME_EXISTS` |
| 0.9 | 2026-12-05 | solution-architect (CR-011) | Optional settings field `uiTheme` (Light / Dark / Auto) on API-009 and API-010 (FR-100, US-063); contract 0.3.2, no new path |
| 0.10 | 2026-12-06 | solution-architect (CR-012) | Owner enhancements: **API-113** `PATCH /me` (display name), **API-114** `PUT /agents/{agentId}/colour`, **API-115** `POST /trash/restore` (restore several); optional fields `Me.displayName`, `Agent.colour`, `Thread.pinnedAt`; pinned threads first and the 10-pin limit (API-034, API-037, `PIN_LIMIT_REACHED`); usage filters `agentId`, `modelId` (API-024); activity-log filters `event`, `from`, `to`, `order` (API-105); Undo (RULE-079, ADR-021) on the existing delete and restore endpoints. **To be built** after the CR is merged; contract 0.4.0, 115 operations |
| 0.11 | 2026-12-11 | business-analyst (CR-014) | API-046: the name check runs before the identical-content reuse, so a taken name answers `409 DOCUMENT_NAME_EXISTS` also for an identical file (DEF-032); a Replace with identical content answers `200` at once, nothing uploaded or re-processed. API-107 unchanged. No schema change; contract 0.4.1 |
| 0.12 | 2026-12-11 | business-analyst (CR-015) | API-093: the web app sends `languageHint` `ar` or `en` from the dictation language choice (never `auto`); for `ar` the API adds a vocabulary hint to the speech request (RULE-083, RULE-084, DEF-036). Contract 0.4.2, descriptions only, no schema change |
| 0.13 | 2026-12-14 | business-analyst (CR-016) | **API-116** `POST /privacy/exports/{exportId}/cancel` (cancel a pending export, RULE-086); **API-117** `POST /auth/mfa/disable`, **API-118** `POST /auth/mfa/enable`, **API-119** `POST /auth/mfa/enable/confirm` (optional second factor, RULE-088); `Export.status` gains `cancelled`; `Me.secondFactorEnabled`; `SignInChallenge.signedIn`; API-002, API-007, API-008, API-102, API-103 updated; export content (RULE-087). **To be built** after CR-016 is merged; the second-factor operations only after their security review; contract 0.5.0, 119 operations |
| 0.14 | 2026-12-15 | business-analyst (CR-017; owner decisions of 2026-12-15 on §7 included) | Sign-in security: the password alone never signs in (RULE-089); app-issued e-mailed codes (RULE-090) that never appear in a response, page, log or error (RULE-094): **API-120** `POST /auth/mfa/email-code`, **API-121** `POST /auth/email-code`; with the app on the owner chooses an e-mailed or an app code; authenticator app optional and off by default (RULE-091): API-117 and API-118 a simple switch without password or code, a new QR code on every switch-on, API-119 confirms the first app code, no recovery codes, no session revocation, no alert e-mail (activity entry only), `Me.authenticatorAppEnabled`; change password in two steps, checks first and then the code: **API-122** `POST /auth/password`, **API-124** `POST /auth/password/confirm`, every session ends (RULE-092); self-service forgot password: **API-125** `POST /auth/password-reset`, **API-126** `…/verify`, **API-127** `…/app-code`, **API-128** `…/complete` (RULE-095); 8 characters mandatory and forced change (RULE-096, `Me.passwordChangeRequired`, `PASSWORD_CHANGE_REQUIRED`); **API-123** `POST /webhooks/auth-email` Supabase Send Email Hook refusing provider sign-in links and reset e-mails (C-15); "Delete everything" by category with no sign-out (RULE-093, API-104 `categories`); API-002, API-003, API-007, API-008 updated; API-004, API-005 deprecated; codes `EMAIL_CODE_NOT_SENT`, `PASSWORD_TOO_WEAK`, `PASSWORD_CHANGE_REQUIRED`. **To be built** in the rework of PR #88 and follow-up PRs, each security slice after its phase 07 review; contract 0.6.0, 128 operations |
| 0.15 | 2026-12-16 | business-analyst (CR-018) | Password rules and a certain save result (owner decisions of 2026-12-16): new passwords follow RULE-097 (8 to 20 characters, an English capital and small letter, a digit and a special character, English characters only) with the `NewPassword` schema; API-122 and API-128 gain `confirmPassword`; `PASSWORD_TOO_WEAK` reasons extended; API-124 and API-128 answer `202 PasswordSavePending` or `503 PASSWORD_NOT_SAVED` when the save cannot be confirmed at once (RULE-099, replaces DEV-170); `409 PASSWORD_SAVE_PENDING`; **API-129** `POST /auth/password/save-status`; contract 0.7.0, 129 operations |
| 0.16 | 2026-12-16 | developer (CR-017 slice B4) | API-104 as built: `categories` required, `DeletionReceipt.categories` always returned, no sign-out, refusal of writes scoped to the ticked categories (DEV-182..DEV-189); contract 0.7.1, 129 operations |
| 0.17 | 2026-12-17 | solution-architect (CR-020) | Wave C design of the CR-019 requirements (**proposed**, to be built in slices C1..C7): **API-130..API-145** sign-up with account type and region, Google and Microsoft sign-in, account menu and switch, regional hand-off, invitations, sign-in methods, delete login (global host, §3.20); **API-146..API-166** the active account, members, invitations, ownership transfer, upgrade, AI key policy, agent availability, knowledge sharing scope, delete and restore account (regional host, §3.21); **API-167..API-192** admin portal and staff pages (directory, logins, staff, audit log, Logs page, agent catalogue, platform owner knowledge access; §3.22, §3.23); **API-193..API-197** signed calls between the regions and the global plane (§3.24); hosts, `X-Account-Id`, regional and staff cookies (§1); new error codes (§2); changes to existing endpoints (§3.25). Contract 0.8.0, 197 operations |
| 0.18 | 2026-12-18 | solution-architect (CR-020 revision 3) | Owner decisions of 2026-12-18 (**proposed**): EU only and two hosts, the customer host `APP_HOST` and the admin host `ADMIN_HOST` (ADR-037, ADR-038); idle sign-out after 30 minutes for everyone (RULE-065); no Google or Microsoft sign-in (ADR-039); **deferred** API-132..API-134, API-138, API-141..API-143, API-168, API-193..API-197 (§3.24); **added** API-198..API-203 staff sign-in and staff session on the admin host, API-204..API-208 plans, trials, subscriptions and search packs (ADR-040), API-209..API-211 web search usage and modes (ADR-041), API-212, API-213 catalogue publish and reject by the platform owner; sections §3.20..§3.23 regenerated from `openapi.yaml`; new codes `SUBSCRIPTION_INACTIVE`, `WEB_SEARCH_MODE_UNSUPPORTED`, system code `PLATFORM_SEARCH_LIMIT_REACHED`. Contract 0.8.0, 200 operations |
| 0.18b | 2026-12-18 | solution-architect (CR-020 revision 3b) | Owner answers of 2026-12-18 (**proposed**): staff sign in and re-authenticate on the admin host with the password and the **authenticator app code only** (API-198..API-201 changed; API-200 now only resends the first-set-up code); staff onboarding by a one-time set-up link and mandatory app enrolment (**added** API-214..API-217), sub-admin app reset by the platform owner (**added** API-218); API-181 invites by e-mail without an existing login; API-117 refused for staff logins; API-208 generalized to add-ons (`searches` or `tasks`, size and price set by staff, expire with the plan period); new code `AUTHENTICATOR_APP_REQUIRED`. Contract 0.8.0, 205 operations |
| 0.18c | 2026-12-18 | solution-architect (CR-020 revision 3c) | Owner answer to Q-10 of 2026-12-18 22:29 UTC (**proposed**): **backup codes for every authenticator-app user** (RULE-136): shown once at API-119 and API-217 (`backupCodes`), accepted with `method: backup_code` at API-003, API-007, API-124, API-127, API-199 and API-201, deleted by API-117 and API-218; new **API-219..API-222** (count and new set on each host, §3.26); staff replace their own app with API-216 and API-217 after a fresh re-authentication; no new error code. 209 operations |
| 0.18d | 2026-12-18 | solution-architect (CR-020 revision 3d) | Owner decisions of 2026-12-18 22:44 UTC (**proposed**): staff are **separate identities** (ADR-042, RULE-137): own password, authenticator app, backup codes, lockout and sessions in the `platform` schema, never the customer login or Supabase Auth; the same e-mail may be both. New **API-223** (change the staff password), **API-224**, **API-225** (forgotten staff password: e-mailed code plus the app code or a staff backup code); `{userId}` of the staff paths becomes `{staffId}`; API-117 and API-220 no longer refuse anything for staff; API-215 never touches a customer login (no `202`); API-216 always a new secret, API-217 needs `factorId`; re-enabling the app always makes a new secret (EC-250). §3.27. No new error code |
| 0.19 | 2026-12-24 | developer (CR-023, portal part B1) | Agent catalogue, plan lists, final choice and swap as built (DEV-234 to DEV-237): API-189 and API-190 changed, API-027 and API-030 to API-033 closed for customers |

The machine-readable contract is [`openapi.yaml`](openapi.yaml) (OpenAPI 3.1, 200 operations since CR-020 revision 3 (197 in CR-020 revision 1, 129 since CR-018, 128 since CR-017, 119 since CR-016, 115 since CR-012), lints clean with Redocly).
This document explains the conventions and gives one section per endpoint for humans. Each endpoint has a stable
`API-###` ID, links to user stories (`US-###`), requirements (`FR-###`) and business rules (`RULE-###`). The
architecture is in [architecture.md](architecture.md); flows are in [api-sequence-diagrams.md](api-sequence-diagrams.md).

> **Plain language:** the web app talks to the server only through these endpoints. Telegram, the email provider and the
> built-in scheduler also call a few special endpoints (webhooks and internal endpoints), each protected by its own secret.

## 1. Conventions

| Topic | Convention |
|---|---|
| Base URL | `/api/v1` on the app's domain. Staging: `https://moaaztech-squad-staging.vercel.app/api/v1` (its own Vercel project, CR-008); production host set in phase 09 |
| Format | JSON, UTF-8, `camelCase` fields; `multipart/form-data` only for voice upload (API-093). Large files never pass through the API: the browser uploads straight to object storage with a signed URL (API-046, API-083, API-084) |
| Auth | **Cookie session** (`__Host-msq_session`, HttpOnly, Secure, SameSite=Lax, `Path=/`, no `Domain`; CR-007, renamed from `msq_session` in the phase 08 fixes, TD-059) created after password **and** TOTP (API-002 → API-003). The cookie holds an opaque random token for a server-side session (`ops.user_session`, SHA-256 hash stored); the Supabase Auth session is signed out right after sign-in (CR-005, DEV-10). Idle timeout 60 minutes (RULE-065; **30 minutes from CR-020 revision 3** for every user) → `401 SESSION_IDLE_TIMEOUT`. Maximum session length 12 hours from sign-in, whatever the activity (RULE-065, CR-007; TD-057) → `401 UNAUTHENTICATED`, then sign in again with password and TOTP. Telegram links are not sessions and are not affected. No bearer tokens are given to the browser except the read-only Realtime token (API-044). **CR-017:** the session is created only after the password **and** a code: an e-mailed code made by the app (always available) or, when the owner turned the optional authenticator app on, the app code (RULE-089..RULE-091); the password alone never creates a session or a re-authentication token. A session opened with a password shorter than 8 characters is marked "password change required" and every request except API-008, API-006, API-121 (`change_password`), API-122 and API-124 answers `403 PASSWORD_CHANGE_REQUIRED` (RULE-096) |
| CSRF | Every non-GET cookie request must send `X-Requested-With: msq` and an `Origin` equal to the app origin; otherwise `403 CSRF_CHECK_FAILED` |
| Sensitive actions | Need `X-Reauth-Token` from API-007 (valid 5 minutes), otherwise `403 REAUTH_REQUIRED`: add/remove AI keys, OpenRouter connect, unlink channels, delete everything; CR-007 (owner decision D-2, 2026-11-28) adds creating a Telegram linking code (API-098) and requesting an export (API-102) (TD-058). CR-017: API-007 always needs the password and a code (`code` required again); changing the password asks for the current password first and then a code (API-122, API-124); turning the authenticator app on or off (API-117, API-118) is a simple switch with **no** password and no code (owner decisions Q-10, Q-11 of 2026-12-15; the e-mailed code still protects every sign-in, R-22) |
| Errors | RFC 9457 `application/problem+json` with a stable `code`, optional `rule` (e.g. `RULE-009`), `requestId`, and field `errors[]` for validation. Messages are localised by `Accept-Language` (`ar`, `en`); codes never change |
| Pagination | Cursor-based: `?cursor=&limit=` (default 20, max 100); response `{ items, nextCursor }`; `nextCursor = null` on the last page. Order: newest first unless stated |
| Idempotency | `Idempotency-Key: <uuid>` **required** on POSTs that create things or start work (marked "Idempotent: Yes (`Idempotency-Key`)"). Stored 24 h with a hash of the body; replay returns the first response; different body → `409 IDEMPOTENCY_KEY_REUSED`. PUT/DELETE are naturally idempotent. Telegram updates are de-duplicated by `update_id`, jobs by `dedupe_key` |
| Dates & time zones | Timestamps are ISO-8601 with offset, stored in UTC. Schedules are stored as **local wall-clock time + IANA zone** (e.g. `21:00` + `Asia/Riyadh`) and converted per run (RULE-027). Dates shown Gregorian with Western digits (RULE-057) |
| Money & tokens | AI cost is an **estimate** in integer **USD micro-units** (`amountMicrosUsd`, 1 USD = 1,000,000) to avoid rounding errors; tokens are integers (`tokensIn`, `tokensOut`). No real payments in v1 |
| Language | `Accept-Language` selects error and notification text; agent answers follow RULE-055 regardless of header |
| Versioning | Major version in the URL (`/api/v1`). Within v1 only additive changes (new optional fields, new endpoints); clients ignore unknown fields. Breaking changes need a change request and `/api/v2` |
| Rate limits | Default **120 requests/min per session**; stricter per endpoint (see each section and `x-rate-limit`): sign-in 10/min per IP plus the RULE-066 lockout, messages 30/min, speech 20/min, link codes 5 per 10 min, exports 3/day. Exceeding → `429 RATE_LIMITED` + `Retry-After`. Implemented with a Postgres token bucket keyed by session/IP hash |
| Live updates | Supabase Realtime Broadcast, private topics: `thread:{threadId}` events `message.delta` `{messageId, agentId, text}` (batched ~150 ms), `message.completed`, `turn.status`; `notifications:{accountId}` event `notification.created`. Token from API-044 (role `msq_realtime`, read-only, no table grants, CR-005 DEV-26). The browser also polls API-040 every 5 s while subscribed, and every 0.7 s if the subscription fails (CR-005, DEV-25) |
| Webhooks in | Telegram (API-100, secret-token header), email provider (API-101, Svix signature), scheduler (API-108/109, HMAC). All verify before parsing and answer fast; work is queued; CR-017: Supabase Auth Send Email Hook (API-123, Standard Webhooks signature) |
| Hosts (CR-020) | Wave C has two hosts (`x-host` in `openapi.yaml`), both in the one EU deployment (ADR-037, ADR-038): the **customer host** `APP_HOST` (`app` in `x-host`: sign-in, sign-up, account menu, invitations and every customer endpoint of API-001..API-166, API-210, API-211) and the **admin host** `ADMIN_HOST` (`admin`: staff sign-in API-198..API-203 and the whole admin portal, including the staff pages of one account under `/staff/*`). Host names are configuration (`APP_HOST`, `ADMIN_HOST`), never hard-coded. Each host refuses the other host's paths with `404 NOT_FOUND`. There is no region choice and no internal calls between hosts; the region of an account is `eu` and never changes (RULE-102). How a second region can be added later: ADR-037 §5 |
| Account context (CR-020) | A customer request carries `__Host-msq_session` and the header `X-Account-Id` = the account the page was loaded for; the session stores the active account (`user_session.active_account_id`), so a different value → `409 ACCOUNT_SWITCHED` (EC-184); a membership that ended → `403 MEMBERSHIP_ENDED` (EC-185). The server runs every query of the request inside `withAccountContext()` as the database role `msq_app`, which Row Level Security binds to that account, so a missing filter in code cannot show another account's rows (ADR-022). Account guard: `403 ACCOUNT_READ_ONLY`, `ACCOUNT_DEACTIVATED`, `ACCOUNT_DELETING` (ADR-032) and, for writes, `403 SUBSCRIPTION_INACTIVE` when the account has no live subscription (trial or plan ended, ADR-040). **Idle sign-out after 30 minutes** without activity for every user (RULE-065, CR-020 revision 3); background polling does not count as activity and the page warns 2 minutes before |
| Platform staff (CR-020) | Staff sign in on the admin host only (API-198, API-199: password and then the **authenticator app code only**; revision 3b, owner decision D-R2: no e-mailed code for staff sign-in or re-authentication). A new staff member is invited by a one-time set-up link (API-181 → API-214, API-215: new password, an e-mailed code that confirms the first set-up only) and must enrol the app (API-216, API-217) before any admin action; until then every other admin endpoint answers `403 AUTHENTICATOR_APP_REQUIRED`. A sub-admin's lost app is reset by the platform owner (API-218). **Revision 3d (ADR-042, RULE-137):** a staff login is a **separate identity** (own password, app, backup codes, lockout counter and sessions in the `platform` schema), never the customer login of the same e-mail; staff change and reset their own password on the admin host (API-223..API-225, §3.27). The staff session cookie is `__Host-msq_staff` (HttpOnly, Secure, SameSite=Strict, `Path=/`, no `Domain`), separate from the customer session even for the same e-mail; idle 30 minutes, at most **2 hours**, then password and code again (D-W1). `platform.staff` is re-read on every call and the permission is checked from a closed list (ADR-027); a change to the staff row ends that person's staff sessions. Staff pages of one account read only the `staff_view` views as the database role `msq_staff` (metadata and counts). Every staff view of one account and every staff change is written to the append-only staff audit log in the same transaction; when it cannot be written the call fails (`503`). Powerful actions (API-174, API-181, API-182, API-212) need a fresh staff re-authentication (API-201, 5 minutes). Customer knowledge, private and shared, can be opened only by the platform owner with a reason, under a 15-minute grant bound to the staff session (ADR-028, RULE-130); never chats or files of chats. Same-site requests from the customer host are refused: API calls need `Sec-Fetch-Site: same-origin` (when sent) and non-GET calls also `Origin` = the admin origin; page navigations are allowed from anywhere and no GET changes state; the admin host reads only `__Host-` cookies (ADR-038 §5, SEC-081) |
| Content safety | Request/response bodies are never logged. Keys are write-only (`apiKey` is never returned; only `keyLast4`) |

## 2. Error codes

Stable HTTP error codes (problem+json `code`), mapped to business rules:

| HTTP | code | Meaning | Rule |
|---|---|---|---|
| 400 | `VALIDATION_FAILED` | Request does not match the schema (field errors in `errors[]`) | — |
| 401 | `UNAUTHENTICATED` | No valid session. CR-020: also a staff session past its 2-hour maximum (admin host, D-W1), and a staff or customer cookie sent to the wrong host | RULE-065, RULE-105 |
| 401 | `SESSION_IDLE_TIMEOUT` | Session ended after 60 minutes without activity (30 minutes from CR-020 revision 3, also for staff sessions on the admin host) | RULE-065 |
| 401 | `INVALID_CREDENTIALS` | Email or password wrong (same message for both) | RULE-066 |
| 401 | `MFA_CODE_INVALID` | Second-factor code wrong or expired | RULE-065 |
| 401 | `WEBHOOK_SIGNATURE_INVALID` | Telegram secret token, Svix signature or internal HMAC invalid | RULE-042 |
| 403 | `FORBIDDEN` | Action not allowed for this role (v2 roles) | — |
| 403 | `REAUTH_REQUIRED` | Fresh re-authentication (API-007) needed | RULE-062, RULE-042, RULE-063 (CR-007) |
| 403 | `CSRF_CHECK_FAILED` | Missing `X-Requested-With` header or foreign `Origin` | — |
| 404 | `NOT_FOUND` | Resource missing or not in the caller's account | — |
| 409 | `CONFLICT` | State does not allow this action (e.g. upload already completed) | — |
| 409 | `PRICE_MISSING` | The plan has no price for this period (CR-027, EC-316) | RULE-159 |
| 409 | `PRICE_CHANGED` | The plan costs something else than what was shown; the answer has the new price as `price` (CR-027, EC-318) | RULE-160 |
| 409 | `IDEMPOTENCY_KEY_REUSED` | Same `Idempotency-Key` used with a different request body | — |
| 409 | `CONFIRMATION_REQUIRED` | More than 4 agents or @team: confirm first (`confirmToken`) | RULE-003 |
| 409 | `TURN_NOT_RUNNING` | Nothing to stop | RULE-004 |
| 409 | `AGENT_NAME_TAKEN` | Name or alias already used by another agent | RULE-006, RULE-067 |
| 409 | `KB_DUPLICATE_OR_CONFLICT` | Possible duplicate or conflict: choose keep both / replace / discard | RULE-020 |
| 409 | `PROPOSAL_ALREADY_DECIDED` | Another decision was recorded first | RULE-025 |
| 409 | `DOCUMENT_NAME_EXISTS` | A live knowledge file already has this name (NFC, trimmed, case-insensitive); `existingDocument` names it; ask Replace or Cancel (CR-009, built in PR #41; in the error catalogue `src/lib/error-codes.ts`) | RULE-077 |
| 409 | `EXPORT_IN_PROGRESS` | An export is already being built | RULE-063 |
| 409 | `NO_AI_CONNECTION` | No active chat connection; connect AI first | RULE-049 |
| 409 | `NO_SPEECH_CONNECTION` | No usable speech connection: none configured, key rejected, out of credit, or a provider without speech-to-text; `detail` says what to fix (DEV-57) | RULE-049 |
| 410 | `GONE` | Item permanently deleted (Trash period over) | RULE-008, RULE-064 |
| 410 | `PROPOSAL_EXPIRED` | Proposal expired after 7 days | RULE-024 |
| 413 | `PAYLOAD_TOO_LARGE` | Request body too large | — |
| 422 | `MESSAGE_EMPTY` | Message has no text besides mentions | RULE-009 |
| 422 | `MESSAGE_TOO_LONG` | Message over 20,000 characters | RULE-009 |
| 422 | `ROUTING_PICKER_REQUIRED` | New thread, no mention: choose agents (no AI call made) | RULE-002 |
| 422 | `NO_VALID_ADDRESSEE` | All mentions unknown or disabled (notices contain suggestions) | RULE-005 |
| 422 | `AGENT_LIMIT_REACHED` | More than 20 enabled agents (CR-023: all places of the plan are taken by chosen agents, without the Coordinator) | RULE-067, RULE-146 |
| 422 | `KNOWLEDGE_LIMIT_REACHED` | CR-023: more than 100 training items or 200 MB in a version of an agent | RULE-147 |
| 409 | `KNOWLEDGE_NOT_READY` | CR-023: a training file of the draft is not read yet; wait for it or remove it, then publish or send | RULE-147, EC-281 |
| 429 | `TEST_LIMIT_REACHED` | CR-022: the test messages of the day for the whole platform are used | RULE-143, EC-269 |
| 422 | `PASSWORD_TOO_WEAK` | New password refused: under 8 or over 64 characters, same as the current one, or found in a known breach list; `reasons[]` lists every reason (CR-017, built in slice B3; a length outside 8..64 answers this code, not `400`, DEV-168) | RULE-092 |
| 403 | `PASSWORD_CHANGE_REQUIRED` | This session was opened with a password shorter than 8 characters; change the password first (only API-008, API-006, API-121 `change_password`, API-122 and API-124 are allowed) (CR-017, built in slice B3) | RULE-096 |
| 422 | `PASSWORD_TOO_WEAK` (CR-018 reasons) | CR-018 (built in B3b): the policy is RULE-097 and `reasons[]` also holds `required`, `no_uppercase`, `no_lowercase`, `no_digit`, `no_special`, `disallowed_character` and `confirm_mismatch` (order: required, too_short, too_long, no_uppercase, no_lowercase, no_digit, no_special, disallowed_character, confirm_mismatch, same_as_current, found_in_breach); `too_long` means more than 20 characters; the 72-byte note is moot | RULE-097, RULE-098 |
| 503 | `PASSWORD_NOT_SAVED` | The new password was not saved: the identity provider refused it, also after a call without an answer ("Your password was not changed. Try again."); no session ends, no alert (CR-018, built in B3b; replaces the DEV-170 `SERVICE_UNAVAILABLE`) | RULE-099 |
| 409 | `PASSWORD_SAVE_PENDING` | An earlier password save of this person is still being checked in the background; try again in a few minutes (CR-018, built in B3b) | RULE-099 |
| 422 | `PIN_LIMIT_REACHED` | More than 10 pinned conversations (CR-012, to be built: added to the error catalogue `src/lib/error-codes.ts` in the build) | RULE-080 |
| 422 | `AGENT_DISABLED` | Agent is disabled | RULE-068 |
| 422 | `BUILTIN_AGENT_NOT_DELETABLE` | Built-in agents can only be disabled | RULE-067 |
| 422 | `COORDINATOR_CANNOT_BE_DISABLED` | The Coordinator is always enabled | RULE-067 |
| 403 | `COORDINATOR_NOT_AVAILABLE` | CR-024: the account has no Coordinator; agenda, notes, tasks and reminders are refused | RULE-148 |
| 422 | `INSTRUCTIONS_TOO_LONG` | Instructions over 8,000 characters (code points), also when an accepted instruction correction would make them longer (DEV-22, DEV-40) | RULE-047 |
| 422 | `KB_TRANSFER_TARGET_INVALID` | Agent delete: the agent chosen to receive its private KB items is the agent itself, does not exist or belongs to another account (CR-005, DEV-23) | RULE-017 |
| 422 | `FILE_TOO_LARGE` | File over 25 MB (documents) or 300 MB (meeting audio) | RULE-011, RULE-071 |
| 422 | `STORAGE_FULL` | The video of a recording does not fit into the storage of the plan (CR-037); the sound goes on | RULE-176 |
| 422 | `TOO_MANY_FILES` | More than 10 files on one message | RULE-011 |
| 422 | `FILE_TYPE_NOT_ALLOWED` | File type not on the allowed list | RULE-011 |
| 422 | `TASK_LIMIT_REACHED` | More than 20 active scheduled tasks | RULE-026 |
| 422 | `SCHEDULE_INVALID` | Schedule fields inconsistent (e.g. weekly without weekdays, day 29–31; DEV-72) | RULE-026 |
| 422 | `REMINDER_IN_PAST` | Reminder time is in the past | RULE-030 |
| 422 | `CONSENT_REQUIRED` | Participant consent not confirmed | RULE-033 |
| 422 | `MEETING_LIMIT_REACHED` | 3-hour limit reached (recording) or uploaded audio longer than 3 hours | RULE-034, RULE-071 |
| 422 | `VOICE_TOO_LONG` | Voice message over 5 minutes | RULE-010 |
| 422 | `SPEECH_NOT_RECOGNISED` | No speech recognised; nothing sent | RULE-010 |
| 422 | `AI_KEY_REJECTED` | Provider rejected the key during the test (API-015/017) or the model list (API-021, connection marked invalid); nothing saved | RULE-051 |
| 422 | `AI_OUT_OF_CREDIT` | Provider reports no credit (key test or model list, DEV-11, DEV-16) | RULE-051, RULE-052 |
| 422 | `CHANNEL_NOT_LINKED` | Telegram chosen but not linked | RULE-038 |
| 422 | `DELETE_CONFIRMATION_MISMATCH` | Typed confirmation phrase is not exactly one of the two phrases after trimming spaces (DEV-89) | RULE-062 |
| 423 | `AUTH_LOCKED` | Sign-in locked for 15 minutes after 5 failures | RULE-066 |
| 428 | `TRANSFER_NOTICE_REQUIRED` | Data-transfer notice for this provider not yet acknowledged | RULE-012 |
| 429 | `RATE_LIMITED` | Too many requests (`Retry-After` header) | — |
| 429 | `AI_RATE_LIMITED` | Provider busy or rate-limited: after retries (speech endpoint, with `retryAfterSeconds`), or during the key test / model list (DEV-11, DEV-16). CR-008: a rate limit is classified by the shared provider classifier, so a rate-limit message that links the provider's billing page is never `AI_OUT_OF_CREDIT` | RULE-051, RULE-052 |
| 500 | `INTERNAL_ERROR` | Unexpected error (reference `requestId`) | — |
| 503 | `SERVICE_UNAVAILABLE` | Database or dependency unavailable; also an AI provider that did not answer the key test or model list (DEV-11, DEV-16) | — |
| 503 | `EMAIL_CODE_NOT_SENT` | The e-mailed code could not be sent (mail service refused, timed out after 10 s or is down); no code is usable and the password alone never signs in (CR-017, to be built: added to the error catalogue in slice B1; until then `SERVICE_UNAVAILABLE`) | RULE-090, RULE-089 |
| 403 | `MEMBERSHIP_ENDED` | CR-020: the session's account is no longer one the user belongs to (removed or left) | RULE-109, EC-185 |
| 403 | `ACCOUNT_READ_ONLY` | CR-020: the account is not active yet; reading, export, profile, security and leaving still work | RULE-119, RULE-120 |
| 403 | `ACCOUNT_DEACTIVATED` | CR-020: platform staff deactivated the account | RULE-123, EC-210 |
| 403 | `ACCOUNT_DELETING` | CR-020: the account is in its 30-day deletion window; only the owner can restore it | RULE-121 |
| 403 | `SUBSCRIPTION_INACTIVE` | CR-020 revision 3: the account has no live subscription (trial or plan ended, or not activated yet): the write is refused, reading, export, profile, security and leaving still work; an invitation is refused too (SEC-074) | RULE-132, EC-232 |
| 403 | `AUTHENTICATOR_APP_REQUIRED` | CR-020 revision 3b: the staff login has no enrolled authenticator app (API-198: "ask the platform owner for a new set-up link"), or the staff session is enrolment-only and the app must be set up first (every admin endpoint except API-202, API-203, API-216, API-217), ~~or a staff login tries to switch the app off on the customer host (API-117)~~; revision 3c: ~~a staff login asks for a new backup-code set on the customer host (API-220)~~, or an enrolment-only session calls API-221, API-222 or (revision 3d) API-223. Revision 3d (ADR-042): the customer host never answers this code (staff are separate identities) | RULE-134, RULE-136, EC-241 |
| 403 | `LOGIN_DEACTIVATED` | CR-020: platform staff deactivated this login; sign-in and every session refused | RULE-123, EC-211 |
| 403 | `INVITATION_EMAIL_MISMATCH` | CR-020: the signed-in e-mail is not the invited address (only the masked address is shown) | RULE-108, EC-188 |
| 409 | `ACCOUNT_SWITCHED` | CR-020: `X-Account-Id` differs from the session's active account: "You switched account in another tab. Reload the page." | RULE-105, EC-184 |
| 409 | `INDIVIDUAL_ACCOUNT_EXISTS` | CR-020: the login already has an individual account | RULE-100, EC-171 |
| 409 | `REGION_NOT_AVAILABLE` | CR-020: **deferred** (revision 3): no region choice in Wave C (EU only, ADR-037); kept for a later region | RULE-102 |
| 409 | `ALREADY_MEMBER` | CR-020: the invited person is already a member | RULE-108 |
| 409 | `INVITATION_PENDING` | CR-020: an open invitation exists for that e-mail; use resend | RULE-108, EC-186 |
| 409 | `OWNER_PROTECTED` | CR-020: the owner cannot be demoted or removed | RULE-110, EC-192 |
| 409 | `OWNER_MUST_TRANSFER` | CR-020: the owner must transfer ownership or delete the organization before leaving | RULE-110, EC-193 |
| 409 | `TRANSFER_PENDING` | CR-020: an ownership offer is already open | RULE-110 |
| 409 | `OWNS_ORGANIZATION` | CR-020: a login that owns an organization (also one in `deleting`) cannot be deleted | RULE-122, EC-214 |
| 409 | `LAST_SIGN_IN_METHOD` | CR-020: **deferred** (revision 3): only e-mail and password exist in Wave C (ADR-039) | RULE-103 |
| 409 | `PLATFORM_OWNER_PROTECTED` | CR-020: the platform owner's staff row or login cannot be changed, removed or deactivated | RULE-115, EC-206 |
| 410 | `INVITATION_INVALID` | CR-020: expired, cancelled, superseded or used invitation, or the account is deactivated or deleting | RULE-108, EC-187, EC-191 |
| 422 | `SEAT_LIMIT_REACHED` | CR-020: members plus open invitations reached the seat limit | RULE-124, EC-189 |
| 422 | `STORAGE_QUOTA_REACHED` | CR-020: the account storage limit is reached; nothing is deleted, new uploads are refused | RULE-124, EC-217 |
| 422 | `REASON_REQUIRED` | CR-020: a staff action or knowledge access without a reason (1..500 characters after trimming) | RULE-117, RULE-130, EC-229 |
| 422 | `WEB_SEARCH_MODE_UNSUPPORTED` | CR-020 revision 3: `provider` search was chosen for an agent whose AI provider or model has no built-in web search (API-211) | RULE-131 |
| 422 | `BOT_CHECK_FAILED` | CR-020: the sign-up bot check failed (Turnstile, P) | RULE-101 |
| 429 | `INVITATION_LIMIT_REACHED` | CR-020: the plan's invitations per organization per day are used (trial 5, at most 50; ADR-040) | RULE-108, RULE-132, EC-190 |
| 403 | `TOKEN_LIMIT_REACHED` | CR-021: the monthly AI token limit of the plan, or of the member's place, is used; only this person is stopped | RULE-139, EC-259 |
| 409 | `TEAM_ALREADY_OWNED` | CR-021: this person already owns a team; one team per person | RULE-138, EC-256, EC-263 |
| 429 | `TEST_LIMIT_REACHED` | CR-022 (when built): the platform's agent tests of today are used up | RULE-143, EC-269 |
| 422 | `KNOWLEDGE_LIMIT_REACHED` | CR-023 (when built): the draft has 100 training items or 200 MB | RULE-147 |
| 500 | `TENANT_CONTEXT_MISSING` | CR-020: a tenant query ran outside `withAccountContext()`; nothing was read (a bug guard, ADR-022) | NFR-032 |

Codes delivered inside system messages, notifications or the notification centre (not HTTP errors):

| code | Meaning | Rule / EC |
|---|---|---|
| `PLATFORM_SEARCH_LIMIT_REACHED` | CR-020 revision 3: the account used its platform web searches for the month (plan limit plus search add-ons): the agent still answers without web search and the reply shows "This account has used its web searches for this month. The answer was written without a web search. An admin can add a search pack." (ADR-041) | RULE-131, EC-234 |
| `ACCOUNT_NOT_ACTIVE` | CR-020: an agent (web or Telegram) was asked to work in a read-only, deactivated or deleting account, or one with no live subscription (ADR-040): it answers with the read-only text in the user's language, no AI call (reply `systemCode`) | RULE-119, RULE-123 |
| `NO_AI_CONNECTION` (audience) | CR-020: in an organization the text names who can fix it (the member's own key, or "ask your admin"); see ADR-031 | RULE-113 |
| `AI_KEY_INVALID` | Key invalid or revoked: calls to that connection stop; owner alerted; backup used if configured | RULE-052, EC-014 |
| `AI_OUT_OF_CREDIT` | Provider credit used up (explicit billing error only, CR-008): owner alerted once; no retry; backup used if configured. The connection is skipped while another can answer; when none can it gets one attempt and a success sets it back to active (DEV-99) | RULE-052, EC-015 |
| `AI_RATE_LIMITED` | CR-008 (DEV-100): provider rate limit (requests or tokens per minute or day) still hit after retries inside 60 s that respect the provider's wait: "rate limited, try again in a minute" (or later when a daily limit is used up). Connection status unchanged, no alert. Reply `systemCode`, meeting `failureCode`, tracking-run `errorCode` | RULE-052, EC-016 |
| `AI_REQUEST_TOO_LARGE` | CR-008 (DEV-100): the request is larger than the provider allows (per request, per minute or the model's context): not resent unchanged; backup connection tried; "request too large" with a link to AI settings | RULE-052, EC-064 |
| `AI_BUSY` | Time-out, overload or server error after 3 retries within 60 s, or another refusal: 'agent is busy' (CR-008: rate limits now use `AI_RATE_LIMITED`) | RULE-052 |
| `AI_REPLY_INCOMPLETE` | Reply stopped part-way: partial text kept, marked incomplete, retry offered (API-043) | RULE-052, EC-017 |
| `NO_AI_CONNECTION` | No usable chat connection when the reply runs (reply `systemCode`, tracking run `errorCode`) | RULE-049 |
| `AGENT_NOT_FOUND / AGENT_DISABLED` | Routing notices with up to 3 suggestions | RULE-005, EC-002, EC-003 |
| `WEB_LOOKUP_FAILED` | Lookup failed/timed out/found nothing: agent says so, no uncited facts | RULE-014, RULE-015, EC-018 |
| `KB_ITEM_STALE` | Answer used a KB item past 'valid until' | RULE-019, EC-033 |
| `SCHEDULED_RUN_FAILED` | All retries of a scheduled run failed: owner alerted with reason | RULE-028, EC-047 |
| `DELIVERY_FAILED` | Channel delivery failed after retries; fell back to in-app + email | RULE-044, EC-013 |
| `EMAIL_BOUNCED` | Notification email bounced | RULE-046, EC-055 |
| `BUDGET_80` | 80 % of monthly AI budget reached | RULE-054 |
| `BUDGET_100` | 100 % reached; with hard stop, scheduled AI work paused (reminders continue) | RULE-054, EC-049 |
| `TELEGRAM_EXPERTS_OFF` | Expert mention on Telegram while expert access is off: redirect to web | RULE-043, EC-054 |
| `LINK_CODE_INVALID` | Telegram link code expired or already used | RULE-042, EC-057 |
| `PURGE_NOTICE` | Threads will be purged in 7 days (retention) | RULE-018 |
| `IMAGE_TEXT_NOT_EXTRACTED` | Image stored but no text extracted because the connected model cannot read images (stored as `Document.noTextReason = MODEL_CANNOT_READ_IMAGES`; a scan without text is `SCANNED_UNREADABLE`) | RULE-073, EC-062 |
| `EMAIL_NOT_VERIFIED` | Delivery `lastErrorCode`: the owner's e-mail address is not verified, so no e-mail was sent (CR-005, DEV-49) | RULE-046 |
| `CHANNEL_NOT_LINKED` | Delivery `lastErrorCode`: the channel has no adapter or no active link (CR-005, DEV-49) | RULE-038, RULE-044 |
| `WEB_UNAVAILABLE`, `WEB_NOT_CONFIGURED` | Tracking run `errorCode`: web search failed, or no search key is configured (CR-005, DEV-74) | RULE-028 |
| `WEB_SEARCH_OFF` | Tracking run `errorCode` (skipped): the web search of the agent is off (DEV-260) | RULE-131 |
| `MISSED`, `TASK_PAUSED`, `AGENT_DISABLED`, `BUDGET_HARD_STOP` | Tracking run `errorCode` for a `skipped` run: more than 24 h late (no catch-up), task paused, agent disabled, budget hard stop (CR-005, DEV-74) | RULE-026, RULE-054, RULE-068 |

Meeting failures are stored in `meeting.failure_code` and returned as `Meeting.failureCode` (null unless `status` is `failed`; CR-005, DEV-58; returned since phase 06 per CR-005 §6.1 point 2: `FILE_TOO_LARGE`, `MEETING_LIMIT_REACHED`, `FILE_UNREADABLE`, `SPEECH_NOT_RECOGNISED`, or the AI problem code that stopped the summary) and the owner gets an in-app alert naming the cause: the 3-hour or 300 MB limit, a file that cannot be read, no speech found (`SPEECH_NOT_RECOGNISED`) or a summary that could not be written. Meeting alerts are in-app only.

## 3. Endpoints

One section per endpoint, grouped by area. Full schemas are in `openapi.yaml`.

### 3.1 Health

#### API-001 — Liveness and database check (used by the uptime monitor) — `GET /health`

| Field | Value |
|---|---|
| Stories | US-031 |
| Requirements | FR-031 |
| Rules | — |
| Auth | None (public) |
| Idempotent | Yes (safe read) |
| Rate limit | 60/min per IP |

**Request:** No body.  
**Validation & business rules:** Touches the database with a trivial query, which also keeps the free Supabase project active (ADR-013). Returns no data.  
**Responses:** `200` Service and database are up; `503` Database unavailable or paused. **Errors:** `503 SERVICE_UNAVAILABLE`.  
**Side effects:** None.  


### 3.2 Sign-in, second factor, sessions (US-001)

#### API-002 — Start sign-in with email and password (first factor) — `POST /auth/sign-in`

| Field | Value |
|---|---|
| Stories | US-001 |
| Requirements | FR-063, FR-067 |
| Rules | RULE-065, RULE-066, ~~RULE-088~~ RULE-089, RULE-090, RULE-091, RULE-094, RULE-096 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP + RULE-066 lockout |

**Request:** JSON `SignInRequest`: `email`*, `password`* (`*` = required).  
**Validation & business rules:** No session is created at this step. Failed attempts are counted per account in a 15-minute window; the 5th failure locks sign-in for 15 minutes and emails the owner (RULE-066). The error for unknown email and wrong password is identical.  
**CR-016 (RULE-088, proposed):** the server reads the owner's second-factor setting (`app_user.second_factor_enabled`, never sent by the browser). **On** (default): unchanged, `signedIn: false` with a `challengeToken`. **Off:** after a correct password the session is created at once and the response has `signedIn: true`, the session cookie is set and no `challengeToken`; the sign-in is logged with method `password`. Lockout (RULE-066) applies to both.  
**CR-017 (RULE-089..RULE-091; supersedes the CR-016 paragraph above, which was never built):** a correct password never creates a session; the response is always a `SignInChallenge`. Authenticator app **off** (default): the server makes a 6-digit code, stores only its keyed hash (`ops.auth_email_code`, purpose `sign_in`) and sends it at once through the mail adapter (10 s timeout, no automatic retry); `emailCodeSent: true`, `methods: [email]`, `emailHint` (masked address), `codeExpiresAt` (10 min), `resendAvailableAt` (60 s). If sending fails: `emailCodeSent: false` and the browser offers "Send a new code" (API-120); the password alone still does nothing. App **on**: no e-mail yet, `methods: [totp, email]`; the screen asks the owner to choose explicitly: "E-mail me a code" (API-120) or "Use my app" (API-003 with `method: totp`). The code is never part of any response, page or log (RULE-094). A correct password shorter than 8 characters still opens the challenge, marked "password change required": the server counts the characters of the typed password in memory and keeps only a yes/no flag on the challenge (RULE-096). The challenge stays open 10 minutes after the last code and at most 30 minutes after the password. Before answering, an app factor found at the identity provider while the setting is off is removed and alerted (EC-118).  
**Responses:** `200` Password accepted; a code is always required (CR-017; the CR-016 `signedIn: true` case is withdrawn). **Errors:** `400 VALIDATION_FAILED`, `401 INVALID_CREDENTIALS`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`.  
**Side effects:** Writes `login_attempt`; on lockout writes `activity_log` (`lockout`) and enqueues an `email.lockout` job (e-mail and in-app alert). CR-017: writes `auth_challenge` and, with the app off, one `auth_email_code` row and one e-mail.  
**Sequence diagram:** [api-sequence-diagrams.md#sign-in](api-sequence-diagrams.md#sign-in) (updated by build slice B1)

#### API-003 — Complete sign-in with the e-mailed code or the authenticator app code (CR-017; was "TOTP code or recovery code") — `POST /auth/mfa/verify`

| Field | Value |
|---|---|
| Stories | US-001, US-098 |
| Requirements | FR-063, FR-067, FR-114 |
| Rules | RULE-065, RULE-066, RULE-089, RULE-090, RULE-091 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP |

**Request:** JSON `MfaVerifyRequest`: `challengeToken`*, `code`* (`*` = required).  
**Validation & business rules:** The challenge token is valid 5 minutes. Wrong codes count towards the RULE-066 lockout. Sets HttpOnly, Secure, SameSite=Lax cookies.  
**CR-017:** optional `method` (`email` or `totp`; required when the app is on, because the owner chose). `email`: the code must match the newest unused, unexpired `sign_in` code of this challenge (constant-time hash comparison); 5 wrong entries end the code; each wrong entry counts towards RULE-066. `totp`: accepted only while the authenticator app is on (verified at the identity provider). Recovery codes are no longer accepted once the rework ships. The challenge is open 10 minutes after the last code, at most 30 minutes after the password. The used code is marked used in the same transaction that creates the session. A challenge marked "password change required" gives a session with the same mark (RULE-096).  
**Responses:** `200` Signed in; session cookies set. **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`.  
**Side effects:** Creates `user_session` (idle timeout 30 min from Wave C, CR-020 rev 3, was 60 min; ends at the latest 12 hours after sign-in, CR-007); writes `activity_log` (`sign_in`; CR-017: with the method used, `email` or `totp`).
**Sequence diagram:** [api-sequence-diagrams.md#sign-in](api-sequence-diagrams.md#sign-in)

#### API-004 — Start TOTP enrolment (first sign-in only) — `POST /auth/mfa/enroll`

> **Deprecated by CR-017 (RULE-091):** the first sign-in uses the e-mailed code and no authenticator set-up is forced; the app is added later in Settings (API-118). The route is removed by build slice B2.

| Field | Value |
|---|---|
| Stories | US-001 |
| Requirements | FR-063 |
| Rules | RULE-065 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 5/min per IP |

**Request:** JSON `MfaEnrollRequest`: `challengeToken`* (`*` = required).  
**Validation & business rules:** Allowed only with a valid sign-in challenge token whose account has no verified factor yet (`CONFLICT` otherwise).  
**Responses:** `200` TOTP secret to scan. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `409 CONFLICT`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#sign-in](api-sequence-diagrams.md#sign-in)

#### API-005 — Confirm TOTP enrolment and receive recovery codes — `POST /auth/mfa/enroll/confirm`

> **Deprecated by CR-017 (RULE-091):** no enrolment during sign-in and no recovery codes. The route is removed by build slice B2.

| Field | Value |
|---|---|
| Stories | US-001 |
| Requirements | FR-063, FR-067 |
| Rules | RULE-065 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 5/min per IP |

**Request:** JSON `MfaEnrollConfirmRequest`: `challengeToken`*, `factorId`*, `code`* (`*` = required).  
**Validation & business rules:** Recovery codes (10) are shown once and stored hashed.  
**Responses:** `200` Factor verified; session started. **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`.  
**Side effects:** Writes `activity_log` (`mfa_enrolled`).  
**Sequence diagram:** [api-sequence-diagrams.md#sign-in](api-sequence-diagrams.md#sign-in)

#### API-117 — Turn the authenticator app off with the switch (CR-016, reworked by CR-017) — `POST /auth/mfa/disable`

| Field | Value |
|---|---|
| Stories | US-096 |
| Requirements | FR-112 |
| Rules | RULE-091, RULE-094 (~~RULE-088~~) |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5/min per session |

> The CR-016 text (recovery codes deleted, other sessions revoked, `second_factor_enabled`) and the first CR-017 draft (password, code and warning) are superseded by the owner decisions of 2026-12-15 (Q-11, Q-12) and were never built.

**Request:** No body. A simple switch: **no warning, no password, no code** (owner decision Q-11).  
**Validation & business rules:** Allowed only while the app is on (`409 CONFLICT` otherwise, e.g. the switch was used in another tab, EC-144). **Every** TOTP factor of the user is removed at the identity provider with the admin key (`DELETE /admin/users/{id}/factors/{factorId}`), then `app_user.totp_enabled = false`; open sign-in challenges that offered the app are closed. **No alert e-mail, no in-app alert and no session is signed out** (Q-12): the e-mailed code still protects every sign-in. Security consequence (R-22): someone using an open session can switch the app off without a code, but still cannot sign in anywhere without an e-mailed code. Identity provider unreachable → `503 SERVICE_UNAVAILABLE`, nothing changes.  
**Responses:** `200` `AuthenticatorState` (`{authenticatorAppEnabled: false}`). **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
~~**CR-020 revision 3b (RULE-134, EC-242):** for a login with an active `platform.staff` row the switch is refused with `403 AUTHENTICATOR_APP_REQUIRED`.~~ **CR-020 revision 3d (ADR-042, RULE-137, EC-242 changed):** removed; staff are separate identities, so this switch acts only on the customer login. Switching off deletes the factor and (revision 3c) the backup codes, so switching on again (API-118) always shows a **new** secret and the old authenticator entry is refused (EC-250).\
**Side effects:** `activity_log` (`mfa_disabled`, added to the event list by the build) only. **Needs the phase 07 re-review of PR #88 before merge** (CR-017 §8, B1/B2 review).  

#### API-118 — Start turning the authenticator app on with the switch - new QR code (CR-016, reworked by CR-017) — `POST /auth/mfa/enable`

| Field | Value |
|---|---|
| Stories | US-096 |
| Requirements | FR-112 |
| Rules | RULE-091, RULE-094 (~~RULE-088~~) |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** No body. A simple switch: **no password and no code** (owner decision Q-10).  
**Validation & business rules:** Allowed only while the app is off (`409 CONFLICT` otherwise). **Every off → on makes a new factor and a new QR code**: any earlier factor of the user (verified, unverified or unknown) is removed first with the admin key (SEC-020 fix kept). Supabase enrols a factor only for a user session and the app keeps none after sign-in, so the server mints a short provider session (`POST /admin/generate_link`, type `magiclink`: it sends no e-mail and does not call the hook; its hashed token is exchanged server-side and never returned), enrols the new TOTP factor with it and keeps it encrypted on the short-lived challenge (`auth_challenge.purpose = authenticator_on`, 10 minutes, bound to this session) for API-119 (ADR-004 amendment CR-017 §5). Returns the QR data and a `challengeToken`. Nothing changes for the owner until API-119 accepts the first app code; until then the app stays off (EC-106). Starting again replaces the unconfirmed factor.  
**Responses:** `200` `MfaEnableStart` (`challengeToken`, `factorId`, `otpauthUri`; shown once, never logged). **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** Writes a challenge row (minutes long); removes earlier factors at the identity provider. **Not verified:** that the hashed-token exchange behaves the same on the hosted plan with the Send Email Hook set (checked in B2 and the phase 07 re-review).  

#### API-119 — Confirm the scan with the first app code; the app is on (CR-016, reworked by CR-017) — `POST /auth/mfa/enable/confirm`

| Field | Value |
|---|---|
| Stories | US-096 |
| Requirements | FR-112 |
| Rules | RULE-091, RULE-094 (~~RULE-088~~) |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** JSON `MfaEnableConfirmRequest`: `challengeToken`*, `factorId`*, `code`* (6 digits from the app, typed once to confirm the scan).  
**Validation & business rules:** A wrong code → `401 MFA_CODE_INVALID`, **not** counted towards RULE-066 (signed in, no password involved) **(P)**; the 5th wrong code cancels the attempt (`409 CONFLICT`; the unconfirmed factor is removed, the app stays off, the next switch-on shows a new QR code, EC-143). A confirmation for a factor removed meanwhile (other tab) → `409` (EC-144). On success: the factor is verified at the identity provider with the server-side provider session of API-118 (then signed out), `app_user.totp_enabled = true`. **No recovery codes** (Q-7), **no alert e-mail, no in-app alert, no session signed out** (Q-12).  
**Responses:** `200` `AuthenticatorState` (`{authenticatorAppEnabled: true}`). **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** `activity_log` (`mfa_enrolled`) only.  
#### API-120 — Send or resend the e-mailed sign-in code (CR-017) — `POST /auth/mfa/email-code`

| Field | Value |
|---|---|
| Stories | US-098 |
| Requirements | FR-114 |
| Rules | RULE-089, RULE-090, RULE-066 |
| Auth | None (public; needs a valid sign-in challenge token) |
| Idempotent | No |
| Rate limit | 10/min per IP; one code per 60 s and at most 5 per account in any 60 minutes (RULE-090) |

**Request:** JSON `SignInEmailCodeRequest`: `challengeToken`*.  
**Validation & business rules:** Only for an open sign-in challenge, i.e. after a correct password (`401 UNAUTHENTICATED` otherwise). Used for "Send a new code" (app off) and when the owner chose "E-mail me a code" (app on). The code itself is never returned or logged (RULE-094). Sends a new code synchronously (10 s timeout); the earlier code of this challenge stops working. Within 60 s of the last code or over 5 codes per hour → `429 RATE_LIMITED` with `Retry-After`. While the account is locked → `423 AUTH_LOCKED`, nothing sent. Asking for a code is not a failed attempt. Mail service refuses or times out → `503 EMAIL_CODE_NOT_SENT` (until slice B1 adds the code: `SERVICE_UNAVAILABLE`), no usable code (EC-110).  
**Responses:** `200` `EmailCodeSent` (`sentTo` masked, `expiresAt`, `resendAvailableAt`); the code itself is never returned. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`, `503 EMAIL_CODE_NOT_SENT`.  
**Side effects:** One `auth_email_code` row; earlier code of the challenge marked superseded; one e-mail (idempotency key = the code row id); the challenge is extended to 10 minutes after this code (at most 30 minutes after the password).  

#### API-121 — Send an e-mailed code for a signed-in step (CR-017) — `POST /auth/email-code`

| Field | Value |
|---|---|
| Stories | US-098, US-099, US-056 |
| Requirements | FR-114, FR-115, FR-065 |
| Rules | RULE-089, RULE-090, RULE-066, RULE-094 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5/min per session; one code per 60 s and at most 5 per account in any 60 minutes (RULE-090) |

**Request:** JSON `EmailCodeRequest`: `purpose`* (`reauthenticate` or `change_password`), `changeToken` (required with `change_password`: the attempt of API-122). The purposes `authenticator_on` and `authenticator_off` of the first draft are withdrawn: the switch needs no code (Q-10, Q-11).  
**Validation & business rules:** The code is bound to the purpose and to this session (and for `change_password` to the change attempt): a code sent for one purpose is refused for another. `change_password` is used when the app is on and the owner chose "E-mail me a code", or to resend; an unknown, closed or foreign `changeToken` → `409 CONFLICT`. Allowed while the session is marked "password change required" only with `change_password` (RULE-096). Limits, lockout and mail failure as API-120.  
**Responses:** `200` `EmailCodeSent` (the code is never returned). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`, `503 EMAIL_CODE_NOT_SENT`.  
**Side effects:** One `auth_email_code` row; earlier code of the same purpose and session superseded; one e-mail.  

#### API-122 — Change password, step 1: check the current and the new password, then send the code (CR-017) — `POST /auth/password`

| Field | Value |
|---|---|
| Stories | US-099, US-001 |
| Requirements | FR-115, FR-067 |
| Rules | RULE-092, RULE-096, RULE-089, RULE-090, RULE-066, RULE-094 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** JSON `ChangePasswordRequest`: `currentPassword`*, `newPassword`* (Settings → Security → Change password: current password, new password, confirm; the browser compares the two new values and does not send the confirm field). No code in this step (owner decision Q-15: checks first, then the code).  
**Validation & business rules:** Lockout checked first (RULE-066). The current password is checked at the identity provider; wrong → `401 INVALID_CREDENTIALS`, counted towards RULE-066, **no code is sent**. New password: 8 to 64 characters (Unicode characters after NFC normalisation **(P)**), any characters, different from the current one, not in a known breach list (Supabase leaked-password protection where the plan has it, otherwise the app's own k-anonymity range query to Pwned Passwords; only the first 5 hex characters of the SHA-1 hash leave the server). Every failed check is returned at once in `reasons[]` → `422 PASSWORD_TOO_WEAK`, not counted. Breach list unreachable: accepted with `warnings: [leaked_password_check_unavailable]` and a log line (Q-17). On success a change attempt opens (`auth_challenge.purpose = password_change`, bound to this session) holding the encrypted provider session of the check and a keyed hash of the new password (the password itself is never stored). App **off**: the `change_password` code is e-mailed at once (`emailCodeSent: true`); sending fails → `503 EMAIL_CODE_NOT_SENT`, the attempt is closed, nothing changes (EC-152). App **on**: no e-mail yet; the owner chooses "E-mail me a code" (API-121 with `changeToken`) or "Use my app". Allowed while the session is marked "password change required" (RULE-096).  
**Responses:** `200` `PasswordChangeChallenge` (`changeToken`, `methods`, `emailCodeSent`, `emailHint`, `codeExpiresAt`, `resendAvailableAt`, `expiresAt`, `warnings`). **Errors:** `400 VALIDATION_FAILED`, `401 INVALID_CREDENTIALS`, `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `422 PASSWORD_TOO_WEAK`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`, `503 EMAIL_CODE_NOT_SENT`.  
**Side effects:** One challenge row; with the app off one `auth_email_code` row and one e-mail. Nothing about the password changes yet. **Needs a phase 07 review before merge** (slice B3).  
**CR-018 (built in B3b):** the new password follows RULE-097 (8 to 20 characters; at least one English capital letter, one English small letter, one digit and one special character; English letters, digits and special characters only; not the current one; not leaked), replacing "8 to 64, any characters" and the NFC counting; the request also carries `confirmPassword`, compared on the server (`confirm_mismatch`); every failed rule is returned at once (RULE-098); the same rules run in the browser with a live list. `currentPassword` accepts any existing password. While an earlier save of this person is still being checked → `409 PASSWORD_SAVE_PENDING` (RULE-099)  
**Sequence diagram:** [api-sequence-diagrams.md#change-password-cr-017](api-sequence-diagrams.md#change-password-cr-017)

#### API-124 — Change password, step 2: the code confirms; every session ends (CR-017) — `POST /auth/password/confirm`

| Field | Value |
|---|---|
| Stories | US-099 |
| Requirements | FR-115, FR-067 |
| Rules | RULE-092, RULE-096, RULE-089, RULE-090, RULE-066, RULE-094 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** JSON `ConfirmPasswordChangeRequest`: `changeToken`*, `method`* (`email`, or `totp` while the app is on), `code`*, `newPassword`* (sent again; the browser keeps the form values until the end).  
**Validation & business rules:** Wrong code → `401 MFA_CODE_INVALID`, counted towards RULE-066; 5 wrong entries end the code. A `newPassword` whose keyed hash differs from step 1 → `409 CONFLICT` ("start again"), not counted (EC-142). The attempt closes 10 minutes after the last code and at most 30 minutes after step 1 → `409 CONFLICT` (EC-141). The new password is set with the identity provider's admin update (`PUT /admin/users/{id}`; security review SEC-031: `PUT /user` needs an AAL2 provider session when an authenticator is verified), which runs Supabase's own password policy too; its policy refusals (`weak_password`) → `422 PASSWORD_TOO_WEAK`, any other refusal → `503` (not changed, start again; no session ends, no alert). Then, in one transaction, **every app session of the owner, this one included, is revoked** with its re-authentication grants, open challenges and codes are closed, and the cookie is cleared; the owner signs in again with the new password (Q-16). Telegram links stay. If revocation fails after the password changed, a retried job revokes them and the owner is alerted (EC-124); two changes at the same moment: exactly one succeeds (EC-125).  
**Responses:** `200` `PasswordChanged` (`{signedOut: true}`). **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `422 PASSWORD_TOO_WEAK`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** `activity_log` (`password_changed`, added to the event list by the build); all `user_session` rows revoked; alert e-mail (always) and in-app alert, worded per CR-017 §3.5 (points to "Forgot password" and securing the mailbox). **Needs a phase 07 review before merge** (slice B3).  
**CR-018 (built in B3b; RULE-099, replaces DEV-170):** the save result is never unknown. No answer from the identity provider → the same admin update is sent again (idempotent in effect), up to 2 times within 30 s (P): stored → `200`; refused for a reason the first call would also have hit → `503 PASSWORD_NOT_SAVED` (no session ends, no alert); still no answer → `202 PasswordSavePending` (`saveToken`, `checkAgainAfterSeconds`) and the background job `auth.password_save_check` finishes exactly once as saved (every session ends, alert) or not saved (in-app notice); read the state with API-129. While pending, only a copy sealed with the key-encryption key is kept (at most 24 h, P). See [api-sequence-diagrams.md#confirm-whether-a-new-password-was-saved-cr-018](api-sequence-diagrams.md#confirm-whether-a-new-password-was-saved-cr-018)  
**Sequence diagram:** [api-sequence-diagrams.md#change-password-cr-017](api-sequence-diagrams.md#change-password-cr-017)

#### API-125 — Forgot password: ask for a reset code (CR-017) — `POST /auth/password-reset`

| Field | Value |
|---|---|
| Stories | US-100 |
| Requirements | FR-116 |
| Rules | RULE-095, RULE-090, RULE-066, RULE-094 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP **(P)**; per account one code per 60 s and at most 5 in any 60 minutes (RULE-090), applied silently |

**Request:** JSON `PasswordResetRequest`: `email`*. Linked as "Forgot password" from the sign-in page.  
**Validation & business rules:** The answer is **always** `202` with the same body, whatever happens behind it (no account enumeration, EC-133). Only when the address (trimmed, case-insensitive) is the account's verified address, the account is not locked and the per-account limits allow, a reset attempt opens (`auth_challenge.purpose = password_reset`) and a `password_reset` code is e-mailed at once (same code rules as RULE-090). For any other address nothing is stored or sent. The answer time does not depend on the address (constant minimum time or sending after the answer timing is fixed; the build chooses, TC-354 measures). A mail failure is logged without the code and not shown (EC-152). The per-IP limit answers `429` for any address (EC-134). Supabase's own reset e-mails stay refused by the hook (API-123, C-15).  
**Responses:** `202` `PasswordResetAccepted` (always the same text). **Errors:** `400 VALIDATION_FAILED` (not an e-mail address), `429 RATE_LIMITED`.  
**Side effects:** For the account's address only: one challenge row, one `auth_email_code` row, one e-mail.  
**Sequence diagram:** [api-sequence-diagrams.md#forgot-password-cr-017](api-sequence-diagrams.md#forgot-password-cr-017)

#### API-126 — Forgot password: check the reset code (CR-017) — `POST /auth/password-reset/verify`

| Field | Value |
|---|---|
| Stories | US-100 |
| Requirements | FR-116 |
| Rules | RULE-095, RULE-090, RULE-066, RULE-094 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP **(P)** |

**Request:** JSON `PasswordResetVerifyRequest`: `email`*, `code`*.  
**Validation & business rules:** Code rules of RULE-090 (6 digits, 10 minutes, once, newest only, 5 wrong entries end it); a wrong code for the account counts towards RULE-066. Unknown address, wrong, expired or used code, or a locked account: always the same `401 MFA_CODE_INVALID`; this endpoint **never** answers `423`, so a lock reveals nothing (EC-135; the owner still gets the lockout e-mail).  
**Responses:** `200` `PasswordResetChallenge` (`resetToken`, single use, 10 minutes, newest reset only; `appCodeRequired`; `expiresAt`). **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `429 RATE_LIMITED`.  
**Side effects:** Marks the code used; records the time the reset code was accepted.  

#### API-127 — Forgot password: the authenticator app code, when the app is on (CR-017) — `POST /auth/password-reset/app-code`

| Field | Value |
|---|---|
| Stories | US-100 |
| Requirements | FR-116 |
| Rules | RULE-095, RULE-091, RULE-066, RULE-094 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP **(P)** |

**Request:** JSON `PasswordResetAppCodeRequest`: `resetToken`*, `code`* (current app code).  
**Validation & business rules:** Needed only when API-126 answered `appCodeRequired: true` (`409 CONFLICT` otherwise). The code is checked at the identity provider with a short provider session the server mints (`POST /admin/generate_link`, type `magiclink`, no e-mail; exchanged server-side and signed out at once; never returned). A wrong app code → `401 MFA_CODE_INVALID`, counted towards RULE-066; an expired or used `resetToken` answers the same. Without this step API-128 refuses: **the mailbox alone never resets an account whose app is on** (EC-136). A lost phone is not recovered here (manual recovery by the owner with the runbook C-14).  
**Responses:** `204` App code accepted. **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `409 CONFLICT`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** Records the time the app code was accepted on the reset attempt.  

#### API-128 — Forgot password: set the new password; every session ends (CR-017) — `POST /auth/password-reset/complete`

| Field | Value |
|---|---|
| Stories | US-100 |
| Requirements | FR-116, FR-067 |
| Rules | RULE-095, RULE-096, RULE-092, RULE-094 |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP **(P)** |

**Request:** JSON `PasswordResetCompleteRequest`: `resetToken`*, `newPassword`* (typed twice in the browser; the confirm field is not sent).  
**Validation & business rules:** Needs the accepted reset code and, when the app is on, the accepted app code; within 10 minutes after the codes and at most 30 minutes after API-125, else `401 MFA_CODE_INVALID` ("This reset has expired. Start again", EC-137). Policy as API-122: 8 to 64 characters, not a known leaked password, not the current one (the server tries the new password once at the identity provider; that try is not a failure and its provider session is signed out at once) → `422 PASSWORD_TOO_WEAK` with every reason, not counted (EC-138). Set with the admin update (no provider session exists). Then, in one transaction: every session ends, re-authentication grants and open attempts close (EC-139). Telegram links stay.  
**Responses:** `200` `PasswordResetDone` (`{signedOut: true}`, optional `warnings`). **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `422 PASSWORD_TOO_WEAK`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** `activity_log` (`password_reset`, added to the event list by the build); all `user_session` rows revoked; alert "Your password was reset" (e-mail always, and in-app). The owner then signs in with the new password and a code. **Needs a phase 07 review before merge** (slice B3).  
**CR-018 (built in B3b):** the policy is RULE-097 with `confirmPassword` compared on the server (RULE-098); the save result follows RULE-099 as API-124 (`200`, `202 PasswordSavePending`, `503 PASSWORD_NOT_SAVED`: the reset then stays usable for another password); `409 PASSWORD_SAVE_PENDING` while an earlier save is still being checked  
**Sequence diagram:** [api-sequence-diagrams.md#forgot-password-cr-017](api-sequence-diagrams.md#forgot-password-cr-017)

#### API-129 — Result of a pending password save (CR-018) — `POST /auth/password/save-status`

| Field | Value |
|---|---|
| Stories | US-102 |
| Requirements | FR-118 |
| Rules | RULE-099 |
| Auth | None (public: after "saved" the page has no session any more) |
| Idempotent | Yes |
| Rate limit | 30/min per IP **(P)** |

**Request:** JSON `PasswordSaveStatusRequest`: `saveToken`* (from a `202 PasswordSavePending` of API-124 or API-128).  
**Validation & business rules:** Answers only the state of that save. The token is valid until 10 minutes after the result **(P)**; an unknown, used or expired token → `404 NOT_FOUND`, the same body for every case. The page asks every 10 s **(P)**. Built in B3b.  
**Responses:** `200` `PasswordSaveStatus` (`result`: `pending`, `saved` or `not_saved`). **Errors:** `400 VALIDATION_FAILED`, `404 NOT_FOUND`, `429 RATE_LIMITED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#confirm-whether-a-new-password-was-saved-cr-018](api-sequence-diagrams.md#confirm-whether-a-new-password-was-saved-cr-018)

#### API-006 — Sign out and revoke the session — `POST /auth/sign-out`

| Field | Value |
|---|---|
| Stories | US-001 |
| Requirements | FR-063 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `204` Signed out. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** Revokes refresh token and `user_session`.  

#### API-007 — Re-enter password and a code for a sensitive action — `POST /auth/reauthenticate`

| Field | Value |
|---|---|
| Stories | US-056, US-002, US-098 |
| Requirements | FR-065, FR-054, FR-114 |
| Rules | RULE-062, RULE-089, RULE-090, RULE-091 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** JSON `ReauthRequest`: `password`*, `code`*, `method` (`*` = required; ~~CR-016: `code` is required only while the second factor is on, RULE-088~~ superseded by CR-017: `code` is always required: an e-mailed code from API-121 `purpose: reauthenticate`, or the app code while the app is on, RULE-089).  
**Validation & business rules:** Needed by delete-everything (API-104), adding/removing AI keys (API-015, API-019), OpenRouter connect (API-016) and unlinking channels (API-099); CR-007 (owner decision D-2, 2026-11-28) adds creating a Telegram linking code (API-098) and requesting an export (API-102) (TD-058). Failures count towards RULE-066.  
**Responses:** `200` Short-lived re-authentication token (5 minutes). **Errors:** `400 VALIDATION_FAILED`, `401 INVALID_CREDENTIALS`, `401 MFA_CODE_INVALID`, `423 AUTH_LOCKED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#delete-everything](api-sequence-diagrams.md#delete-everything)

#### API-008 — Current owner profile and session info — `GET /me`

| Field | Value |
|---|---|
| Stories | US-001, US-065 |
| Requirements | FR-063, FR-102 |
| Rules | RULE-096 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** CR-012 (FR-102, RULE-081): the profile also carries `displayName` (null when none is set; the app then shows `email`). ~~CR-016 (RULE-088): the profile also carries `secondFactorEnabled` (boolean), used by the Settings switch.~~ CR-017 (RULE-091): the profile carries `authenticatorAppEnabled` (boolean, false by default) instead, used by Settings → Security; never writable through the API except API-117..API-119. CR-017 (RULE-096): also `passwordChangeRequired` (true when this session was opened with a password shorter than 8 characters; the app then shows only the change-password screen). Allowed while the session carries that mark.  
**Responses:** `200` Profile. **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`.  
**Side effects:** None.  

#### API-113 — Set or clear the owner's display name (CR-012) — `PATCH /me`

| Field | Value |
|---|---|
| Stories | US-065 |
| Requirements | FR-102 |
| Rules | RULE-081 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same value, same result) |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateMeRequest`: `displayName`* (string or null).  
**Validation & business rules:** Normalised to Unicode NFC and trimmed; 1–60 characters; control characters and text-direction override or isolate characters (U+202A–U+202E, U+2066–U+2069) → `400 VALIDATION_FAILED` on field `displayName`; empty string or null clears the name (CR-012 D-1). Stored on the signed-in person (`app_user.display_name`), not on the account. Never sent to AI providers, Telegram or e-mails (D-2). **To be built** after CR-012 is merged.  
**Responses:** `200` Profile (`Me`). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`.  
**Side effects:** Writes `activity_log` (`settings_changed`, field names only: `displayName`). The data export (`account.json`) contains it; "Delete everything" clears it.  


### 3.3 Owner settings

#### API-009 — Read all owner settings — `GET /settings`

| Field | Value |
|---|---|
| Stories | US-026, US-050, US-051, US-052, US-024, US-006, US-043, US-063 |
| Requirements | FR-027, FR-057, FR-058, FR-059, FR-022, FR-056, FR-045, FR-100 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Settings. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-010 — Update owner settings (language, appearance, time zone, report, retention, budget, Telegram expert access, light model) — `PATCH /settings`

| Field | Value |
|---|---|
| Stories | US-026, US-050, US-051, US-052, US-024, US-006, US-043, US-010, US-030, US-063 |
| Requirements | FR-027, FR-057, FR-058, FR-059, FR-022, FR-056, FR-045, FR-004, FR-030, FR-100 |
| Rules | RULE-021, RULE-027, RULE-018, RULE-043, RULE-053, RULE-054, RULE-055, RULE-057 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `SettingsPatch`: `uiLanguage`, `reportLanguage`, `answerLanguage`, `timeZone`, `dailyReport`, `retentionDays`, `telegramExpertAccess`, `lightModel`, `budget`, `semanticKbSearch`, `uiTheme` (CR-011: `light`, `dark` or `auto`) (`*` = required).  
**Validation & business rules:** `timeZone` must be a valid IANA zone; changing it recomputes `next_run_at` of every schedule so local wall-clock times stay the same (RULE-027). Changing `dailyReport.time` after today's report was sent applies from tomorrow (RULE-021). `retentionDays` 30–730 (RULE-018). Budget amount > 0 (USD micro-units or tokens).  
**Responses:** `200` Updated settings. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** Writes `activity_log` (`settings_changed`, field names only); a new time zone recomputes the next run of every tracking task and moves scheduled reminders to the same local time; the daily report reads the zone and time when it is due (CR-005, DEV-65, DEV-76).  
**Sequence diagram:** [api-sequence-diagrams.md#budget-alert](api-sequence-diagrams.md#budget-alert)

#### API-011 — Read channels per notification type — `GET /settings/notification-preferences`

| Field | Value |
|---|---|
| Stories | US-039 |
| Requirements | FR-040 |
| Rules | RULE-038 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Preferences. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-012 — Set channels per notification type (in-app always on) — `PUT /settings/notification-preferences`

| Field | Value |
|---|---|
| Stories | US-039 |
| Requirements | FR-040 |
| Rules | RULE-038 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** JSON `NotificationPreferences`: `items`* (`*` = required).  
**Validation & business rules:** Any attempt to disable `in_app` is ignored and in-app stays enabled (RULE-038). Telegram can be chosen only when a Telegram link is active. CR-005 (DEV-50): the request replaces the whole choice; types or channels not listed are switched off (except in-app). The `daily_report` choice is the same setting as `dailyReport.channels` in API-009/010; both are kept in step in one transaction.  
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `422 CHANNEL_NOT_LINKED`.  
**Side effects:** None.  

#### API-013 — List external processors, data each receives and its country — `GET /settings/processors`

| Field | Value |
|---|---|
| Stories | US-005 |
| Requirements | FR-016, FR-066 |
| Rules | RULE-012, RULE-061 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Built from configuration plus the owner's active connections (NFR-007).  
**Responses:** `200` Processors. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  


### 3.4 BYO AI connections

#### API-014 — List AI connections (chat, speech, embedding; primary and backup) — `GET /ai/connections`

| Field | Value |
|---|---|
| Stories | US-002, US-003, US-004 |
| Requirements | FR-053, FR-054, FR-055 |
| Rules | RULE-050 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Connections (keys masked). **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-015 — Add a provider API key; tested before it is saved — `POST /ai/connections`

| Field | Value |
|---|---|
| Stories | US-002, US-004 |
| Requirements | FR-053, FR-054, FR-016 |
| Rules | RULE-049, RULE-050, RULE-051, RULE-012 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 10/min per session |

**Request:** JSON `CreateAiConnectionRequest`: `purpose`*, `role`*, `provider`*, `label`, `apiKey`*, `baseUrl` (`*` = required).  
**Validation & business rules:** Only `provider_key` connections are created here (OpenRouter uses API-016). The key is tested with a minimal provider call; on failure nothing is saved and the provider's reason is returned (RULE-051). A data-transfer acknowledgement for this provider must exist (RULE-012). Only one active connection per purpose and role. CR-005 (DEV-11): a provider that is busy during the key test gives `429 AI_RATE_LIMITED`, and a provider that does not answer gives `503 SERVICE_UNAVAILABLE`; nothing is saved in either case. A second connection with the same purpose and role gives `409 CONFLICT` (change the role of the existing one with API-018).  
**Responses:** `201` Saved after a successful test call. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 REAUTH_REQUIRED`, `422 AI_KEY_REJECTED`, `422 AI_OUT_OF_CREDIT`, `428 TRANSFER_NOTICE_REQUIRED`, `409 CONFLICT`, `409 IDEMPOTENCY_KEY_REUSED`, `429 AI_RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** Encrypts the key (ADR-014), writes `activity_log` (`key_added`).  
**Sequence diagram:** [api-sequence-diagrams.md#ai-connection](api-sequence-diagrams.md#ai-connection)

#### API-016 — Start OpenRouter one-click connect (OAuth PKCE) — `POST /ai/connections/openrouter/start`

| Field | Value |
|---|---|
| Stories | US-003 |
| Requirements | FR-053 |
| Rules | RULE-049, RULE-012 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `OpenRouterStartRequest`: `purpose`*, `role`* (`*` = required).  
**Validation & business rules:** Creates a PKCE verifier (S256) and state bound to the session, valid 10 minutes.  
**Responses:** `200` Redirect the browser to authUrl. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 REAUTH_REQUIRED`, `428 TRANSFER_NOTICE_REQUIRED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#ai-connection](api-sequence-diagrams.md#ai-connection)

#### API-017 — OpenRouter redirects here; exchanges the code for a key, tests and saves it — `GET /ai/connections/openrouter/callback`

| Field | Value |
|---|---|
| Stories | US-003 |
| Requirements | FR-053, FR-054 |
| Rules | RULE-050, RULE-051 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** State must match the session (10 minutes, single use); the code is exchanged at OpenRouter's key endpoint with the stored verifier, then the key is tested and saved like API-015 (RULE-051). CR-005 (DEV-11, DEV-12): the error outcomes are the same as for API-015 (`422 AI_KEY_REJECTED` / `AI_OUT_OF_CREDIT`, `429 AI_RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`); because the browser is redirected here by OpenRouter, a request with `Accept: text/html` gets a small localised HTML page with the same status code and a link back to AI settings, and other clients get problem+json.  
**Responses:** errors are problem+json, or a localised HTML page with the same status for browsers (`Accept: text/html`, DEV-12); `200` Small HTML page that shows the result and returns to AI settings (no code or key in the URL afterwards). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `422 AI_KEY_REJECTED`, `422 AI_OUT_OF_CREDIT`, `429 AI_RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** Stores the encrypted key; writes `activity_log` (`key_added`).  
**Sequence diagram:** [api-sequence-diagrams.md#ai-connection](api-sequence-diagrams.md#ai-connection)

#### API-018 — Change a connection's label or role (primary/backup) — `PATCH /ai/connections/{connectionId}`

| Field | Value |
|---|---|
| Stories | US-004 |
| Requirements | FR-055 |
| Rules | RULE-052 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateAiConnectionRequest`: `label`, `role` (`*` = required).  
**Validation & business rules:** Changes the label or the role. CR-005 (DEV-13): changing the role to one already held by the other connection of the same purpose swaps the two roles in one transaction, so a backup can be promoted while a primary exists (US-004). `409 CONFLICT` remains only for a concurrent change that breaks the one-connection-per-purpose-and-role constraint.  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`.  
**Side effects:** None.  

#### API-019 — Remove a connection and destroy its key — `DELETE /ai/connections/{connectionId}`

| Field | Value |
|---|---|
| Stories | US-002 |
| Requirements | FR-054 |
| Rules | RULE-050 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `204` Removed. **Errors:** `401 UNAUTHENTICATED`, `403 REAUTH_REQUIRED`, `404 NOT_FOUND`.  
**Side effects:** Deletes the ciphertext; agents using it fall back to the primary chat connection; `activity_log` (`key_removed`).  

#### API-020 — Test a saved connection now — `POST /ai/connections/{connectionId}/test`

| Field | Value |
|---|---|
| Stories | US-004 |
| Requirements | FR-055 |
| Rules | RULE-051, RULE-052 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 10/min per session |

**Request:** No body.  
**Validation & business rules:** A failing test on an `invalid` connection keeps it invalid; a passing test restores `active`.  
**Responses:** `200` Test result. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-021 — List models available through a connection — `GET /ai/models`

| Field | Value |
|---|---|
| Stories | US-010 |
| Requirements | FR-004 |
| Rules | RULE-053 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Models from the provider's free model-list call, cached for 1 hour per connection in the database (`ops.model_list_cache`, shared by all serverless instances; CR-005 DEV-17). CR-005 (DEV-16): the provider outcomes are those of the key test (DEV-11): `422 AI_KEY_REJECTED` also marks the connection `invalid` (RULE-052), `422 AI_OUT_OF_CREDIT`, `429 AI_RATE_LIMITED`, `503 SERVICE_UNAVAILABLE` (provider did not answer). CR-008 (DEV-98, replaces DEV-30): for a chat connection the list holds chat models only (speech, text-to-speech, embedding, image and safety models are left out) with `supportsTools` where known; an agent or light model without an assigned model uses a tool-capable chat model chosen by capability (the provider's preferred general-purpose model first; ADR-010 CR-008 amendment), never simply the first model listed.  
**Responses:** `200` Models. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 AI_KEY_REJECTED`, `422 AI_OUT_OF_CREDIT`, `429 AI_RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.  
**Side effects:** None.  


### 3.5 Transfer notices, export, delete everything, activity log, trash

#### API-022 — Record the owner's acknowledgement of the data-transfer notice for a provider — `POST /privacy/data-transfer-acknowledgements`

| Field | Value |
|---|---|
| Stories | US-005 |
| Requirements | FR-016, FR-066 |
| Rules | RULE-012, RULE-061 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `TransferAckRequest`: `provider`*, `noticeVersion`* (`*` = required).  
**Validation & business rules:** `noticeVersion` must equal the current notice version; a new provider or new notice version needs a new acknowledgement.  
**Responses:** `201` Stored. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#ai-connection](api-sequence-diagrams.md#ai-connection)

#### API-023 — List stored acknowledgements — `GET /privacy/data-transfer-acknowledgements`

| Field | Value |
|---|---|
| Stories | US-005 |
| Requirements | FR-016 |
| Rules | RULE-012 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Acknowledgements. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-102 — Request a full data export (ready within 24 h) — `POST /privacy/exports`

| Field | Value |
|---|---|
| Stories | US-055 |
| Requirements | FR-064 |
| Rules | RULE-063, RULE-050 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 3/day per account |

**Request:** No body.  
**Validation & business rules:** Starts the `privacy.export` job at once. ZIP with one JSON file per area (account, settings, agents, threads, knowledge, documents, notes, tasks, reminders, meetings, reports, tracking, notifications, usage, activity log, privacy), `files/` with original documents, extracted text, meeting transcripts and kept audio, and `manifest.json` (counts and what is not included). Excludes API keys and channel credentials: secret tables are left out and secret / chat-id columns removed (RULE-050, RULE-063). CR-005 (DEV-94): 3 per day per account, counting every accepted request including one answered `409 EXPORT_IN_PROGRESS`; the owner gets a system alert when the export is ready or failed. CR-007 (owner decision D-2, 2026-11-28; SEC-006): requires `X-Reauth-Token` from API-007 (valid 5 minutes); without a valid token → `403 REAUTH_REQUIRED`, no export is started and nothing counts towards the daily limit (TD-058). **CR-016 (RULE-087):** the ZIP also holds readable copies beside the JSON: `readable/minutes`, `readable/reports` and `readable/chats` (one PDF each), `readable/reminders.csv`, `readable/tasks.csv`, `readable/usage.csv`, and `README.html` at the top linking every file; `manifest.json` lists them and any copy marked "not available" (EC-101). A cancelled request still counts towards the daily limit (RULE-086). **CR-043:** notes are tasks, so there are no PDFs of notes any more; `readable/tasks.csv` has the details.  
**Responses:** `202` Export job started. **Errors:** `401 UNAUTHENTICATED`, `403 REAUTH_REQUIRED` (CR-007), `409 EXPORT_IN_PROGRESS`, `409 IDEMPOTENCY_KEY_REUSED`, `429 RATE_LIMITED`.  
**Side effects:** Starts the `privacy.export` job at once; owner notified (system alert) when ready or failed; `activity_log` (`export_requested`).  

#### API-103 — Export status and a fresh download link (valid 15 minutes, while the export is available) — `GET /privacy/exports/{exportId}`

| Field | Value |
|---|---|
| Stories | US-055 |
| Requirements | FR-064 |
| Rules | RULE-063 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** CR-005 (DEV-94): `downloadUrl` is a fresh presigned storage GET; the file goes from storage to the browser, not through the API. After `expiresAt` (7 days after the export was ready) → `410 GONE`. `export_downloaded` is logged once per export, when its first link is given. CR-007 (owner decision D-3, 2026-11-28; SEC-011): each link is valid **15 minutes** (or until `expiresAt`, if sooner); each call while the export is ready gives a new link, so the Download button asks for one on every click (TD-060).  
**CR-016 (RULE-086):** `status` can also be `cancelled`; a cancelled export has no `downloadUrl`.  
**Responses:** `200` Export. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `410 GONE`.  
**Side effects:** Download link: presigned storage GET valid 15 minutes, never beyond the export's expiry 7 days after it was ready (CR-007); `activity_log` (`export_downloaded`) once per export, when its first link is given (CR-005, DEV-94).  

#### API-116 — Cancel a pending export (CR-016) — `POST /privacy/exports/{exportId}/cancel`

| Field | Value |
|---|---|
| Stories | US-094 |
| Requirements | FR-110 |
| Rules | RULE-086 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 10/min per session |

**Request:** No body. Path `exportId`.  
**Validation & business rules:** Allowed only while the export is `queued` or `building` **and** at least 3 minutes old (the owner's number, RULE-086); otherwise `409 CONFLICT` and nothing changes (EC-100). The status is set with a conditional update, so of "cancel" and "the job finishes" exactly one wins (EC-099). No re-authentication (P). Cancelling is never done by the system.  
**Responses:** `200` Export with `status: cancelled`. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`, `429 RATE_LIMITED`.  
**Side effects:** The queued retry of the `privacy.export` job is cancelled; a ZIP already stored is deleted (the nightly clean-up is the safety net); no "failed" alert; `activity_log` (`export_cancelled`).  

#### API-104 — Delete the chosen categories of data, or all of them (irreversible; CR-017 selective) — `POST /privacy/delete-everything`

| Field | Value |
|---|---|
| Stories | US-056 |
| Requirements | FR-065 |
| Rules | RULE-062, RULE-093 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 3/hour per session |

**Request:** JSON `DeleteEverythingRequest`: `confirmationPhrase`* (`*` = required); `categories`* (CR-017, required since slice B4: the ticked categories, 1 to 13 unique keys of `DeleteCategory`; missing, empty, unknown or repeated → `400 VALIDATION_FAILED`).  
**Validation & business rules:** Requires a re-authentication token (API-007) and the exact phrase (RULE-062). CR-005 (DEV-89; owner decision OQ-14 a, 2026-11-27): one transaction marks the account `deleting`, deletes every row of the account (content, secrets, channel links, queued jobs and notifications, history), signs out the other sessions, re-creates the defaults of a new owner (settings in the current UI language, in-app notification choices, the 8 built-in agents), and writes the receipt and one `delete_everything` activity entry. Nothing scheduled is sent afterwards. The `privacy.delete_everything` job then deletes every stored object under the account's prefixes and makes the account `active` again. The current session stays signed in to the fresh account. Backups expire within 30 days (`backupsPurgeBy`).  
**CR-017 (owner decisions Q-21, Q-22 of 2026-12-15; RULE-093, SEC-023; supersedes the CR-005 sign-out above):** the owner **chooses** what goes: one tick box per category (13: `chats`, `knowledge`, `notes_tasks`, `reminders`, `meetings`, `reports_tracking`, `notifications`, `agents`, `ai_connections`, `telegram`, `exports`, `activity_log`, `preferences`; "Select all" ticks them all). Nothing ticked: the Delete button is disabled, and an empty list → `400 VALIDATION_FAILED` (EC-146). Before the phrase the dialog shows what will be removed and what stays (CR-017 §3.7). Only the ticked categories and their dependencies (data-model.md §2.10, EC-147) are removed; defaults are re-created only for removed categories (built-in agents for `agents`, settings in the current UI language for `preferences`). **No session is signed out**, this one and the others included; other sessions show the emptied data when they refresh (EC-149). Never removed this way: the account, its e-mail address, the password, the sign-in settings (`totp_enabled` and its factor), the sessions, the receipt and the new activity entry. Always: a pending export is cancelled (EC-150) and jobs and deliveries of the removed categories are cancelled. With every category ticked the result is the full reset of RULE-062. The purge no longer resets the sign-in setting (SEC-023 fix).  
**As built in slice B4 (DEV-182..DEV-189, `docs/05-development/progress.md` §3am):** order on screen tick → summary → phrase → password and code; the receipt returns `categories` (always); the account is `deleting` until the job has swept the stored files of the removed categories, and meanwhile only inserts into a ticked category are refused (DEV-184); a pending export is cancelled unless Data exports is ticked; queued and running jobs of the removed data are cancelled.  
**Responses:** `202` Deletion started; content already unavailable. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 REAUTH_REQUIRED`, `422 DELETE_CONFIRMATION_MISMATCH`.  
**Side effects:** ~~Signs the owner out of other sessions~~ (CR-017: no session is signed out); re-creates the defaults of a new owner for the removed categories (settings, in-app notification choices, the 8 built-in agents); writes the receipt (CR-017: with `categories`) and `activity_log` (`delete_everything`); the `privacy.delete_everything` job deletes stored objects and makes the account active again. The current session stays signed in (CR-005, DEV-89; owner decision OQ-14 a).  
**Sequence diagram:** [api-sequence-diagrams.md#delete-everything](api-sequence-diagrams.md#delete-everything)

#### API-105 — Security activity log (no content) — `GET /activity-log`

| Field | Value |
|---|---|
| Stories | US-057, US-071 |
| Requirements | FR-067, FR-105 |
| Rules | RULE-072 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Entries are permanently deleted 365 days after they are recorded (RULE-072, CR-003). Newest first, IP addresses as hashes only. CR-005 (DEV-95): includes `agent_deleted`; metadata values that are not strings, numbers or booleans are left out.  
**CR-012 (FR-105, D-11):** optional query `event` (repeat for several kinds), `from` and `to` (local dates in the owner's time zone, inclusive) and `order` (`desc` default, `asc`); the cursor carries the filters and order, so every page of the whole log uses them; `from` after `to`, or a cursor used with other filters → `400 VALIDATION_FAILED`. The page sorts only by time (clicking "When"). **To be built.**  
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Page of entries. **Errors:** `400 VALIDATION_FAILED` (CR-012 filters), `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-106 — List items in Trash with purge dates — `GET /trash`

| Field | Value |
|---|---|
| Stories | US-012, US-068, US-182 |
| Requirements | FR-006, FR-107 |
| Rules | RULE-064, RULE-008 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Every trashed item type, newest first, with its purge date (RULE-064). CR-005 (DEV-32, DEV-43): threads are listed here and restored with API-039.  
**CR-042 (RULE-186, RULE-188):** `type` gives only one kind of item. `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one (EC-377).  
**CR-044, CR-045 (RULE-195, RULE-196):** new type `report`, titled with its day; the filter `type=knowledge` gives the files and the items of the knowledge.  
**CR-012 (FR-107):** the Trash page adds tick boxes and "Restore selected" (API-115) for the items of the page (≤ 50).  
**Responses:** `200` Page of trashed items. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-274 — Delete one item of the Trash for good — `DELETE /trash/{itemType}/{itemId}` (CR-038, RULE-181)

Signed-in person (+ CSRF header). `itemType`: `thread`, `kb_item`, `document`, `note`, `task`, `meeting`, `report` (CR-044). The same as after 30 days, at once: the item with its files, recording and video; knowledge taken
from it stays. For those who can restore it (RULE-158). **Responses:** `204`. **Errors:** `404 NOT_FOUND` when the item is not in the Trash or not visible (nothing is deleted, EC-365);
`503 SERVICE_UNAVAILABLE` when the file storage does not answer (the item stays in the Trash, EC-366).

#### API-276 — Delete several items of the Trash for good — `POST /trash/delete` (CR-040, RULE-183)

Signed-in person (+ CSRF header), 120/min per session. **Request:** the same body as API-115: `items`* = 1–50 of `{type, id}`; a repeated item counts once. Each item is deleted on its own as
API-274. **Responses:** `200` `BulkDeleteResult`: `deleted` (count) and one result per item with `status` `deleted`, `not_found` (no longer in the Trash or not visible, EC-370) or `failed`
(the file storage did not answer, the item stays, EC-371). **Errors:** `400 VALIDATION_FAILED`. "Empty Trash" reads all items with API-106 and sends them here in groups of 20.

#### API-107 — Restore a KB item, document, note, task or meeting from Trash — `POST /trash/{itemType}/{itemId}/restore`

| Field | Value |
|---|---|
| Stories | US-012, US-022, US-060, US-061 (CR-009), US-067 |
| Requirements | FR-006, FR-020, FR-104 |
| Rules | RULE-064, RULE-017, RULE-075, RULE-077 (CR-009), RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body. Query `replace` (boolean, documents only, CR-009).  
**Validation & business rules:** Restores a KB item, document, note, task or meeting within 30 days; after that `410 GONE` (RULE-064). Threads are restored with API-039 (CR-005, DEV-32). CR-005 (DEV-20): a KB item scoped to agents that no longer has any agent comes back **shared** (a database trigger sets this whatever code restores it), because RULE-017 knows only shared or named agents; the owner can assign it again. CR-009: a knowledge file whose name is now held by a live knowledge file → `409 DOCUMENT_NAME_EXISTS` with `existingDocument`; with `replace=true` the live file (file only) moves to the Trash and this one is restored (RULE-077, EC-071). A chat attachment cannot be restored alone → `409 CONFLICT` (RULE-075). A KB item taken from a file comes back with the file's current access (RULE-076). CR-014: no change here; a file in the Trash never has the same content as a live knowledge file (one stored copy per content, `document_knowledge_sha256_uk`), so the identical-content cases of API-046 cannot occur on restore.  
**CR-012 (RULE-079):** also called by Undo right after a Move to Trash (API-050, API-055, API-077, API-082, API-092).  
**Responses:** `204` Restored. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `410 GONE`, `409 CONFLICT` and `409 DOCUMENT_NAME_EXISTS` (CR-009).  
**Side effects:** None.  

#### API-115 — Restore several Trash items in one action (CR-012) — `POST /trash/restore`

| Field | Value |
|---|---|
| Stories | US-068 |
| Requirements | FR-107, FR-006 |
| Rules | RULE-082, RULE-064, RULE-075, RULE-077 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (a repeat restores nothing more; restored items report `not_found`) |
| Rate limit | 30/min per session |

**Request:** JSON `BulkRestoreRequest`: `items`* = 1–50 of `{type, id}` with `type` in `thread`, `kb_item`, `document`, `note`, `task`, `meeting`; a repeated item counts once.  
**Validation & business rules:** CR-012 (RULE-082, D-8). Each item is restored in its **own transaction** by the same service as API-039 (threads, with their chat attachments) or API-107 (other types), so every restore rule applies and one failure does not stop the others. Per item `status`: `restored`; `not_found` (unknown, another account's, or no longer in the Trash); `gone` (past 30 days); `name_exists` (knowledge file whose name a live file holds: never replaced here, restore it alone with API-107 and choose Replace; `existingDocument` names the live file); `conflict` (a chat attachment alone). `200` whenever the request was valid, also when nothing could be restored. **To be built** after CR-012 is merged.  
**Responses:** `200` `BulkRestoreResult` (`restored` count and one result per item, in request order). **Errors:** `400 VALIDATION_FAILED` (0 or more than 50 items, unknown type), `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`.  
**Side effects:** As API-039 / API-107 for each restored item (agents use restored knowledge again from their next answer).


### 3.6 Usage and cost

#### API-024 — Dashboard: usage, quality and AI cost per agent and month — `GET /usage/summary`

| Field | Value |
|---|---|
| Stories | US-049, US-006, US-070 |
| Requirements | FR-052, FR-056, FR-105, FR-106 |
| Rules | RULE-054 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Counts only, no content (NFR-008). Month in the owner's time zone; default current month. CR-005 (DEV-90; owner decision OQ-14 b, 2026-11-27): days used = local dates with at least one owner message (web or Telegram), weeks start on Sunday; `kbItemsPromoted` = proposals accepted in the month; `percentOfBudget` rounded to 0.1; `searchCallsUsed` uses the search provider's (UTC) month. CR-005 (DEV-92; OQ-14 c): speech-to-text cost counts in `spentMicrosUsd` and in a USD budget; a token budget counts tokens only. Phase 06 (CR-005 §6.1 point 1, owner decision 2026-11-27): the response also carries what the Usage page shows: `audioSeconds` (speech-to-text audio of the month; the page shows minutes), `perModel` (`modelId`, `tokensIn`, `tokensOut`, `audioSeconds`, `spentMicrosUsd`) and `perDay` (local `date` in the owner's zone with the same figures; only dates with use, oldest first).  
**CR-012 (FR-105, FR-106, D-10, D-12):** optional query `agentId` (an agent of the account, else `400 VALIDATION_FAILED`) and `modelId` narrow `perDay` only (the per-day table and the daily chart); every other figure stays the month total. The chart is drawn by the page from `perDay` (days without use filled with zero); sorting the tables is done in the page (≤ 20 agents, a few models, ≤ 31 days), so no sort parameter is needed. **To be built.**  
**Responses:** `200` Summary. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-025 — Set the price table used to estimate AI cost — `PUT /usage/model-prices`

| Field | Value |
|---|---|
| Stories | US-006 |
| Requirements | FR-056 |
| Rules | RULE-054 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** JSON `ModelPriceTable`: `items`* (`*` = required).  
**Validation & business rules:** Replaces the owner's whole price table. Prices in USD micro-units per million tokens, and per audio minute for speech models; used only for estimates. Defaults are blank until the owner enters them or a provider reports cost (OpenRouter returns usage cost). CR-005 (DEV-91): an unknown connection, a model listed twice for the same connection or a negative price → `400 VALIDATION_FAILED` and nothing changes.  
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  


### 3.7 Agent configuration and instructions

#### API-026 — List agents (for the agent page and @mention autocomplete) — `GET /agents`

| Field | Value |
|---|---|
| Stories | US-007, US-009, US-014, US-066 |
| Requirements | FR-001, FR-003, FR-009, FR-103 |
| Rules | RULE-006, RULE-007 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** CR-023: returns only the agents of the account's plan, its extra agents and the chosen agents (`chosen`), never the names of others. ADR-044 §2.  
**CR-012 (FR-103):** every agent carries `colour` (a palette key, or null = automatic; chosen with API-114). The same field is on API-028, API-029 and API-027 responses. **To be built.**  
**Responses:** `200` Agents. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-027 — Create a new agent by configuration — `POST /agents`

| Field | Value |
|---|---|
| Stories | US-008 |
| Requirements | FR-002 |
| Rules | RULE-006, RULE-067 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**CR-023 (RULE-114), as built:** closed for customers: always `403 FORBIDDEN` with `rule = RULE-114`. Agents and their instructions belong to the platform. The text below describes the time before.  
**Request:** JSON `CreateAgentRequest`: `nameEn`*, `nameAr`*, `aliases`*, `roleEn`*, `roleAr`*, `instructions`*, `model`, `enabled` (`*` = required).  
**Validation & business rules:** English name, Arabic name and every alias must be unique across all agents, case-insensitively after normalisation (RULE-006). At most 20 enabled agents (RULE-067). The protected safety baseline is attached automatically (RULE-047).  
**Responses:** `201` Created and immediately mentionable. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `409 AGENT_NAME_TAKEN`, `422 AGENT_LIMIT_REACHED`, `422 INSTRUCTIONS_TOO_LONG`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** Creates agent, aliases and instruction version 1.  

#### API-028 — Get one agent — `GET /agents/{agentId}`

| Field | Value |
|---|---|
| Stories | US-009 |
| Requirements | FR-003 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Agent. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-029 — Edit names, aliases, role, model or enabled state — `PATCH /agents/{agentId}`

| Field | Value |
|---|---|
| Stories | US-009, US-010 |
| Requirements | FR-003, FR-004 |
| Rules | RULE-006, RULE-067, RULE-068 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateAgentRequest`: `nameEn`, `nameAr`, `aliases`, `roleEn`, `roleAr`, `model`, `enabled` (`*` = required).  
**Validation & business rules:** Disabling pauses the agent's active scheduled tasks (`pausedReason = agent_disabled`); re-enabling does not resume them (RULE-068). CR-023: the first switching on is the customer's final choice: it needs an agent of the plan (else `404 NOT_FOUND`) and a free place (else `422 AGENT_LIMIT_REACHED`). A chosen agent can be switched off and on, but keeps its place. ADR-044 §2.  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 AGENT_NAME_TAKEN`, `422 AGENT_LIMIT_REACHED`, `422 COORDINATOR_CANNOT_BE_DISABLED`.  
**Side effects:** May pause scheduled tasks and cancel their pending jobs.  

#### API-030 — Delete a custom agent (built-in agents cannot be deleted) — `DELETE /agents/{agentId}`

| Field | Value |
|---|---|
| Stories | US-009, US-067 |
| Requirements | FR-003, FR-104 |
| Rules | RULE-067, RULE-017, RULE-064, RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**CR-023 (RULE-114), as built:** closed for customers: always `403 FORBIDDEN` with `rule = RULE-114`. Agents and their instructions belong to the platform. The text below describes the time before.  
**Request:** Optional JSON `DeleteAgentRequest`: `kbItems` = `"trash"` (default; also when there is no body) or `{"transferTo": "<agentId>"}` (CR-005, DEV-23).  
**Validation & business rules:** Deletes a custom agent; its messages are kept and its scheduled tasks are deleted. CR-005 (DEV-20, DEV-23; owner decision OQ-5, 2026-11-22): live KB items that only this agent can see are either moved to the Trash (`kbItems: "trash"`, the default, also with no body; RULE-064) or transferred to another agent of the account (`kbItems: {transferTo: <agentId>}`, built-in or custom, enabled or disabled), where they stay private to that agent. They never become shared at delete time. Items also assigned to other agents stay live for those agents. A transfer target that is the agent itself, does not exist or belongs to another account → `422 KB_TRANSFER_TARGET_INVALID` and nothing changes; a malformed body → `400 VALIDATION_FAILED`. Everything happens in one transaction with the activity-log entry `agent_deleted` (metadata `{kbItems, choice}`).  
**CR-012 (RULE-079, ADR-021):** the web app sends this request only when the 6-second Undo is over, the toast is closed or the page is left (`keepalive`); Undo means the request is never sent. No server change.  
**Responses:** `204` Deleted. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 BUILTIN_AGENT_NOT_DELETABLE`, `400 VALIDATION_FAILED`, `422 KB_TRANSFER_TARGET_INVALID`.  
**Side effects:** One transaction: deletes the agent and its scheduled tasks (queued runs cancelled); live KB items only it could see go to the Trash or to the chosen agent (private to it); writes `activity_log` (`agent_deleted`, metadata `{kbItems, choice}`).  

#### API-114 — Choose an agent's colour or go back to automatic (CR-012) — `PUT /agents/{agentId}/colour`

| Field | Value |
|---|---|
| Stories | US-066 |
| Requirements | FR-103 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same value, same result) |
| Rate limit | 120/min per session |

**Request:** JSON `AgentColourRequest`: `colour`* = `violet`, `amber`, `pink`, `rose`, `cyan`, `teal`, `lime`, `blue` or null (automatic).  
**Validation & business rules:** CR-012 D-3: built-in and custom agents, enabled or disabled; two agents may share a colour; any other value → `400 VALIDATION_FAILED`. A display preference only: no instruction version, routing, scheduled task or activity-log entry. Kept apart from API-029 so a colour change never touches the agent's configuration (and API-029's request schema stays as built). **To be built** after CR-012 is merged.  
**Responses:** `200` Agent (with `colour`). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`.  
**Side effects:** None besides `agent.colour`.

#### API-031 — List instruction versions (newest first) — `GET /agents/{agentId}/instruction-versions`

| Field | Value |
|---|---|
| Stories | US-047 |
| Requirements | FR-050 |
| Rules | RULE-047 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**CR-023 (RULE-114), as built:** closed for customers: always `403 FORBIDDEN` with `rule = RULE-114`. Agents and their instructions belong to the platform. The text below describes the time before.  
**Request:** No body.  
**Responses:** `200` Versions. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-032 — Save edited instructions as a new version — `POST /agents/{agentId}/instruction-versions`

| Field | Value |
|---|---|
| Stories | US-047 |
| Requirements | FR-050 |
| Rules | RULE-047, RULE-058 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**CR-023 (RULE-114), as built:** closed for customers: always `403 FORBIDDEN` with `rule = RULE-114`. Agents and their instructions belong to the platform. The text below describes the time before.  
**Request:** JSON `CreateInstructionVersionRequest`: `text`* (`*` = required).  
**Validation & business rules:** ≤ 8,000 characters. The safety baseline (disclaimers, no securities advice, untrusted-content and mention rules) is not part of this text and cannot be removed (RULE-047).  
**Responses:** `201` New current version. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 INSTRUCTIONS_TOO_LONG`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** None.  

#### API-033 — Restore an earlier version (creates a new version with its text) — `POST /agents/{agentId}/instruction-versions/{versionId}/restore`

| Field | Value |
|---|---|
| Stories | US-047 |
| Requirements | FR-050 |
| Rules | RULE-047 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**CR-023 (RULE-114), as built:** closed for customers: always `403 FORBIDDEN` with `rule = RULE-114`. Agents and their instructions belong to the platform. The text below describes the time before.  
**Request:** No body.  
**Responses:** `201` Restored as new version. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  


### 3.8 Threads, messages, routing, live replies

#### API-034 — List or search threads — `GET /threads`

| Field | Value |
|---|---|
| Stories | US-011, US-012, US-069, US-182 |
| Requirements | FR-005, FR-006, FR-108 |
| Rules | RULE-008, RULE-080 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** `q` searches titles and message content (full-text, Arabic + English).  
**CR-012 (RULE-080, D-9):** without `q`, the first page of `active` or `archived` starts with every pinned thread of that status (at most 10), most recently pinned first, then the others by last activity; `nextCursor` continues the unpinned part. With `q` the order is unchanged; pinned threads carry `pinned: true` and `pinnedAt`. **To be built.**  
**CR-042 (RULE-187, RULE-188):** every thread has `agents`, all agents that answered in it (`agentId` null: deleted agents, EC-376). `page` gives a numbered page with `paging`, also for search results; the pinned threads are on page 1 only, in addition to its `limit`, and count in `total`.  
**Responses:** `200` Page of threads. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-035 — Create an empty thread — `POST /threads`

| Field | Value |
|---|---|
| Stories | US-011 |
| Requirements | FR-005 |
| Rules | RULE-008 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `CreateThreadRequest`: `title` (`*` = required).  
**Validation & business rules:** Without a title, the thread is auto-titled from its first message (≤ 80 chars, light model or first words).  
**Responses:** `201` Created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** None.  

#### API-036 — Get a thread — `GET /threads/{threadId}`

| Field | Value |
|---|---|
| Stories | US-011 |
| Requirements | FR-005 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Thread. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-037 — Rename, archive/unarchive or pin a thread — `PATCH /threads/{threadId}`

| Field | Value |
|---|---|
| Stories | US-011, US-024, US-069 |
| Requirements | FR-005, FR-022, FR-108 |
| Rules | RULE-008, RULE-018, RULE-080 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateThreadRequest`: `title`, `status`, `pinned` (`*` = required).  
**Validation & business rules:** Pinned threads are excluded from retention purge (RULE-018 exception).  
**CR-012 (RULE-080, D-9):** pinning sets `pinnedAt` (unchanged when already pinned), unpinning clears it; at most 10 pinned threads not in the Trash → otherwise `422 PIN_LIMIT_REACHED` (also when two pins arrive at the same moment, EC-084; enforced by a database trigger); a thread in the Trash cannot be pinned (`404 NOT_FOUND`); archiving keeps the pin. The chat list gets a Pin / Unpin action. **To be built.**  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 PIN_LIMIT_REACHED` (CR-012).  
**Side effects:** None.  

#### API-038 — Move a thread to Trash (restorable for 30 days) — `DELETE /threads/{threadId}`

| Field | Value |
|---|---|
| Stories | US-012, US-067 |
| Requirements | FR-006, FR-104 |
| Rules | RULE-008, RULE-064, RULE-079, RULE-080 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** KB items accepted from the thread are kept (EC-035). CR-009 (RULE-075, EC-066): the thread's chat attachments move to the Trash with it in the same transaction; when the thread is purged their rows, extracted text and stored objects are deleted.  
**CR-012:** moving a pinned thread to the Trash removes its pin (RULE-080); the toast offers Undo for 6 s, which calls API-039 (RULE-079, ADR-021).  
**Responses:** `204` Moved to Trash. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** Sets `trashed_at`, `purge_at = now + 30 days`; running replies stop; the nightly maintenance job purges it after 30 days (CR-005, DEV-39, DEV-48).  

#### API-039 — Restore a thread from Trash — `POST /threads/{threadId}/restore`

| Field | Value |
|---|---|
| Stories | US-012, US-061 (CR-009), US-067 |
| Requirements | FR-006, FR-104 |
| Rules | RULE-008, RULE-075 (CR-009), RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** CR-009 (RULE-075, EC-066): the thread's chat attachments come back with it.  
**CR-012 (RULE-079):** also called by Undo right after API-038; the thread comes back unpinned and a reply stopped by the move is not resumed (EC-083).  
**Responses:** `200` Restored. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `410 GONE`.  
**Side effects:** None.  

#### API-040 — List messages of a thread (newest first, cursor pagination) — `GET /threads/{threadId}/messages`

| Field | Value |
|---|---|
| Stories | US-013, US-023, US-053 |
| Requirements | FR-008, FR-021, FR-060 |
| Rules | RULE-007, RULE-014 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Page of messages with citations and KB items used. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-041 — Send an owner message; routes to mentioned agents and starts their replies — `POST /threads/{threadId}/messages`

| Field | Value |
|---|---|
| Stories | US-013, US-014, US-015, US-016, US-017, US-019, US-020, US-023, US-051, US-053, US-054, US-028, US-021 |
| Requirements | FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-015, FR-017, FR-018, FR-019, FR-021, FR-058, FR-060, FR-061, FR-062, FR-068 |
| Rules | RULE-001, RULE-002, RULE-003, RULE-004, RULE-005, RULE-006, RULE-009, RULE-013, RULE-014, RULE-015, RULE-017, RULE-069, RULE-055, RULE-058, RULE-059, RULE-060, RULE-070 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 30/min per session |

**Request:** JSON `SendMessageRequest`: `content`*, `agentIds`, `documentIds`, `discuss`, `confirmToken` (`*` = required).  
**Validation & business rules:** Validation: ≥ 1 non-space character besides mentions, ≤ 20,000 characters (RULE-009); ≤ 10 `documentIds` (RULE-011). Routing: mentions are parsed case-insensitively against names and aliases (RULE-006); unknown/disabled mentions cause no AI call and are returned in `notices` with ≤ 3 suggestions (RULE-005); each agent replies once. No mention → previous addressees of the thread; new thread with no mention and no `agentIds` → `422 ROUTING_PICKER_REQUIRED`, nothing stored, 0 AI calls (RULE-002). More than 4 addressees or `@team` without a valid `confirmToken` → `409 CONFIRMATION_REQUIRED` with a `confirmToken` (valid 5 min) and the agent list; nothing is sent (RULE-003). `discuss: true` with ≥ 2 addressees runs ≤ 2 review rounds plus a consolidated answer by the first-mentioned agent (RULE-004). If replies are still running, the message is queued and processed after them (EC-007). CR-005 (DEV-29): `409 CONFIRMATION_REQUIRED` also carries `count`; `422 NO_VALID_ADDRESSEE` carries `notices`; `422 MESSAGE_TOO_LONG` carries `maxLength` and `length` (code points). Picker `agentIds` naming an unknown agent → `404 NOT_FOUND`; naming only disabled agents → `422 NO_VALID_ADDRESSEE`. CR-005 (DEV-27; owner decision OQ-6): `discuss: true` runs round 1, one review round (round 2) and the consolidated answer by the first-mentioned agent (round 3). CR-005 (DEV-24, DEV-46, DEV-47): the turn runs as `chat.run_thread` jobs started at once after the response (one running turn per thread). CR-005 (DEV-28): a reply that fails is stored on the agent's own message with status `failed` (or `incomplete`) and `systemCode`, so Retry (API-043) acts on that message. CR-009 (RULE-074): every `documentIds` entry must be a chat attachment of this thread (`purpose = context`, same `threadId`), else `400 VALIDATION_FAILED`; knowledge files are never attached. After the reply, when the owner's text repeats or contradicts a KB item the replying agent may use, a knowledge card is added to that reply (`Message.knowledgeQuestions`: one line per repeat or contradiction, up to 5, decided one by one; further ones counted in `moreKnowledgeQuestions` and left on the Suggestions tab; RULE-078, decision D-8). CR-010 (DEV-111, DEV-112, DEV-114): the statements are found after the reply by job `kb.chat_check`, once per turn; when the check cannot run it is retried once after 30 s. No question when the check cannot run (EC-079), about another agent's private items (RULE-017) or about file text (RULE-069).  
**Responses:** `202` Message stored; replies start and stream over Realtime. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 MESSAGE_EMPTY`, `422 MESSAGE_TOO_LONG`, `422 ROUTING_PICKER_REQUIRED`, `422 NO_VALID_ADDRESSEE`, `409 CONFIRMATION_REQUIRED`, `422 TOO_MANY_FILES`, `409 NO_AI_CONNECTION`, `428 TRANSFER_NOTICE_REQUIRED`, `409 IDEMPOTENCY_KEY_REUSED`, `429 RATE_LIMITED`.  
**Side effects:** Creates `message` (owner) and `chat_turn`; enqueues a `chat.run_thread` job and starts it at once after the response (`after()`); a long turn hands over to a follow-up job in a new invocation after ~200 s, skipping replies it already has (CR-005, DEV-24, DEV-46, DEV-47); replies stream on Realtime channel `thread:{threadId}`.  
**Sequence diagram:** [api-sequence-diagrams.md#chat-mention-routing](api-sequence-diagrams.md#chat-mention-routing)

#### API-042 — Stop replies in progress (single reply or discussion) — `POST /threads/{threadId}/turns/{turnId}/stop`

| Field | Value |
|---|---|
| Stories | US-013, US-017 |
| Requirements | FR-008, FR-012 |
| Rules | RULE-004 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Partial text is kept and marked `stopped`. Queued owner messages then run.  
**Responses:** `202` Stop requested. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 TURN_NOT_RUNNING`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#discuss-round](api-sequence-diagrams.md#discuss-round)

#### API-043 — Retry an incomplete or failed agent reply — `POST /messages/{messageId}/retry`

| Field | Value |
|---|---|
| Stories | US-004 |
| Requirements | FR-055 |
| Rules | RULE-052 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Allowed only for agent messages with status `incomplete` or `failed`.  
**Responses:** `202` Retry started. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#ai-provider-failure-backup](api-sequence-diagrams.md#ai-provider-failure-backup)

#### API-044 — Get a short-lived, read-only token for live reply streaming — `POST /realtime/token`

| Field | Value |
|---|---|
| Stories | US-013 |
| Requirements | FR-008 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 30/min per session |

**Request:** No body.  
**Validation & business rules:** CR-005 (DEV-26): an HS256 JWT signed with the project's JWT secret, valid 10 minutes, `sub` = owner, `role` = `msq_realtime`. That role has no grants on any application table, so the token cannot read or write data through the Data API; a Realtime policy lets it only read Broadcast messages on `thread:<own thread>` and `notifications:<own account>`. The browser refreshes it every 8 minutes.  
**Responses:** `200` Token (10 minutes) scoped to the owner's channels. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#chat-mention-routing](api-sequence-diagrams.md#chat-mention-routing)


### 3.9 Ratings and corrections

#### API-045 — Rate an answer Good or Needs correction (with optional correction) — `PUT /messages/{messageId}/rating`

| Field | Value |
|---|---|
| Stories | US-048 |
| Requirements | FR-051 |
| Rules | RULE-048, RULE-016 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** JSON `RatingRequest`: `rating`*, `correction`, `target`, `scope` (`*` = required).  
**Validation & business rules:** Only agent messages can be rated. A correction creates a `kb_item` or `instruction_change` proposal that takes effect only after the owner accepts it (RULE-048).  
**Responses:** `200` Rating stored; correction becomes a proposal. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** Creates `answer_rating`; may create `proposal`.  


### 3.10 Uploads

#### API-046 — Validate a file and get a signed upload URL (or reuse an identical file) — `POST /documents/upload-url`

| Field | Value |
|---|---|
| Stories | US-019, US-046, US-058, US-060, US-061 (CR-009) |
| Requirements | FR-014, FR-016, FR-049 |
| Rules | RULE-011, RULE-012, RULE-073, RULE-074, RULE-076, RULE-077 (CR-009) |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 30/min per session |

**Request:** JSON `UploadUrlRequest`: `filename`*, `mimeType`*, `sizeBytes`*, `sha256`*, `purpose`*, `threadId` (CR-009), `replaceDocumentId` (CR-009), `access` (CR-009) (`*` = required).  
**Validation & business rules:** Types: PDF, DOCX, XLSX, PPTX, TXT, MD, CSV, PNG, JPG; ≤ 25 MB (RULE-011). Same `sha256` already stored → existing document returned, no upload (EC-023); **CR-014:** for `purpose = knowledge` the name check below runs **first**, so this reuse happens only when the name is free or after Replace. The first upload ever needs the transfer notice acknowledged (RULE-012). CR-009: `purpose = context` is a **chat attachment** and needs `threadId` (any name; an identical file is reused only within that thread, EC-067). `purpose = knowledge` is a **knowledge file** with `access` (default all agents, RULE-076). There is no stored-only upload. If a live knowledge file already has the name (NFC, trimmed, case-insensitive) → `409 DOCUMENT_NAME_EXISTS` with `existingDocument` and nothing is created (EC-068), unless `replaceDocumentId` names that file (RULE-077). **CR-014 (DEF-032):** this `409` is also returned when the bytes are identical to the file holding the name (EC-087). With `replaceDocumentId`, identical content is answered at once with `200`, `duplicate: true`, `upload: null` and no new row, object or job: (a) identical to the file being replaced → that document, renamed to the sent `filename` if the spelling differs (EC-087); (b) identical to another live knowledge file → that file, nothing changed (EC-088; the client sees `document.id` ≠ `replaceDocumentId`); (c) identical to a knowledge file in the Trash → that file restored under the sent `filename`, the replaced file (file only) to the Trash and its items relinked, as API-107 with `replace=true` (EC-089). An unfinished upload of the same bytes (`awaiting_upload`, `failed`) is reopened, not a name clash. The check runs under a per-account lock, so of two simultaneous uploads exactly one gets the name (EC-072). Files in the Trash hold no name.  
**Responses:** `200` Identical file already stored; reused (CR-014: also a Replace with identical content, completed at once); `201` Upload slot created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `422 FILE_TOO_LARGE`, `422 FILE_TYPE_NOT_ALLOWED`, `428 TRANSFER_NOTICE_REQUIRED`, `409 IDEMPOTENCY_KEY_REUSED`, `409 DOCUMENT_NAME_EXISTS` (CR-009).  
**Side effects:** Creates `document` with status `awaiting_upload`; presigned PUT URL valid 10 minutes. CR-009: a replacement is recorded as pending; when the new file is `ready` or `no_text`, a `document.replace` job moves the old **file only** to the Trash and re-links its KB items and pending proposals to the new file with the same access; sections then go through `kb.from_document` (unchanged sections skipped, changed and new ones checked, EC-078). Rejected, failed or not uploaded within 1 hour → the old file is unchanged (EC-069).  
**Sequence diagram:** [api-sequence-diagrams.md#document-upload-kb-indexing](api-sequence-diagrams.md#document-upload-kb-indexing)

#### API-047 — Confirm the upload finished; starts checks and text extraction — `POST /documents/{documentId}/complete`

| Field | Value |
|---|---|
| Stories | US-019, US-046 |
| Requirements | FR-014, FR-049 |
| Rules | RULE-011, RULE-073 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Server re-checks size, type (magic bytes) and SHA-256. Corrupt or password-protected files → status `rejected` with reason (EC-021). No extractable text → status `no_text` and the owner is told before use (EC-022). PNG/JPG text is extracted only if the connected chat model can read images; otherwise the image is stored with status `no_text` and `noTextReason = MODEL_CANNOT_READ_IMAGES`, and agents never claim to have read it (RULE-073, EC-062, CR-003).  
**Responses:** `202` Processing. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`.  
**Side effects:** Enqueues a `document.extract` job and starts it at once after the response (CR-005, DEV-36, DEV-47).  
**Sequence diagram:** [api-sequence-diagrams.md#document-upload-kb-indexing](api-sequence-diagrams.md#document-upload-kb-indexing)

#### API-048 — Get document status and metadata — `GET /documents/{documentId}`

| Field | Value |
|---|---|
| Stories | US-019 |
| Requirements | FR-014, FR-015 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Document. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-049 — List documents — `GET /documents`

| Field | Value |
|---|---|
| Stories | US-019, US-046, US-058 (CR-009) |
| Requirements | FR-014, FR-049 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** Query `purpose` (`knowledge` default, or `context`), `threadId` (required with `context`), `cursor`, `limit` (CR-009).  
**Validation & business rules:** CR-009 (FR-095): the Files tab of the Knowledge page lists knowledge files with their access and number of items; chat attachments are listed only per thread.  
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Page of documents. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-050 — Move a document to Trash; stops agent use immediately — `DELETE /documents/{documentId}`

| Field | Value |
|---|---|
| Stories | US-019, US-058, US-061 (CR-009), US-067 |
| Requirements | FR-014, FR-104 |
| Rules | RULE-064, RULE-075 (CR-009), RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** CR-009 (RULE-064, EC-073): a knowledge file moves to the Trash **alone**; the KB items taken from it stay in use; after 30 days the file row, text and object are deleted and the items stay (`sourceDocumentId` becomes null). A chat attachment cannot be deleted alone (RULE-075) → `409 CONFLICT`.  
**CR-012 (RULE-079):** the toast offers Undo for 6 s, which calls API-107; a name taken meanwhile gives the usual Replace or Cancel (EC-080).  
**Responses:** `204` Moved to Trash. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT` (CR-009).  
**Side effects:** None.  


#### API-110 — Which agents may use a knowledge file (CR-009) — `GET /documents/{documentId}/access`

| Field | Value |
|---|---|
| Stories | US-059 |
| Requirements | FR-096 |
| Rules | RULE-076 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** CR-009 (built, PR #43). Knowledge files only (a chat attachment → `404 NOT_FOUND`); works for a file in the Trash.  
**Responses:** `200` `KnowledgeAccess` (`scope`, `agentIds`). **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-111 — Change which agents may use a knowledge file and every item taken from it (CR-009) — `PUT /documents/{documentId}/access`

| Field | Value |
|---|---|
| Stories | US-059 |
| Requirements | FR-096, FR-020 |
| Rules | RULE-076, RULE-017, RULE-067 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** JSON `KnowledgeAccess`: `scope`* (`shared` \| `agents`), `agentIds` (1–20, required with `agents`) (`*` = required).  
**Validation & business rules:** CR-009 (built, PR #43). In one transaction sets the file's access and the scope and agents of every KB item taken from the file (live or in the Trash) and of its pending proposals (RULE-076); agents see it from their next answer. A change while the file is still being added applies to the items still to come (EC-074). Unknown or deleted agents, or `agents` with none → `400 VALIDATION_FAILED`.  
**Responses:** `200` `KnowledgeAccessResult` (`access`, `kbItemsUpdated`, `proposalsUpdated`). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** Activity log entry; no AI call.  
**Sequence diagram:** [api-sequence-diagrams.md#knowledge-file-access-change-cr-009](api-sequence-diagrams.md#knowledge-file-access-change-cr-009)

### 3.11 Knowledge Base and proposals

#### API-051 — List or search KB items — `GET /kb/items`

| Field | Value |
|---|---|
| Stories | US-022 |
| Requirements | FR-020, FR-024 |
| Rules | RULE-017, RULE-019 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Search (full text in simple/English/Arabic plus substring), scope and stale filters (RULE-017, RULE-019). CR-005 (DEV-42): `agentId` returns the items assigned to that agent; shared items have their own filter (`scope=shared`).  
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**CR-045 (RULE-197):** `documentId` gives only the items taken from that knowledge file.  
**Responses:** `200` Page of KB items. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-052 — Add a KB item manually (duplicate/conflict check first) — `POST /kb/items`

| Field | Value |
|---|---|
| Stories | US-022, US-025 |
| Requirements | FR-020, FR-023 |
| Rules | RULE-016, RULE-017, RULE-019, RULE-020 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `CreateKbItemRequest`: `title`, `body`*, `scope`*, `agentIds`, `validUntil`, `sourceRef`, `resolution` (`*` = required).  
**Validation & business rules:** If a possible duplicate or a conflict exists in the same scope, nothing is stored and `409 KB_DUPLICATE_OR_CONFLICT` lists candidates; the owner resends with `resolution` (`keep_both`, `replace` + `replaceItemId`, or `discard`) (RULE-020). CR-005 (DEV-34): `discard` answers `204` with no body. CR-005 (DEV-35): the database refuses any `kb_item` insert outside an owner action (RULE-016).  
**Responses:** `201` Stored; `204` when `resolution.action = discard` (nothing stored, DEV-34). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `409 KB_DUPLICATE_OR_CONFLICT`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** May trash the replaced item; computes search vectors; enqueues embedding job if semantic search is on.  
**Sequence diagram:** [api-sequence-diagrams.md#document-upload-kb-indexing](api-sequence-diagrams.md#document-upload-kb-indexing)

#### API-053 — Get a KB item — `GET /kb/items/{kbItemId}`

| Field | Value |
|---|---|
| Stories | US-022 |
| Requirements | FR-020 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` KB item. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-054 — Edit a KB item (text, scope, valid-until) — `PATCH /kb/items/{kbItemId}`

| Field | Value |
|---|---|
| Stories | US-022 |
| Requirements | FR-020, FR-024 |
| Rules | RULE-017, RULE-019, RULE-076 (CR-009) |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateKbItemRequest`: `title`, `body`, `scope`, `agentIds`, `validUntil` (`*` = required).  
**Validation & business rules:** CR-009 (RULE-076, decision D-5): for an item taken from a knowledge file, `scope` and `agentIds` follow the file and are changed with API-111; sending them → `409 CONFLICT`. Text and valid-until stay editable.  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT` (CR-009).  
**Side effects:** None.  

#### API-055 — Move a KB item to Trash; agents stop using it immediately — `DELETE /kb/items/{kbItemId}`

| Field | Value |
|---|---|
| Stories | US-022, US-067 |
| Requirements | FR-020, FR-104 |
| Rules | RULE-064, RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**CR-012 (RULE-079):** the toast offers Undo for 6 s, which calls API-107.  
**Responses:** `204` Moved to Trash. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-056 — Turn an uploaded knowledge document into KB items — `POST /kb/items/from-document`

| Field | Value |
|---|---|
| Stories | US-046, US-019 |
| Requirements | FR-049, FR-015 |
| Rules | RULE-016, RULE-017, RULE-020 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `KbFromDocumentRequest`: `documentId`*, `scope` (ignored since CR-009), `agentIds`, `validUntil` (`*` = required).  
**Validation & business rules:** The document must be `ready`. Sections become KB items with the given scope; sections flagged duplicate/conflict become proposals waiting for the owner's choice (RULE-020). CR-009 (FR-049, RULE-074): this now runs by itself when a knowledge file is ready; the call stays for files the migration marked "not added to knowledge yet" (decision D-1) and for retries. The file's access applies (RULE-076); `scope` and `agentIds` are ignored. A chat attachment → `409 CONFLICT`. Sections whose text is already an item from the same file are skipped (RULE-020, DEV-103).  
**Responses:** `202` Indexing started. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** Enqueues a `kb.from_document` job (its id is the returned `jobId`) and starts it at once (CR-005, DEV-36, DEV-47).  
**Sequence diagram:** [api-sequence-diagrams.md#document-upload-kb-indexing](api-sequence-diagrams.md#document-upload-kb-indexing)

#### API-057 — Proposals inbox (from daily reports and corrections) — `GET /kb/proposals`

| Field | Value |
|---|---|
| Stories | US-027, US-048 |
| Requirements | FR-026, FR-051 |
| Rules | RULE-024, RULE-072 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Decided proposals are deleted 90 days after the decision; KB items created from them stay (RULE-072, EC-063, CR-003). CR-009 (FR-095): this is the **Suggestions** tab of the Knowledge page; it also lists knowledge-file sections (`origin = upload`) and unanswered in-chat questions (`origin = chat`, RULE-078, EC-076).  
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Page of proposals. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-058 — Accept (optionally edited) or reject a proposal; first decision wins — `POST /kb/proposals/{proposalId}/decision`

| Field | Value |
|---|---|
| Stories | US-027, US-048, US-025 |
| Requirements | FR-026, FR-051, FR-023 |
| Rules | RULE-016, RULE-020, RULE-024, RULE-025, RULE-048 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `ProposalDecisionRequest`: `decision`*, `editedText`, `scope`, `agentIds`, `conflictResolution` (`*` = required).  
**Validation & business rules:** Implemented as a conditional update `WHERE status = 'pending'`; if 0 rows change → `409 PROPOSAL_ALREADY_DECIDED` (RULE-025, EC-045). Conflict-flagged proposals need `conflictResolution` (RULE-020). CR-005 (DEV-40; owner decision OQ-8, 2026-11-23): accepting an `instruction_change` proposal adds the correction (or the owner's edited text) to the end of the agent's current instructions under "Correction from the owner:" as a new instruction version; if the result is over 8,000 characters → `422 INSTRUCTIONS_TOO_LONG` and the proposal stays pending. CR-009: a proposal from a knowledge file keeps the file's access and `sourceDocumentId` on the created item (RULE-076); an in-chat question decided here has the same effect as API-112.  
**Responses:** `200` Decided. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 PROPOSAL_ALREADY_DECIDED`, `410 PROPOSAL_EXPIRED`, `409 KB_DUPLICATE_OR_CONFLICT`, `422 INSTRUCTIONS_TOO_LONG`.  
**Side effects:** Accept creates a `kb_item` (or a new instruction version for `instruction_change`).  
**Sequence diagram:** [api-sequence-diagrams.md#kb-proposal-decision](api-sequence-diagrams.md#kb-proposal-decision)

#### API-112 — Answer an agent's in-chat knowledge question (CR-009) — `POST /kb/proposals/{proposalId}/answer`

| Field | Value |
|---|---|
| Stories | US-062 |
| Requirements | FR-099, FR-023 |
| Rules | RULE-078, RULE-016, RULE-020, RULE-024, RULE-025 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `KnowledgeAnswerRequest`: `choice`* (`keep_old` \| `use_new` \| `keep_both`) (`*` = required).  
**Validation & business rules:** CR-009 (built, PR #44). Only proposals with `origin = chat` (others → `409 CONFLICT`; use API-058). `keep_old`: nothing stored, proposal rejected. `use_new`: the new statement is stored with the access of the compared item and that item moves to the Trash. `keep_both`: the new statement is stored beside the old item. Conditional update `WHERE status = 'pending'`: already decided on any channel → `409 PROPOSAL_ALREADY_DECIDED` (RULE-025, EC-077); after 7 days → `410 PROPOSAL_EXPIRED` (RULE-024, EC-076). Telegram buttons call the same service with `decidedVia = telegram`.  
**Responses:** `200` `Proposal` (with `choice`). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 PROPOSAL_ALREADY_DECIDED`, `409 CONFLICT`, `410 PROPOSAL_EXPIRED`.  
**Side effects:** Creates a `kb_item` (`sourceType = chat`) for `use_new` / `keep_both`; for `use_new` the old item moves to the Trash; the chat card and any Telegram buttons are updated.  
**Sequence diagram:** [api-sequence-diagrams.md#in-chat-knowledge-question-cr-009](api-sequence-diagrams.md#in-chat-knowledge-question-cr-009)

#### API-059 — Accept all or reject all pending proposals (e.g. of one daily report) — `POST /kb/proposals/bulk-decision`

| Field | Value |
|---|---|
| Stories | US-027 |
| Requirements | FR-026 |
| Rules | RULE-025 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `ProposalBulkDecisionRequest`: `decision`*, `dailyReportId`, `proposalIds` (`*` = required).  
**Validation & business rules:** Conflict-flagged proposals are not auto-accepted; they are returned in `needsResolution`.  
**Responses:** `200` Result per proposal. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#kb-proposal-decision](api-sequence-diagrams.md#kb-proposal-decision)


### 3.12 Daily reports

#### API-060 — List daily reports — `GET /daily-reports`

| Field | Value |
|---|---|
| Stories | US-026 |
| Requirements | FR-025 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Newest first. CR-005 (DEV-71): `status` (`sent` / `partially_sent`) and `deliveredChannels` are read from the deliveries of the report's notification.  
**CR-044 (RULE-193):** numbered pages as in API-049 (`page`, `paging`). Each report has `conversations` (how many it is about); in the list also `waiting` (suggestions that wait for a decision). Reports in the Trash are not listed, and API-061 answers `404` for them (EC-391).  
**Responses:** `200` Page of reports. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-282 — Export daily reports as one PDF — `GET /daily-reports/export?ids=` (CR-044, RULE-194)

Signed-in person, 20/min per person. `ids`*: 1–31 report ids with commas between them. The file has the reports from the oldest to the newest, each on a new page, in the language they were written in; it is made at once and
not stored. **Responses:** `200` `application/pdf`, as `daily-report-<day>.pdf` or `daily-reports.pdf`; the header `X-Missing-Reports` says how many of the ids are not there any more (EC-392). **Errors:**
`400 VALIDATION_FAILED`, `404 NOT_FOUND` when none of them is there.

#### API-283 — Move daily reports to the Trash — `POST /daily-reports/trash` (CR-044, RULE-195)

Signed-in person (+ CSRF header), 120/min per session. **Request:** `ids`*, 1–50 report ids. **Responses:** `200` `{trashed}`, the ids that were moved now; others are left as they are (EC-392). **Errors:**
`400 VALIDATION_FAILED`, `404 NOT_FOUND` when none was moved. They come back with API-107 or API-115. API-274 and API-276 delete the text at once; the emptied row keeps only the day and the period until a later report exists,
so that the next report does not repeat them (EC-390). Suggestions of the report stay.

#### API-061 — Get one daily report with its proposals — `GET /daily-reports/{reportId}`

| Field | Value |
|---|---|
| Stories | US-026, US-027 |
| Requirements | FR-025, FR-026 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Report. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-062 — Produce and send today's report on demand (does not move the schedule) — `POST /daily-reports/send-now`

| Field | Value |
|---|---|
| Stories | US-026 |
| Requirements | FR-025 |
| Rules | RULE-021, RULE-023 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 5/hour per session |

**Request:** No body.  
**Validation & business rules:** An on-demand report is stored with `kind = on_demand` and never counts as the scheduled report of the day (RULE-021). CR-005 (DEV-67; owner decision OQ-11 b, 2026-11-26): with nothing to report it stores a one-line "Nothing to report since …" report (the scheduled report still follows RULE-023). It never moves the schedule.  
**Responses:** `202` Report job started. **Errors:** `401 UNAUTHENTICATED`, `409 IDEMPOTENCY_KEY_REUSED`, `429 RATE_LIMITED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#daily-report](api-sequence-diagrams.md#daily-report)


### 3.13 Scheduled tracking tasks

#### API-063 — List tracking tasks — `GET /scheduled-tasks`

| Field | Value |
|---|---|
| Stories | US-028 |
| Requirements | FR-028 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Tasks. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-064 — Create a tracking task (from settings or after confirming an agent's proposal in chat) — `POST /scheduled-tasks`

| Field | Value |
|---|---|
| Stories | US-028, US-030 |
| Requirements | FR-028, FR-030 |
| Rules | RULE-026, RULE-027, RULE-032, RULE-069 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `CreateScheduledTaskRequest`: `agentId`*, `topic`*, `frequency`*, `localTime`*, `weekdays`, `monthDay`, `channels`*, `sourceMessageId` (`*` = required).  
**Validation & business rules:** ≤ 20 active tasks (RULE-026); monthly day 1–28; weekly needs ≥ 1 weekday; agent must be enabled. CR-005 (DEV-72): `monthDay` 29–31 → `422 SCHEDULE_INVALID` with a field error (TC-094); weekly without weekdays → `422 SCHEDULE_INVALID`; an unknown `agentId` → `400 VALIDATION_FAILED`. CR-005 (DEV-75): in chat, the composer recognises "@agent track …" / «تابع …» with a deterministic parser and shows a confirmation card (no time written → 08:00 proposed with a warning; no frequency → daily); the task is created only through this endpoint after the owner confirms (RULE-032); no model tool creates tasks (RULE-069), so `sourceMessageId` is not set by the web app.  
**Responses:** `201` Created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `422 TASK_LIMIT_REACHED`, `422 SCHEDULE_INVALID`, `422 AGENT_DISABLED`, `422 CHANNEL_NOT_LINKED`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** Computes `next_run_at` from local time + owner zone; the tick creates a `scheduled_task.run` job when `next_run_at` is reached, then moves `next_run_at` on (CR-005, DEV-65).  
**Sequence diagram:** [api-sequence-diagrams.md#scheduled-task-run](api-sequence-diagrams.md#scheduled-task-run)

#### API-065 — Edit, pause or resume a tracking task — `PATCH /scheduled-tasks/{taskId}`

| Field | Value |
|---|---|
| Stories | US-028 |
| Requirements | FR-028 |
| Rules | RULE-026, RULE-068 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateScheduledTaskRequest`: `topic`, `frequency`, `localTime`, `weekdays`, `monthDay`, `channels`, `status` (`*` = required).  
**Validation & business rules:** Resuming counts towards the 20-task limit. Pausing cancels queued runs; resuming recomputes the next run (RULE-068). CR-005 (DEV-72): `monthDay` 29–31 → `422 SCHEDULE_INVALID`.  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 TASK_LIMIT_REACHED`, `422 AGENT_DISABLED`, `422 SCHEDULE_INVALID`.  
**Side effects:** None.  

#### API-066 — Delete a tracking task — `DELETE /scheduled-tasks/{taskId}`

| Field | Value |
|---|---|
| Stories | US-028, US-067 |
| Requirements | FR-028, FR-104 |
| Rules | RULE-064, RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** CR-005 (DEV-77; owner decision 2026-11-26): permanent delete. The task, its run history and its reported items are deleted and queued runs are cancelled; tracking tasks have no Trash (RULE-064). The `deleted` status is not used.  
**CR-012 (RULE-079, ADR-021):** the web app sends this request only when the 6-second Undo is over, the toast is closed or the page is left (`keepalive`); Undo means the request is never sent. No server change.  
**Responses:** `204` Deleted; pending runs cancelled. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-067 — Run history with retries and failure reasons — `GET /scheduled-tasks/{taskId}/runs`

| Field | Value |
|---|---|
| Stories | US-029, US-031 |
| Requirements | FR-029, FR-031 |
| Rules | RULE-028, RULE-029 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Newest first. CR-005 (DEV-71, DEV-74): `finishedAt` is set when a run ends; `errorCode` says why a run failed or was skipped. A failed run is retried 3 times, 10 minutes apart (RULE-028).  
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Page of runs. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  


### 3.14 Reminders, tasks, agenda (My day)

#### API-068 — List reminders — `GET /reminders`

| Field | Value |
|---|---|
| Stories | US-033 |
| Requirements | FR-033 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Page of reminders. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-069 — Interpret a natural-language reminder (no reminder is saved) — `POST /reminders/parse`

| Field | Value |
|---|---|
| Stories | US-033 |
| Requirements | FR-033 |
| Rules | RULE-030, RULE-032, RULE-053, RULE-069 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 30/min per session |

**Request:** JSON `ParseReminderRequest`: `text`* (`*` = required).  
**Validation & business rules:** Deterministic date parser first; light model only if needed (RULE-053). Ambiguous input returns `ambiguous: true` and the interpretation to confirm (RULE-032). Relative times resolve in the owner's zone. CR-005 (DEV-62): a time without a date offers the next time the clock shows it first; a date without a time is ambiguous at 09:00; hours 1–6 without AM/PM are read as afternoon first, 7–11 as morning first, with the other reading as an alternative; "tonight" / «الليلة» means PM; "next Monday" is the coming Monday. CR-005 (DEV-60; owner decision 2026-11-23): in chat, "remind me …" / «ذكرني …» at the start of a message opens this confirmation card instead of sending; no AI tool creates reminders. CR-008 (DEF-024, DEF-025): relative delays in English and Arabic are read by the deterministic parser (`src/modules/coordinator/parse.ts`; phrase families in RULE-032: "in N minutes / hours / days / weeks", "N … from now", "after N …", number words, half and quarter hours, «بعد …» including dual forms, Western or Arabic-Indic digits); minutes and hours count from now, days and weeks keep the owner's local clock time across DST; the time phrase is removed from the text; «بعد غد» stays "the day after tomorrow". The light-model fallback asks for up to 1,024 output tokens and logs failures without the text.  
**Responses:** `200` Interpretation. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `409 NO_AI_CONNECTION`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#reminder-delivery](api-sequence-diagrams.md#reminder-delivery)

#### API-070 — Create a reminder with an exact time — `POST /reminders`

| Field | Value |
|---|---|
| Stories | US-033 |
| Requirements | FR-033 |
| Rules | RULE-030, RULE-038 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `CreateReminderRequest`: `text`*, `dueAt`*, `advanceNotices`, `channels`, `sourceMessageId` (`*` = required).  
**Validation & business rules:** `dueAt` must be in the future (RULE-030); advance notices subset of 15, 60, 1440 minutes; channels default to the reminder preferences; in-app always.  
**Responses:** `201` Created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `422 REMINDER_IN_PAST`, `422 CHANNEL_NOT_LINKED`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** Schedules `reminder.fire` jobs (one per advance notice + due time; the single re-send after 1 hour).  
**Sequence diagram:** [api-sequence-diagrams.md#reminder-delivery](api-sequence-diagrams.md#reminder-delivery)

#### API-071 — Edit a reminder — `PATCH /reminders/{reminderId}`

| Field | Value |
|---|---|
| Stories | US-033 |
| Requirements | FR-033 |
| Rules | RULE-030 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateReminderRequest`: `text`, `dueAt`, `advanceNotices`, `channels` (`*` = required).  
**Validation & business rules:** `dueAt` must be in the future (RULE-030). CR-005 (DEV-61): a new time starts the reminder again (status `scheduled`, re-send reset).  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 REMINDER_IN_PAST`.  
**Side effects:** Reschedules its jobs.  

#### API-072 — Mark done or snooze a delivered reminder — `POST /reminders/{reminderId}/actions`

| Field | Value |
|---|---|
| Stories | US-033 |
| Requirements | FR-033 |
| Rules | RULE-031 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `ReminderActionRequest`: `action`*, `snooze` (`*` = required).  
**Validation & business rules:** Snooze options: 10 minutes, 1 hour, tomorrow 09:00 local (RULE-031). Done cancels the 1-hour re-send. CR-005 (DEV-61): Snooze only for a delivered reminder (`409 CONFLICT` otherwise); Done also for a scheduled one. Snoozing resets the single re-send; advance notices are sent only before the first delivery.  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#reminder-delivery](api-sequence-diagrams.md#reminder-delivery)

#### API-073 — Cancel a reminder — `DELETE /reminders/{reminderId}`

| Field | Value |
|---|---|
| Stories | US-033 |
| Requirements | FR-033 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `204` Cancelled. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-074 — List tasks (filter by status, overdue) — `GET /tasks`

| Field | Value |
|---|---|
| Stories | US-034 |
| Requirements | FR-034 |
| Rules | RULE-037 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Page of tasks. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-075 — Create a task — `POST /tasks`

| Field | Value |
|---|---|
| Stories | US-034 |
| Requirements | FR-034 |
| Rules | RULE-037 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `CreateTaskRequest`: `title`*, `details` (CR-043, up to 20,000 characters), `assignee`, `dueAt`, `priority`, `status`, `calendarConnectionId` (CR-043: also add it to this calendar, RULE-190) (`*` = required).  
**Validation & business rules:** Defaults: priority medium, status To do (RULE-037). CR-005 (DEV-88): optional `assignee` (1–200 characters).  
**Responses:** `201` Created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** None.  

#### API-076 — Edit a task or change its status — `PATCH /tasks/{taskId}`

| Field | Value |
|---|---|
| Stories | US-034 |
| Requirements | FR-034 |
| Rules | RULE-037 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateTaskRequest`: `title`, `assignee`, `dueAt`, `priority`, `status` (`*` = required).  
**Validation & business rules:** CR-005 (DEV-88): `assignee` can be set or cleared (`null`).  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-077 — Move a task to Trash — `DELETE /tasks/{taskId}`

| Field | Value |
|---|---|
| Stories | US-034, US-067 |
| Requirements | FR-034, FR-104 |
| Rules | RULE-064, RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**CR-012 (RULE-079):** the toast offers Undo for 6 s, which calls API-107.  
**Responses:** `204` Moved to Trash. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-078 — Today's agenda (tasks and reminders by time, overdue marked) — `GET /agenda/today`

| Field | Value |
|---|---|
| Stories | US-034, US-052 |
| Requirements | FR-034, FR-059 |
| Rules | RULE-037, RULE-057 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Today in the owner's time zone: tasks due today, overdue open tasks and reminders, by time. CR-005 (DEV-88): task items carry `assignee`.  
**Responses:** `200` Agenda. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-079 to API-082 — Notes — removed (CR-043, RULE-192)

`/notes` and `/notes/{noteId}` no longer exist: a note is a task without a date (API-075 with `details`). Notes that were in the Trash can still be read, restored and deleted there until their 30 days end
(API-106, API-107, API-274, API-276). The numbers are not used again.

#### API-277 — Look into the connected calendars — `POST /agenda/look` (CR-043, RULE-190)

Signed-in person (+ CSRF header), 120/min per session. No body. My day calls it when it opens: what the person changed in Outlook or Google since the last look is taken over into the linked entries (EC-382, EC-387,
EC-388). The same look runs as the job `calendar.look`. **Responses:** `200` `CalendarLook`. A calendar that does not answer changes nothing (EC-381).

#### API-278 — Try again to save or remove the event of an entry — `POST /agenda/calendar` (CR-043, EC-381)

Signed-in person (+ CSRF header), 120/min per session. **Request:** `CalendarRetry`: the entry (`kind`, `id`). The entry itself is saved already; only its event is made, changed or removed. **Responses:** `200` with `card`
when Google wants the answer of the person first (DEF-055): answer with API-266 and call this once more. **Errors:** `404 NOT_FOUND`, `409 CONFLICT`, `503 SERVICE_UNAVAILABLE`.

#### API-279 — Make a card to change or delete an event of a connected calendar — `POST /agenda/event` (CR-043, RULE-153)

Signed-in person (+ CSRF header), 120/min per session. **Request:** `AgendaEventRequest`. For events that were not made from an entry. Nothing reaches the calendar before the Confirm of API-266. **Responses:** `201` `AppAction`.
**Errors:** `404 NOT_FOUND`, `409 CONFLICT`, `503 SERVICE_UNAVAILABLE`.

#### API-280 — Cards of the Coordinator — `GET /day-cards?threadId=`, `GET /day-cards/{cardId}`, `DELETE /day-cards/{cardId}` (CR-043, RULE-191)

Signed-in person (+ CSRF header on DELETE), 120/min per session. The cards for a new, changed, done or deleted entry that the Coordinator prepared in one conversation; only the person's own. DELETE discards an open
card; a card that has ended stays as it is (EC-389). **Responses:** `200` `DayCardList` or `DayCard`. **Errors:** `404 NOT_FOUND`.

#### API-281 — Confirm a card — `POST /day-cards/{cardId}/confirm` (CR-043, RULE-191)

Signed-in person (+ CSRF header), 120/min per session. **Request:** `DayCardConfirm`: optional `calendarConnectionId` to add a new entry with a time to that calendar too (RULE-190). Saves once: a second press, also after
Telegram or Teams, changes nothing and returns the card as it is (EC-384, EC-389). An entry that was changed or deleted meanwhile makes the card `changed`. The buttons in Telegram and Teams use the same step
with the linked person. **Responses:** `200` `DayCard`. **Errors:** `404 NOT_FOUND`, `409 CONFLICT`.

### 3.15 Meeting recording, transcript, MoM

#### API-083 — Start a meeting (recording or uploaded file) after consent confirmation — `POST /meetings`

| Field | Value |
|---|---|
| Stories | US-035, US-038 |
| Requirements | FR-035, FR-039 |
| Rules | RULE-033, RULE-034, RULE-071, RULE-012 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `CreateMeetingRequest`: `title`, `source`*, `consentConfirmed`*, `languageHint`, `file` (`*` = required).  
**Validation & business rules:** `consentConfirmed` must be `true` (RULE-033); the timestamp is stored. Uploaded files: ≤ 300 MB and ≤ 3 h (RULE-071, CR-003): the size is checked here (`422 FILE_TOO_LARGE`), and the browser reads the duration from the file metadata before upload (`422 MEETING_LIMIT_REACHED`). The server re-checks the duration when it splits the file; a file over 3 h is refused with the same code and the message names the exceeded limit (EC-061); types MP3, M4A, WAV, OGG, WEBM. For `uploaded`, the response includes one presigned PUT URL. CR-005 (DEV-57): for `uploaded`, a missing `file` → `400 VALIDATION_FAILED`. CR-005 (DEV-55): the `meeting.split` job copies the encoded audio into ≤ 5-minute pieces without decoding (no ffmpeg); pieces stay under 20 MB and at most 36. CR-005 (DEV-58): a meeting that fails stores the reason (returned as `failureCode` since phase 06, CR-005 §6.1 point 2) and the owner gets an in-app alert naming the limit.  
**Responses:** `201` Meeting created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `422 CONSENT_REQUIRED`, `422 FILE_TOO_LARGE`, `422 FILE_TYPE_NOT_ALLOWED`, `409 NO_SPEECH_CONNECTION`, `428 TRANSFER_NOTICE_REQUIRED`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** Creates `meeting` with `consent_confirmed_at`.  
**Sequence diagram:** [api-sequence-diagrams.md#meeting-recording](api-sequence-diagrams.md#meeting-recording)

#### API-084 — Get a signed URL for the next 5-minute audio chunk — `POST /meetings/{meetingId}/chunks/upload-url`

| Field | Value |
|---|---|
| Stories | US-035 |
| Requirements | FR-035 |
| Rules | RULE-034 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 60/min per session |

**Request:** JSON `ChunkUploadRequest`: `seq`*, `sizeBytes`*, `durationSeconds`*, `kind` `audio` (default) or `video` (CR-037) (`*` = required).  
**Validation & business rules:** `seq` 0–35 (36 × 5 min = 3 h, RULE-034); ≤ 5 MB per chunk; meeting must be `recording`. CR-005 (DEV-56): the chunk is signed as `application/octet-stream`; its container type (WebM in most browsers, MP4 in Safari) is read from the bytes when it is transcribed.  
**Responses:** `201` Upload slot. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `422 MEETING_LIMIT_REACHED`, `409 CONFLICT`.  
**Video (CR-037, RULE-176):** at most 48 MB, signed as `video/webm`. `422 FILE_TOO_LARGE`; `422 STORAGE_FULL` when it does not fit into the storage of the plan. The sound is never refused for this reason (EC-360).  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#meeting-recording](api-sequence-diagrams.md#meeting-recording)

#### API-085 — Confirm a chunk upload; queues its transcription — `POST /meetings/{meetingId}/chunks/{seq}/complete`

| Field | Value |
|---|---|
| Stories | US-035, US-036 |
| Requirements | FR-035, FR-036 |
| Rules | RULE-034 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body. Query `kind` = `audio` (default) or `video` (CR-037).  
**Responses:** `202` Queued. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`.  
**Video (CR-037):** its size is read from the storage; the sound of the same part must be there first, otherwise `409`. A video is not transcribed and starts no job. Each finished part checks the storage notice (RULE-179).  
**Side effects:** Enqueues `meeting.transcribe_chunk` (retried after 30 s, 2 min, 5 min; a part that still fails is marked in the transcript, CR-005 DEV-63).  
**Sequence diagram:** [api-sequence-diagrams.md#meeting-recording](api-sequence-diagrams.md#meeting-recording)

#### API-086 — Stop recording (or confirm file upload) and produce transcript, summary and MoM draft — `POST /meetings/{meetingId}/finish`

| Field | Value |
|---|---|
| Stories | US-035, US-036, US-037, US-038 |
| Requirements | FR-035, FR-036, FR-037, FR-039 |
| Rules | RULE-034, RULE-035 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `FinishMeetingRequest`: `reason`* (`*` = required).  
**Validation & business rules:** Also called automatically by the server if no chunk arrives for 15 minutes (interrupted recording keeps all chunks, RULE-034).  
**Responses:** `202` Processing. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** Enqueues `meeting.finalize` once every chunk is done: transcript, summary (light model) and MoM draft (Coordinator agent's model) in one job, retried after 1, 5 and 15 minutes (CR-005, DEV-63).  
**Sequence diagram:** [api-sequence-diagrams.md#meeting-recording](api-sequence-diagrams.md#meeting-recording)

#### API-087 — List meetings — `GET /meetings`

| Field | Value |
|---|---|
| Stories | US-035, US-036 |
| Requirements | FR-035, FR-036 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Page of meetings. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-088 — Get a meeting with transcript, summary and MoM — `GET /meetings/{meetingId}`

| Field | Value |
|---|---|
| Stories | US-036, US-037 |
| Requirements | FR-036, FR-037 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Meeting. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-272 — The recording of a meeting — `GET /meetings/{meetingId}/recording` (CR-037, RULE-178)

Signed-in person, own meetings only (`404` otherwise). Answers the parts in their order: number, start and length in seconds, the text that was spoken, and for sound and video an address to
play and one to download. Each address lives one hour. A part that is missing has no address and no text (EC-362). After the recording was deleted, the texts and times stay. Works for recorded and
uploaded meetings.

#### API-273 — Prepare the minutes again after a failure — `POST /meetings/{meetingId}/mom/retry` (CR-037, RULE-180)

Signed-in person, own meetings only. Allowed only while `Meeting.canRetryMom` is true: the preparation failed, somebody spoke, and there are no minutes. Otherwise `409 CONFLICT`; finished minutes are
never made a second time. Answers `202` with the meeting; the job is the one of API-086.

#### API-275 — Read the names on a picture of the shared meeting — `POST /meetings/{meetingId}/people` (CR-039, RULE-182)

Signed-in person, own meetings only, while the meeting is recorded. The body is one JPEG of at most 2 MB (`Content-Type: image/jpeg`). A model of the connected AI that reads pictures gives the names of
the people who joined; only they are kept, the picture is not stored. Answers `200` with `people` (all names of the meeting so far), `problem` (`no_model`: no connected model reads pictures;
`none_read`: no name was found; otherwise null) and `more` (false: send no more). A failed call to the AI is also `200` and keeps the names. **Errors:** `400 VALIDATION_FAILED` (no JPEG),
`404 NOT_FOUND`, `409 CONFLICT` (the recording ended, or 40 pictures were sent), `413 PAYLOAD_TOO_LARGE`. The tokens count in the plan. `Meeting` (API-088) gives `people` and `peopleProblem`.

#### API-089 — Save the edited Minutes of Meeting — `PUT /meetings/{meetingId}/mom`

| Field | Value |
|---|---|
| Stories | US-037 |
| Requirements | FR-037 |
| Rules | RULE-035 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** JSON `Mom`: `status`*, `title`*, `dateTime`, `participants`*, `topics`*, `decisions`*, `actionItems`*, `openIssues`*, `language`*, `savedAt` (`*` = required).  
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-090 — Turn MoM action items into tasks — `POST /meetings/{meetingId}/mom/tasks`

| Field | Value |
|---|---|
| Stories | US-037 |
| Requirements | FR-037, FR-034 |
| Rules | RULE-035, RULE-037 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (`Idempotency-Key`) |
| Rate limit | 120/min per session |

**Request:** JSON `CreateTasksFromMomRequest`: `actionItemIndexes`* (`*` = required).  
**Validation & business rules:** Creates one task per chosen action item (RULE-035, RULE-037). CR-005 (DEV-59 b, DEV-88): the action item's owner becomes the task's `assignee` (not part of the title); a stated date becomes 17:00 in the owner's zone on that date.  
**Responses:** `201` Tasks created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 IDEMPOTENCY_KEY_REUSED`.  
**Side effects:** None.  

#### API-091 — Rename a meeting or set 'keep audio' — `PATCH /meetings/{meetingId}`

| Field | Value |
|---|---|
| Stories | US-035 |
| Requirements | FR-038 |
| Rules | RULE-036 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** JSON `UpdateMeetingRequest`: `title`, `keepAudio` (`*` = required).  
**Validation & business rules:** `keepAudio: false` sets audio deletion to 30 days after transcription (RULE-036).  
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-092 — Move a meeting (audio, transcript, MoM) to Trash — `DELETE /meetings/{meetingId}`

| Field | Value |
|---|---|
| Stories | US-035, US-067 |
| Requirements | FR-038, FR-104 |
| Rules | RULE-064, RULE-079 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**CR-012 (RULE-079):** the toast offers Undo for 6 s, which calls API-107.  
**Responses:** `204` Moved to Trash. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  


### 3.16 Voice input

#### API-093 — Transcribe a voice message (≤ 5 min) for the owner to edit before sending — `POST /speech/transcriptions`

| Field | Value |
|---|---|
| Stories | US-018, US-032 |
| Requirements | FR-013, FR-032 |
| Rules | RULE-010, RULE-083, RULE-084 (CR-015) |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 20/min per session |

**Request:** multipart/form-data `VoiceUpload`: `audio`*, `languageHint` (`ar`, `en`, `auto`; `*` = required). CR-015: the web app always sends `ar` or `en`, the dictation language the owner chose next to the mic button (RULE-083); `auto` and a missing value stay valid for other clients and mean "no language sent to the provider".  
**Validation & business rules:** Audio ≤ 5 minutes and ≤ 4 MB (Opus codec, 32 kbps). Nothing is stored or sent as a message; the transcript is returned for editing and confirmation (RULE-010). No speech → `422 SPEECH_NOT_RECOGNISED` (EC-024). CR-005 (DEV-57): `409 NO_SPEECH_CONNECTION` also covers a rejected speech key, a provider out of credit and a provider without speech-to-text (Anthropic, Google, OpenRouter), with a `detail` saying what to fix; audio that cannot be read → `400 VALIDATION_FAILED` (`audio`). CR-005 (DEV-92): each transcription is metered in `ai_usage.audio_seconds`. **CR-015 (DEF-036):** `languageHint` `ar` or `en` is passed to the provider as `language`. For `ar` the API also sends a vocabulary `prompt` of at most 224 tokens, built on the server (RULE-084): product name, the owner's word list from the server setting `SPEECH_VOCABULARY_AR`, the Arabic names and role titles of the enabled agents, then Latin-letter terms; whole entries are cut from the end to fit (EC-093). No prompt for `en`. The prompt is not part of the request or the response; it is never logged (counts only). Model `whisper-large-v3` on Groq, `temperature` 0, as before. A transcript that is only the echoed prompt counts as no speech → `422 SPEECH_NOT_RECOGNISED` (EC-094).  
**Responses:** `200` Transcript (not sent anywhere yet). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `422 VOICE_TOO_LONG`, `413 PAYLOAD_TOO_LARGE`, `422 SPEECH_NOT_RECOGNISED`, `409 NO_SPEECH_CONNECTION`, `428 TRANSFER_NOTICE_REQUIRED`, `429 AI_RATE_LIMITED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#voice-input](api-sequence-diagrams.md#voice-input)


### 3.17 Notification centre

#### API-094 — Notification centre (with delivery status per channel) — `GET /notifications`

| Field | Value |
|---|---|
| Stories | US-039, US-045, US-040, US-182 |
| Requirements | FR-041, FR-047, FR-042 |
| Rules | RULE-038, RULE-044, RULE-046, RULE-072 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Validation & business rules:** Notifications and their delivery attempts are deleted 90 days after creation (RULE-072, CR-003).  
**CR-042 (RULE-188):** `page` gives a numbered page with `paging`, as in API-034.  
**Responses:** `200` Page of notifications. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-095 — Mark one notification read — `POST /notifications/{notificationId}/read`

| Field | Value |
|---|---|
| Stories | US-039 |
| Requirements | FR-041 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `204` Marked. **Errors:** `401 UNAUTHENTICATED`, `404 NOT_FOUND`.  
**Side effects:** None.  

#### API-096 — Mark all notifications read — `POST /notifications/read-all`

| Field | Value |
|---|---|
| Stories | US-039 |
| Requirements | FR-041 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `204` Marked. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  


### 3.18 Telegram linking and webhooks

#### API-097 — List linked messaging accounts — `GET /channels`

| Field | Value |
|---|---|
| Stories | US-041 |
| Requirements | FR-043 |
| Rules | — |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (safe read) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `200` Links. **Errors:** `401 UNAUTHENTICATED`.  
**Side effects:** None.  

#### API-098 — Create a one-time Telegram linking code (10 minutes, single use) — `POST /channels/telegram/link-codes`

| Field | Value |
|---|---|
| Stories | US-041 |
| Requirements | FR-043 |
| Rules | RULE-042 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | No |
| Rate limit | 5 per 10 min per session |

**Request:** No body.  
**Validation & business rules:** A new code invalidates earlier unused codes. Stored as a hash. CR-007 (owner decision D-2, 2026-11-28; SEC-006): requires `X-Reauth-Token` from API-007 (valid 5 minutes); without a valid token → `403 REAUTH_REQUIRED` and no code is created (TD-058).  
**Responses:** `201` Code and deep link. **Errors:** `401 UNAUTHENTICATED`, `403 REAUTH_REQUIRED` (CR-007), `429 RATE_LIMITED`.  
**Side effects:** None here. When the code is used (`/start <code>`, API-100) the link is created and the owner gets a "Telegram linked" system alert in-app and by e-mail, whatever the notification choices (RULE-042, CR-007).  
**Sequence diagram:** [api-sequence-diagrams.md#telegram-linking](api-sequence-diagrams.md#telegram-linking)

#### API-099 — Unlink a messaging account — `DELETE /channels/{linkId}`

| Field | Value |
|---|---|
| Stories | US-041 |
| Requirements | FR-043 |
| Rules | RULE-042 |
| Auth | Owner session cookie (+ CSRF header on writes) |
| Idempotent | Yes (same result) |
| Rate limit | 120/min per session |

**Request:** No body.  
**Responses:** `204` Unlinked. **Errors:** `401 UNAUTHENTICATED`, `403 REAUTH_REQUIRED`, `404 NOT_FOUND`.  
**Side effects:** Channel removed from preferences; pending deliveries on it fall back to in-app/email; `activity_log` (`channel_unlinked`).  

#### API-100 — Telegram Bot API webhook (called by Telegram only) — `POST /channels/telegram/webhook`

| Field | Value |
|---|---|
| Stories | US-041, US-043, US-027, US-032, US-033, US-034, US-045 |
| Requirements | FR-043, FR-045, FR-047, FR-048, FR-026, FR-032, FR-033, FR-034, FR-175 |
| Rules | RULE-002, RULE-025, RULE-032, RULE-042, RULE-105, RULE-043, RULE-045, RULE-058, RULE-003 |
| Auth | Telegram secret-token header |
| Idempotent | No |
| Rate limit | Telegram only; 60/s global |

**Request:** JSON `TelegramUpdate`: `update_id`*, `message`, `callback_query` (`*` = required).  
**Validation & business rules:** Verifies `X-Telegram-Bot-Api-Secret-Token` (constant-time). De-duplicates by `update_id`; group chats and bots are ignored; always `200` after verification. Unlinked chats: one generic bilingual reply per 24 h, no AI call, nothing stored (RULE-042, EC-009). `/start <code>` links the chat; CR-007 (owner decision D-2, 2026-11-28): a successful link also raises one "Telegram linked" system alert, in-app and by e-mail whatever the notification choices (TD-058). CR-005 (DEV-80): messages from a linked chat are queued (`ops.channel_inbound`) and processed by a `telegram.inbound` job; `/start <code>` and unlinked senders are handled in the webhook invocation after the response, because jobs belong to an account. CR-005 (DEV-81, DEV-82, DEV-85; owner decision OQ-13, 2026-11-27): more than 4 agents or `@team` → the bot asks the owner to send it in the web app (discuss mode is web only); a reminder with a clear time is saved at once and confirmed with its interpretation, an ambiguous one is offered as buttons and nothing is saved until one is chosen; a tracking request for an expert agent also needs expert access on. CR-005 (DEV-84): "accept 1,3" refers to the latest daily report with proposals; a conflict-flagged proposal is not decided on Telegram. CR-005 (DEV-86): bot texts follow the language of the owner's message. CR-026 (FR-175, DEV-257): for a person with more than one place every message starts with "Place: …" and ends with "Switch place" (`sw:<account>:ask`, `sw:<account>:go`). The press is handled in the webhook, before an account is known: the places come from the database for the login that linked this Telegram account, and the link moves without a new code; at most 20 presses in 10 minutes.  
**Responses:** `200` Acknowledged (always, after verification). **Errors:** `401 WEBHOOK_SIGNATURE_INVALID`.  
**Side effects:** Inserts `inbound_event`; for a linked chat stores the text or button data in `ops.channel_inbound` and enqueues a `telegram.inbound` job (job payloads hold ids only); `/start <code>` and unlinked senders are handled in the webhook invocation after the response (CR-005, DEV-79, DEV-80).  
**Sequence diagram:** [api-sequence-diagrams.md#telegram-inbound](api-sequence-diagrams.md#telegram-inbound)

#### API-269..API-271 — Microsoft Teams (CR-036, ADR-050)

| API | Call | Who | What it does |
|---|---|---|---|
| API-269 | `POST /channels/teams/webhook` | Microsoft's bot service only | Checks size (256 KB), signature (RS256, published keys), issuer, our app, time and the signed address for answers, then takes the message. `401` when a check fails, `404` while our app is not set up, `503` when the keys cannot be read (Microsoft sends it again), otherwise `200` |
| API-270 | `GET /channels/teams/package` | Signed-in customer | The app as a zip file for the administrator of the company; the same for everybody. `503` while Teams is closed |
| API-271 | `POST /channels/teams/link-codes` | Signed-in customer with `X-Reauth-Token` | As API-098. The code is sent alone in the chat. `503` while Teams is closed |

**Rules:** RULE-042..RULE-045 as on Telegram, RULE-173. The same message twice counts once; one that comes more than 10 minutes late is not answered
(EC-355). A group gets one fixed sentence (EC-354). `403` or `404` from Teams marks the link as blocked (`blocked` in API-097) until a message gets through (EC-352).
The switch is `teamsChannel` in API-226 and API-227.

#### API-257..API-261, API-265..API-268 — Connected calendars and mail (CR-035, ADR-049)

| API | Call | What it does |
|---|---|---|
| API-257 | `GET /apps` | Which apps can be connected (or why not), the own connections, the switch of the team |
| API-258 | `POST /apps/{provider}/start` | Needs `X-Reauth-Token` and `agreed: true`; returns the address at the provider (PKCE, one-time state, 10 minutes) |
| API-259 | `GET /apps/{provider}/callback` | The browser comes back; always `303` to Settings, Connected apps with `result` |
| API-260, API-261 | `PATCH`, `DELETE /apps/{id}` | Agents and Today; disconnect (also without a plan) |
| API-265 | `GET /app-actions?threadId=`, `GET`, `PATCH`, `DELETE /app-actions/{actionId}` | Cards of a conversation; read, correct, discard one |
| API-266 | `POST /app-actions/{actionId}/confirm` | The only call that changes a calendar or sends a mail. `version` is what the person saw |
| API-267 | `PATCH /admin/settings` with `openApps` | The platform owner opens and closes apps |
| API-268 | `PATCH /account/apps` | Owner or admin: connected apps of the team on or off |

**Files (step 1b, US-148):**

| API | Call | What it does |
|---|---|---|
| API-262 | `GET /apps/{id}/files?folder=` | One folder of OneDrive, at most 200 entries; `allowed` says whether a file can be added |
| API-262 | `POST /apps/{id}/files/window` | Google Drive: the address of Google's window. The browser comes back through API-259 to the page it left, with `app` and `files` |
| API-263 | `POST /apps/{id}/files/import` | Copies one file to the knowledge or to a conversation. `202` like an upload, `200` when the same content is there, `409` `DOCUMENT_NAME_EXISTS` or `APP_FILE_NOT_FOUND` |
| API-264 | `POST /documents/{documentId}/refresh` | Newest version of a copy; `200` when nothing changed |

**Outlook mail (step 2, US-151, US-152):** no new call. `GET /apps` offers `microsoft` with `mail`; a card has the kind `mail` or `reply` and the field `mail` (recipients with
`isNew`, subject, text, the mail that is answered); `PATCH` takes `to`, `cc`, `subject` (not for a reply), `text`. A source of an answer can have the kind `mail` (title: number and subject).
The agents reach the mailbox only inside an answer to a message from the web app.

In the code and in `openapi.yaml` `{provider}` and `{id}` are the same path parameter `id`.

**States of a card:** `open` → `sending` → `done`, `failed` (refused), `unclear` (no answer; never sent again, EC-298) or `changed` (the event is different now, nothing
was sent, EC-299); `discarded`; `expired` after 24 hours. **Codes:** `APP_LINK_UNAVAILABLE` (409: plan, team or platform), `APP_RECONNECT_NEEDED` (409),
`CONFLICT` (another version of the card), `MAIL_LIMIT_REACHED` (429: 20 mails in 24 hours, the card stays open), `SERVICE_UNAVAILABLE` (nothing happened, press again).

#### API-101 — Email provider event webhook (bounces, complaints) — `POST /webhooks/email`

| Field | Value |
|---|---|
| Stories | US-040 |
| Requirements | FR-042 |
| Rules | RULE-046, RULE-044 |
| Auth | Svix signature headers |
| Idempotent | No |
| Rate limit | Provider only |

**Request:** JSON `EmailEvent`: `type`*, `created_at`, `data`* (`*` = required).  
**Validation & business rules:** Verifies the Svix signature headers and timestamp (≤ 5 min skew). CR-005 (DEV-52): `email.bounced` and `email.complained` mark the e-mail delivery `failed` with `EMAIL_BOUNCED` and raise one in-app alert that is never e-mailed to the bouncing address; other event types are accepted (`204`) and ignored.  
**Responses:** `204` Accepted. **Errors:** `401 WEBHOOK_SIGNATURE_INVALID`.  
**Side effects:** On bounce: marks delivery failed, creates an in-app system alert (EC-055).  
**Sequence diagram:** [api-sequence-diagrams.md#reminder-delivery](api-sequence-diagrams.md#reminder-delivery)


#### API-123 — Supabase Auth Send Email Hook that refuses provider sign-in links and reset e-mails (CR-017) — `POST /webhooks/auth-email`

| Field | Value |
|---|---|
| Stories | US-001, US-099 |
| Requirements | FR-063, FR-115 |
| Rules | RULE-089, RULE-092 |
| Auth | Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`; hook secret) |
| Idempotent | Yes |
| Rate limit | Provider only |

**Request:** JSON `AuthEmailHookPayload` (`user`, `email_data.email_action_type`; other fields ignored and never logged).  
**Validation & business rules:** C-15 and C-16 (SEC-019). Signature and timestamp (≤ 5 min skew) are checked before parsing. Action types that would let someone in without the app (magic link, sign-up, invite, recovery, e-mail change, re-authentication) → `403` with the hook error object `{error: {http_code, message}}`, so Supabase sends nothing and returns an error to whoever called its public endpoint. Notification types (`*_notification`, e.g. password changed, factor enrolled or removed) → `200 {}` and the app raises its own security alert (in-app and e-mail through Resend), because such a change outside the app means the direct path was used. Changes the app made itself (the authenticator switch API-117..API-119, a password change API-124 or reset API-128) are matched to their activity entry and raise no extra alert, so the switch stays silent as the owner decided (Q-12). The app's own codes never go through this hook; the app's Forgot password (API-125..API-128) is not affected by the refusal of `recovery`.  
**Responses:** `200` Notification accepted. **Errors:** `401 WEBHOOK_SIGNATURE_INVALID`, `403` hook refusal (`AuthHookError`), `500 INTERNAL_ERROR`.  
**Side effects:** Log line (action type and time only, never tokens or links); at most one in-app security alert per hour for refusals. Built in slice B1, set up at Supabase in slice B5 with the owner. Whether the hosted free plan allows it is not verified (fallback in ADR-004, CR-017 amendment §7).  


### 3.19 Scheduler/job runner (not public)

#### API-108 — Scheduler tick from pg_cron (every 15 s); claims due jobs — `POST /internal/jobs/tick`

| Field | Value |
|---|---|
| Stories | US-026, US-029, US-031, US-033 |
| Requirements | FR-025, FR-029, FR-031, FR-033 |
| Rules | RULE-021, RULE-027, RULE-028 |
| Auth | Internal HMAC signature |
| Idempotent | No |
| Rate limit | Internal only |

**Request:** No body.  
**Validation & business rules:** HMAC-SHA256 over `timestamp + '.' + body` with `JOB_HMAC_SECRET`; timestamp skew ≤ 60 s. Called every 15 s by `pg_cron` + `pg_net` (`ops.jobs_tick()`, secrets in Supabase Vault). CR-005 (DEV-47, DEV-48, DEV-65): the tick first creates due recurring jobs (`maintenance.nightly` at 03:00 owner time, `maintenance.hourly`, `report.daily` once the report time has passed, `scheduled_task.run` when a task's next run is reached; each idempotent by dedupe key) and re-queues chat threads whose runner died, then claims up to 20 queued jobs (`FOR UPDATE SKIP LOCKED`, 6-minute lock, fresh lock token) and dispatches each to API-109, waiting at most 10 s for each call to be accepted. Jobs created by an owner request start at once after the response (`after()`); the tick is the safety net. Exits quickly when nothing is due.  
**Responses:** `200` Claimed jobs dispatched. **Errors:** `401 WEBHOOK_SIGNATURE_INVALID`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#job-runner](api-sequence-diagrams.md#job-runner)

#### API-109 — Execute one claimed job (separate invocation, ≤ 300 s) — `POST /internal/jobs/{jobId}/run`

| Field | Value |
|---|---|
| Stories | US-026, US-029, US-031, US-033, US-045, US-021 |
| Requirements | FR-025, FR-029, FR-031, FR-033, FR-047, FR-018, FR-019 |
| Rules | RULE-028, RULE-044, RULE-052 |
| Auth | Internal HMAC signature |
| Idempotent | No |
| Rate limit | Internal only |

**Request:** JSON `JobRunRequest`: `lockToken`* (inside the HMAC-signed body; CR-005, DEV-45).  
**Validation & business rules:** Runs one claimed job only with its current lock token (`409 CONFLICT` otherwise, `404 NOT_FOUND` for an unknown job); a job whose lock expired is re-claimed by the next tick. CR-005 (DEV-45): the lock token is sent in a signed JSON body `{"lockToken": "<uuid>"}` covered by the HMAC; a missing or malformed body → `400 VALIDATION_FAILED`.  
**Responses:** `200` Job finished or rescheduled. **Errors:** `401 WEBHOOK_SIGNATURE_INVALID`, `404 NOT_FOUND`, `409 CONFLICT`, `400 VALIDATION_FAILED`.  
**Side effects:** None.  
**Sequence diagram:** [api-sequence-diagrams.md#job-runner](api-sequence-diagrams.md#job-runner)

### 3.20 Sign-up, account menu and login (CR-020, customer host)

#### API-130 — Start a free sign-up with e-mail and password (CR-020) — `POST /auth/sign-up`

| Field | Value |
|---|---|
| Stories | US-103, US-124 |
| Requirements | FR-119, FR-138, FR-144 |
| Rules | RULE-100, RULE-101, RULE-102, RULE-097, RULE-090 |
| Host | Customer (`APP_HOST`) |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 5/hour per IP (P) and 10/min per IP |

**Request:** JSON `SignUpRequest`: `email`*, `password`*, `invitationToken`, `uiLanguage`*, `timeZone`, `acceptTerms`*, `botToken`*.\
**Validation & business rules:** Checks the rate limit, the bot check (Turnstile, P) and the fields, then: new address → Supabase user created with the Admin API (not usable), `identity.signup_pending` (24 h) and a 6-digit `sign_up` code e-mailed (RULE-090 rules); existing address → nothing created, the "someone tried to sign up" e-mail (EC-170); an address with a Supabase user but no login → that user and its pending row are deleted first and the sign-up starts again (SEC-061). Always the same `202` body and timing. CR-020 revision 3: no region field (EU only, ADR-037). ADR-039. **CR-021 (owner decision 2026-12-24):** sign-up is as a user: the request has no `accountType` and no `organizationName` any more (`400 VALIDATION_FAILED`). RULE-101.\
**Responses:** `202` Same answer whether or not the address already has a login (EC-170). **Errors:** `400 VALIDATION_FAILED`, `422 PASSWORD_TOO_WEAK`, `422 BOT_CHECK_FAILED`, `429 RATE_LIMITED`, `503 EMAIL_CODE_NOT_SENT`.\
**Side effects:** Security-relevant steps add a `login_activity` entry (ADR-038).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-sign-up](api-sequence-diagrams.md#wave-c-sign-up)

#### API-131 — Confirm the e-mailed sign-up code; create the login and the read-only account (CR-020) — `POST /auth/sign-up/verify`

| Field | Value |
|---|---|
| Stories | US-103, US-114 |
| Requirements | FR-119, FR-130 |
| Rules | RULE-101, RULE-119, RULE-120, RULE-090 |
| Host | Customer (`APP_HOST`) |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP |

**Request:** JSON `SignUpVerifyRequest`: `signUpToken`*, `code`*.\
**Validation & business rules:** Wrong, expired, used or decoy token/code → the same `401 MFA_CODE_INVALID`. On success: Supabase e-mail confirmed (Admin API), then one database transaction: `identity.login` + terms acceptance, the account (`region = eu`, state `read_only`, no subscription until activation, RULE-120, RULE-132), the owner membership, the member profile, default settings and catalogue agent rows; a customer session is created (this counts as the first sign-in: password + e-mailed code). CR-020 revision 3: no saga and no hand-off (ADR-037, ADR-039). **CR-021 (owner decision 2026-12-24):** without an invitation the personal account is created and its trial starts in the same transaction (`app.start_automatic_trial`, ADR-040 §7); `201` then shows the active trial.\
**Responses:** `201` Login, account (waiting for activation) and customer session created; `__Host-msq_session` set. **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Security-relevant steps add a `login_activity` entry (ADR-038).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-sign-up](api-sequence-diagrams.md#wave-c-sign-up)

#### API-135 — The account menu: my accounts, my role in each, the last used one and pending invitations (CR-020) — `GET /me/accounts`

| Field | Value |
|---|---|
| Stories | US-105 |
| Requirements | FR-121 |
| Rules | RULE-105, RULE-100 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** No body.\
**Validation & business rules:** Lists name, type, the user's role, the account state and the plan status (trial with end date, active, expired, waiting for activation) for every active membership, read through `app.my_accounts()` (ADR-037 §4), plus pending invitations to the user's e-mail and `lastAccountId`. Two organizations with the same name are told apart by role and creation date (EC-223).\
**Responses:** `200` Accounts of the login from `app.my_accounts()` (active memberships only). **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-switch](api-sequence-diagrams.md#wave-c-account-switch)

#### API-136 — Create my individual account (if I have none) or a new organization (CR-020) — `POST /me/accounts`

| Field | Value |
|---|---|
| Stories | US-103, US-106 |
| Requirements | FR-119, FR-122, FR-138 |
| Rules | RULE-100, RULE-101, RULE-102, RULE-107, RULE-119 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 10/hour per session |

**Request:** JSON `CreateAccountRequest`: `accountType`* (`individual`), `uiLanguage`*; parameters header `Idempotency-Key`*.\
**Validation & business rules:** A second individual account → `409 INDIVIDUAL_ACCOUNT_EXISTS` (EC-171; partial unique index on `membership`). One transaction (ADR-037 §5). The new account waits for activation (state `read_only`, no subscription, RULE-120, RULE-132). **CR-021 (owner decision 2026-12-24):** creates only a personal account, for a person who has none (after an invitation); it gets no trial (EC-252). `accountType = organization` → `400 VALIDATION_FAILED`: a team is created only by its payment (API-229). ADR-040 §8.\
**Responses:** `201` Account created, waiting for activation; it is now the active account. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `409 IDEMPOTENCY_KEY_REUSED`, `409 INDIVIDUAL_ACCOUNT_EXISTS`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-switch](api-sequence-diagrams.md#wave-c-account-switch)

#### API-137 — Switch the active account (CR-020) — `POST /me/active-account`

| Field | Value |
|---|---|
| Stories | US-105 |
| Requirements | FR-121 |
| Rules | RULE-105, RULE-104 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 60/min per session |

**Request:** JSON `ActiveAccountRequest`: `accountId`*.\
**Validation & business rules:** Checks the membership with `app.my_accounts()` and sets the customer session's `active_account_id`; the web app reloads its data (no new sign-in, no hand-off). Updates `identity.login.last_account_id`. Never asks for a code (RULE-104). Every later customer request must send `X-Account-Id` equal to the active account, else `409 ACCOUNT_SWITCHED` (EC-184).\
**Responses:** `200` Switched; the web app reloads its data. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 ACCOUNT_DEACTIVATED`, `403 MEMBERSHIP_ENDED`, `404 NOT_FOUND`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-switch](api-sequence-diagrams.md#wave-c-account-switch)

#### API-139 — Invitation page: organization name, role, masked e-mail, validity (CR-020) — `GET /invitations/{token}`

| Field | Value |
|---|---|
| Stories | US-107 |
| Requirements | FR-123 |
| Rules | RULE-108 |
| Host | Customer (`APP_HOST`) |
| Auth | None (public) |
| Idempotent | Yes |
| Rate limit | 30/min per IP |

**Request:** No body; parameters `token` (path).\
**Validation & business rules:** The token is looked up by its SHA-256 hash in `invitation` (through a definer function: organization name, role, masked e-mail, expiry; no content). Expired (3 days), cancelled, superseded, used, or account deactivated or deleting → `410 INVITATION_INVALID` "This invitation is no longer valid. Ask your admin for a new one." (EC-187, EC-191). Only the masked address is shown (EC-188). The page sends `Referrer-Policy: no-referrer` and the path is redacted in request logs (SEC-077 b).\
**Responses:** `200` Valid invitation. **Errors:** `400 VALIDATION_FAILED`, `410 INVITATION_INVALID`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-invitation](api-sequence-diagrams.md#wave-c-invitation)

#### API-140 — Accept an invitation with the invited e-mail address (CR-020) — `POST /invitations/{token}/accept`

| Field | Value |
|---|---|
| Stories | US-107 |
| Requirements | FR-123 |
| Rules | RULE-108, RULE-100, RULE-124 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 10/min per session |

**Request:** No body; parameters `token` (path).\
**Validation & business rules:** The signed-in login's e-mail must equal the invited address, else `403 INVITATION_EMAIL_MISMATCH` with the masked address (EC-188). A person without a login signs up first (no account type asked). One transaction claims the invitation with a conditional update (single use), upserts `app_user` and `membership` and notifies the inviter in-app (ADR-023 §7). Invitations exist only for accounts with a live subscription (RULE-132).\
**Responses:** `200` Member at once with the invited role; the organization is now the active account. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 INVITATION_EMAIL_MISMATCH`, `409 ALREADY_MEMBER`, `410 INVITATION_INVALID`, `422 SEAT_LIMIT_REACHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-invitation](api-sequence-diagrams.md#wave-c-invitation)

#### API-144 — Delete my login with 30 days to restore (CR-020) — `POST /me/delete-login`

| Field | Value |
|---|---|
| Stories | US-115 |
| Requirements | FR-131 |
| Rules | RULE-122, RULE-121, RULE-109 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 3/hour per session |

**Request:** JSON `ConfirmPhraseRequest`: `confirmationPhrase`*; parameters header `X-Reauth-Token`*.\
**Validation & business rules:** Refused while the user owns any organization, including one in `deleting` (`409 OWNS_ORGANIZATION`, EC-214). On confirmation: login `deleting`, `delete_after = +30 days`; the individual account follows API-165, the user leaves every organization, every customer session of the login ends (ADR-032 §7, ADR-038 §4). The phrase is "DELETE MY LOGIN" / «احذف تسجيل دخولي». Works without an account (DEV-262).\
**Responses:** `200` Login set to deleting; every session ends. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `403 LOGIN_DELETING`, `409 OWNS_ORGANIZATION`, `422 DELETE_CONFIRMATION_MISMATCH`, `429 RATE_LIMITED`.\
**Side effects:** Security-relevant steps add a `login_activity` entry (ADR-038).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-delete-account](api-sequence-diagrams.md#wave-c-delete-account)

#### API-145 — Restore my login and my individual account within 30 days (CR-020) — `POST /me/restore-login`

| Field | Value |
|---|---|
| Stories | US-115 |
| Requirements | FR-131 |
| Rules | RULE-122 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 3/hour per session |

**Request:** No body.\
**Validation & business rules:** Allowed only for a session opened on a `deleting` login (such a session can call only API-008, API-006 and this endpoint). After 30 days → `410 GONE`. Only the personal account that was deleted with the login comes back (DEV-262).\
**Responses:** `200` Login active again; the individual account restored; organization memberships are not restored (P). **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `410 GONE`, `429 RATE_LIMITED`.\
**Side effects:** Security-relevant steps add a `login_activity` entry (ADR-038).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-delete-account](api-sequence-diagrams.md#wave-c-delete-account)

### 3.21 The active account and the organization (CR-020, customer host)

#### API-146 — The active account: name, type, region, state, my role, limits and usage of the limits (CR-020) — `GET /account`

| Field | Value |
|---|---|
| Stories | US-105, US-106, US-114 |
| Requirements | FR-121, FR-122, FR-138, FR-139, FR-130 |
| Rules | RULE-105, RULE-102, RULE-119, RULE-124 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** No body; parameters header `X-Account-Id`*.\
**Validation & business rules:** The region is read-only everywhere (always `eu` in Wave C, ADR-037); there is no field or endpoint to change it (RULE-102, EC-176). The answer includes the plan, the subscription status and end date, and the effective limits with their use (ADR-040). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022).\
**Responses:** `200` Active account. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-147 — Rename the organization (owner or admin) (CR-020) — `PATCH /account`

| Field | Value |
|---|---|
| Stories | US-106 |
| Requirements | FR-122 |
| Rules | RULE-107, RULE-101 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 20/min per session |

**Request:** JSON `AccountPatch`: `name`*; parameters header `X-Account-Id`*.\
**Validation & business rules:** Name 2..80 characters after trimming, not only spaces, any script (EC-222). Individual accounts have no name (`403 FORBIDDEN`). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `200` Updated. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-148 — Organization members (owner and admins) (CR-020) — `GET /account/members`

| Field | Value |
|---|---|
| Stories | US-108 |
| Requirements | FR-122, FR-124 |
| Rules | RULE-107 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters header `X-Account-Id`*, `cursor`, `limit`.\
**Validation & business rules:** Name, e-mail, role, state, joined. Members (role `member`) get `403 FORBIDDEN`. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `200` Members. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-149 — Change a member's role between member and admin (CR-020) — `PATCH /account/members/{userId}`

| Field | Value |
|---|---|
| Stories | US-108 |
| Requirements | FR-124 |
| Rules | RULE-107, RULE-110 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `MemberRolePatch`: `role`*; parameters header `X-Account-Id`*, `userId` (path).\
**Validation & business rules:** The owner cannot be demoted (`409 OWNER_PROTECTED`, EC-192); ownership moves only by transfer (API-156). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `200` Role changed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `409 OWNER_PROTECTED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-150 — Remove a member or admin (not the owner) (CR-020) — `DELETE /account/members/{userId}`

| Field | Value |
|---|---|
| Stories | US-108 |
| Requirements | FR-124 |
| Rules | RULE-109, RULE-110 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** No body; parameters header `X-Account-Id`*, `userId` (path).\
**Validation & business rules:** Access ends at the person's next request (ADR-022 §3); their running turns stop; their channel link to this account ends; e-mail to the person; shared items stay, private items are deleted 30 days later (`private_purge_at`, RULE-109, EC-195); an open ownership transfer to them is cancelled (EC-194). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `204` Removed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `409 OWNER_PROTECTED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-151 — Leave the organization (anyone except the owner) (CR-020) — `POST /account/leave`

| Field | Value |
|---|---|
| Stories | US-108 |
| Requirements | FR-124 |
| Rules | RULE-109, RULE-110 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** No body; parameters header `X-Account-Id`*.\
**Validation & business rules:** The owner gets `409 OWNER_MUST_TRANSFER` "Transfer ownership or delete the organization first" (EC-193). Same effects as API-150 for the person. Allowed in a read-only account. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022).\
**Responses:** `200` Left; the response names where to go next (another account or "Create an account"). **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 ACCOUNT_SWITCHED`, `409 OWNER_MUST_TRANSFER`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-152 — Pending invitations (owner and admins) (CR-020) — `GET /account/invitations`

| Field | Value |
|---|---|
| Stories | US-107 |
| Requirements | FR-123 |
| Rules | RULE-108 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters header `X-Account-Id`*, `cursor`, `limit`.\
**Validation & business rules:** Open = not accepted, cancelled, superseded or expired. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `200` Open invitations. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-invitation](api-sequence-diagrams.md#wave-c-invitation)

#### API-153 — Invite a person by e-mail with a role (link valid 3 days) (CR-020) — `POST /account/invitations`

| Field | Value |
|---|---|
| Stories | US-107 |
| Requirements | FR-123, FR-139 |
| Rules | RULE-108, RULE-124, RULE-100 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session; 50 per organization per day (P) |

**Request:** JSON `InvitationCreate`: `email`*, `role`*; parameters header `X-Account-Id`*, header `Idempotency-Key`*.\
**Validation & business rules:** Under a per-account lock: already a member → `409 ALREADY_MEMBER`; open invitation → `409 INVITATION_PENDING` (use resend, EC-186); members + open invitations ≥ seat limit → `422 SEAT_LIMIT_REACHED` (EC-189); 50 per day → `429 INVITATION_LIMIT_REACHED` (EC-190). Individual accounts → `403 FORBIDDEN` (RULE-106). Works in a read-only organization (EC-191). The token is in the e-mail link only (SHA-256 stored). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only. **CR-021 (owner decision 2026-12-24):** `memberPlanId` (optional; default the member plan of the organization plan): takes a free place with that plan, else `422 SEAT_LIMIT_REACHED` (EC-257). RULE-139. **CR-026 (when built):** `memberPlanId` is withdrawn; the invitation takes any free place.\
**Responses:** `201` Invitation created and e-mailed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 IDEMPOTENCY_KEY_REUSED`, `409 ACCOUNT_SWITCHED`, `409 ALREADY_MEMBER`, `409 INVITATION_PENDING`, `422 SEAT_LIMIT_REACHED`, `429 RATE_LIMITED`, `429 INVITATION_LIMIT_REACHED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-invitation](api-sequence-diagrams.md#wave-c-invitation)

#### API-154 — Send an invitation again (the old link stops working) (CR-020) — `POST /account/invitations/{invitationId}/resend`

| Field | Value |
|---|---|
| Stories | US-107 |
| Requirements | FR-123 |
| Rules | RULE-108 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 10/min per session |

**Request:** No body; parameters header `X-Account-Id`*, `invitationId` (path).\
**Validation & business rules:** Supersedes the old row and inserts a new one in one transaction (EC-186, EC-187); counts toward the daily limit. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `201` New invitation (new link, new 3 days). **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`, `429 INVITATION_LIMIT_REACHED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-invitation](api-sequence-diagrams.md#wave-c-invitation)

#### API-155 — Cancel an invitation (CR-020) — `DELETE /account/invitations/{invitationId}`

| Field | Value |
|---|---|
| Stories | US-107 |
| Requirements | FR-123 |
| Rules | RULE-108 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** No body; parameters header `X-Account-Id`*, `invitationId` (path).\
**Validation & business rules:** The link stops working at once (EC-187); the seat is free again. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `204` Cancelled. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-invitation](api-sequence-diagrams.md#wave-c-invitation)

#### API-156 — Offer ownership to an admin (owner; password and code) (CR-020) — `POST /account/ownership-transfer`

| Field | Value |
|---|---|
| Stories | US-108 |
| Requirements | FR-124 |
| Rules | RULE-110, RULE-089 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 5/hour per session |

**Request:** JSON `OwnershipTransferRequest`: `toUserId`*; parameters header `X-Account-Id`*, header `X-Reauth-Token`*.\
**Validation & business rules:** Target must be an active admin (`409 CONFLICT` otherwise); one open offer per organization (`409 TRANSFER_PENDING`); valid 7 days (P); cancelled when the admin leaves or is removed (EC-194). ADR-023 §8. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Account owner only.\
**Responses:** `201` Offer created; the admin is told. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY REAUTH_REQUIRED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 ACCOUNT_SWITCHED`, `409 TRANSFER_PENDING`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-157 — Accept an ownership offer (the invited admin) (CR-020) — `POST /account/ownership-transfer/accept`

| Field | Value |
|---|---|
| Stories | US-108 |
| Requirements | FR-124 |
| Rules | RULE-110 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** No body; parameters header `X-Account-Id`*.\
**Validation & business rules:** Swaps roles in one transaction under the one-owner constraint; expired or cancelled → `410 GONE`; the former owner is told. **CR-021 (owner decision 2026-12-24):** a person who already owns an organization → `409 TEAM_ALREADY_OWNED`, the offer stays open (EC-263). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022).\
**Responses:** `200` I am the owner; the former owner is an admin. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `410 GONE`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-158 — Cancel or decline an ownership offer (CR-020) — `DELETE /account/ownership-transfer`

| Field | Value |
|---|---|
| Stories | US-108 |
| Requirements | FR-124 |
| Rules | RULE-110 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 10/min per session |

**Request:** No body; parameters header `X-Account-Id`*.\
**Validation & business rules:** The owner stays the owner and is told (EC-194). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022).\
**Responses:** `204` Cancelled (owner) or declined (the admin). **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-159 — Upgrade my individual account to an organization (cannot be undone) (CR-020) — `POST /account/upgrade`

| Field | Value |
|---|---|
| Stories | US-109 |
| Requirements | FR-125 |
| Rules | RULE-111, RULE-120, RULE-102 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 3/hour per session |

**Request:** JSON `UpgradeRequest`: `organizationName`*, `confirmIrreversible`*; parameters header `X-Account-Id`*, header `X-Reauth-Token`*.\
**Validation & business rules:** Only for an individual account (`409 CONFLICT` otherwise). Data, settings, AI connection and Telegram link stay; the individual subscription is cancelled and the organization waits for activation with an organization plan (state `read_only`, RULE-120, RULE-132, ADR-040 §4); scheduled work pauses (EC-196); the user may create a new individual account later (EC-197). Cannot be undone (P). ADR-023 §9. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Account owner only. **CR-021 (owner decision 2026-12-24):** **withdrawn, not built** (RULE-111).\
**Responses:** `200` Now an organization, read-only until activated. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 CONFLICT`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-160 — Allow or stop members' own AI keys (owner and admins) (CR-020) — `PUT /account/ai-policy`

| Field | Value |
|---|---|
| Stories | US-110 |
| Requirements | FR-126 |
| Rules | RULE-112 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 20/min per session |

**Request:** JSON `AiPolicy`: `memberKeysAllowed`*; parameters header `X-Account-Id`*.\
**Validation & business rules:** Switching off takes effect at the next AI call; members' own keys stay stored until they delete them (EC-199). Organization accounts only. ADR-031. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-161 — Who may use this agent in the organization (CR-020) — `GET /account/agents/{agentId}/availability`

| Field | Value |
|---|---|
| Stories | US-112 |
| Requirements | FR-128 |
| Rules | RULE-114 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters header `X-Account-Id`*, `agentId` (path).\
**Validation & business rules:** `all` (default) or `chosen` with member ids. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `200` Mode and chosen members. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-162 — Make an agent available to all members or chosen members (CR-020) — `PUT /account/agents/{agentId}/availability`

| Field | Value |
|---|---|
| Stories | US-112 |
| Requirements | FR-128 |
| Rules | RULE-114 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `AgentAvailability`: `mode`*, `memberIds`; parameters header `X-Account-Id`*, `agentId` (path).\
**Validation & business rules:** Members outside the list can no longer mention the agent (routing treats it as unavailable, RULE-005); their history stays. Every listed id must be an active member. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Owner and admins only.\
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-163 — Set a knowledge item's sharing scope (CR-020) — `PUT /kb/items/{kbItemId}/sharing`

| Field | Value |
|---|---|
| Stories | US-120, US-155 |
| Requirements | FR-140, FR-174 |
| Rules | RULE-126, RULE-158 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `SharingScope`: `scope`*, `memberIds`; parameters header `X-Account-Id`*, `kbItemId` (path).\
**Validation & business rules (as built, CR-026, DEV-255):** The person who added the item sets `private`, `members` (one or more other active members) or `account`, the owner of the team and the admins like everybody else. For an item that somebody else shares, owner and admins may only send `private` ("Stop sharing"); everything else is `403 FORBIDDEN`. An item that the caller cannot see is `404`. A person who is no other active member is `400`. An individual account keeps `account`. An item from a knowledge file follows its file (`400`, use API-164). Checked again by `app.set_knowledge_sharing` in the database, as the RLS-bound role `msq_app` (ADR-022, ADR-030 amendment).\
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** None besides the change; sharing is not written in the activity log (DEV-255).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-164 — Set a knowledge file's sharing scope (its items follow) (CR-020) — `PUT /documents/{documentId}/sharing`

| Field | Value |
|---|---|
| Stories | US-120, US-155 |
| Requirements | FR-140, FR-174 |
| Rules | RULE-126, RULE-158, RULE-076, RULE-077 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `SharingScope`: `scope`*, `memberIds`; parameters header `X-Account-Id`*, `documentId` (path).\
**Validation & business rules (as built, CR-026, DEV-255):** As API-163 for knowledge files (`purpose = knowledge`); the items of the file follow in the same transaction. Chat attachments have no sharing (`404`). A file name is unique per person, and among the files shared with the whole team: a clash there → `409 DOCUMENT_NAME_EXISTS`.\
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`, `409 DOCUMENT_NAME_EXISTS`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** None besides the change; sharing is not written in the activity log (DEV-255).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-account-context](api-sequence-diagrams.md#wave-c-account-context)

#### API-247 — Keep or delete the own knowledge of agents that are not available any more (CR-026, DEV-256) — `POST /kb/unavailable-agents`

| Field | Value |
|---|---|
| Stories | US-155 |
| Requirements | FR-174 |
| Rules | RULE-158, RULE-146 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |

**Request:** JSON `answer`* (`keep` or `delete`), `agentIds`*; header `X-Account-Id`*. The full schema is in [openapi.yaml](openapi.yaml).\
**Validation & business rules:** Only the caller's own knowledge that is **only** for agents the caller cannot use now. `keep`: it stays, is marked in the lists, and the person is not asked again for it. `delete`: it goes to the Trash (30 days). Knowledge that also belongs to an available agent is never touched (EC-312).\
**Responses:** `204` Done. **Errors:** the common ones of `/kb/items`.\
**Side effects:** None for other people.

#### API-165 — Delete the account with 30 days to restore (owner; password, code and phrase) (CR-020) — `POST /account/delete`

| Field | Value |
|---|---|
| Stories | US-115 |
| Requirements | FR-131 |
| Rules | RULE-121, RULE-062 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 3/hour per session |

**Request:** JSON `ConfirmPhraseRequest`: `confirmationPhrase`*; parameters header `X-Account-Id`*, header `X-Reauth-Token`*.\
**Validation & business rules:** One transaction: state `deleting`, `delete_after = +30 days`, sessions of the account revoked, Telegram links disconnected, pending export cancelled (a ready export stays for the owner), members and owner e-mailed with the final date in their time zone (EC-213, EC-216); reminder e-mails 7 and 1 days before. A never-activated account with no content is deleted at once (EC-174). ADR-032 §5. Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Account owner only. The session of the owner who deletes goes on and sees only the deletion (DEV-262).\
**Responses:** `200` Account in `deleting` (or deleted at once when never activated and empty). **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `403 LOGIN_DELETING`, `409 ACCOUNT_SWITCHED`, `422 DELETE_CONFIRMATION_MISMATCH`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-delete-account](api-sequence-diagrams.md#wave-c-delete-account)

#### API-166 — Restore a deleted account within 30 days (owner) (CR-020) — `POST /account/restore`

| Field | Value |
|---|---|
| Stories | US-115 |
| Requirements | FR-131 |
| Rules | RULE-121 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | No |
| Rate limit | 3/hour per session |

**Request:** No body; parameters header `X-Account-Id`*.\
**Validation & business rules:** After 30 days → `410 GONE` (EC-212). Runs inside `withAccountContext()` as the RLS-bound role `msq_app` (ADR-022). Account owner only.\
**Responses:** `200` Back to the state before deletion; members regain access; paused tasks stay paused (P). **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 LOGIN_DELETING`, `409 CONFLICT`, `409 ACCOUNT_SWITCHED`, `410 GONE`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-delete-account](api-sequence-diagrams.md#wave-c-delete-account)

#### API-210 — Web searches used this month against the plan limit (CR-020 revision 3) — `GET /account/search-usage`

| Field | Value |
|---|---|
| Stories | US-126 |
| Requirements | FR-145 |
| Rules | RULE-131 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters header `X-Account-Id`*.\
**Validation & business rules:** Owner of an individual account, owner or admin of an organization (members `403 FORBIDDEN`). This month's platform searches used and the limit, add-on searches left and their expiry (the plan period end, revision 3b), provider searches (for information: billed by the AI provider to the account's key), the reset date, and `definition` = the text "One search = one web lookup an agent makes. Answers from knowledge files or from the AI itself don't count." in the user's language. Runs inside `withAccountContext()` as `msq_app` (ADR-022). ADR-041 §4.\
**Built (DEV-258, DEV-259, DEV-260).**\
**Responses:** `200` Search usage of the active account. **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 FORBIDDEN`, `409 ACCOUNT_SWITCHED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-web-search](api-sequence-diagrams.md#wave-c-web-search)

#### API-211 — Set an agent's web search mode: on (default), provider search, platform search or off (CR-020 revision 3) — `PUT /account/agents/{agentId}/web-search`

| Field | Value |
|---|---|
| Stories | US-125 |
| Requirements | FR-145, FR-017 |
| Rules | RULE-131, RULE-013, RULE-015 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `AgentWebSearchUpdate`: `mode`*; parameters `agentId` (path), header `X-Account-Id`*.\
**Validation & business rules:** Owner of an individual account, owner or admin of an organization (members `403 FORBIDDEN`). `mode`: `auto` ("On", the default for a new agent: provider search when the agent's connection and model support it, otherwise platform search), `provider`, `platform` or `off`. `provider` when the current connection or model has no provider search → `422 WEB_SEARCH_MODE_UNSUPPORTED`. The answer says which search applies now (`effective`). Needs a live subscription (`403 SUBSCRIPTION_INACTIVE`, RULE-132). Activity log entry. Runs inside `withAccountContext()` as `msq_app` (ADR-022). ADR-041 §1.\
**Responses:** `200` Mode saved. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 SUBSCRIPTION_INACTIVE`, `404 NOT_FOUND`, `409 ACCOUNT_SWITCHED`, `422 WEB_SEARCH_MODE_UNSUPPORTED`.\
**Side effects:** Account activity entry in the same transaction where the change is security-relevant (ADR-022).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-web-search](api-sequence-diagrams.md#wave-c-web-search)

### 3.22 Admin host: staff sign-in and the admin portal (CR-020)

Staff sign in on the admin host only, with their own session cookie; the customer session is never accepted there and the staff session is never accepted on the customer host (ADR-038). A person whose e-mail is both a staff login and a customer login has two separate sessions. **Revision 3d (ADR-042, RULE-137):** and two separate identities: the staff endpoints below check only the staff credential tables (`platform.staff_credential`, `platform.staff_totp_factor`, `platform.staff_backup_code`, `platform.staff_lockout`) and never read a customer login or call Supabase Auth; where an endpoint text below says "login" for staff, read "staff identity". §3.27 lists the changes.

#### API-198 — Admin host: start staff sign-in with e-mail and password (CR-020 revision 3; revision 3b) — `POST /admin/auth/sign-in`

| Field | Value |
|---|---|
| Stories | US-128 |
| Requirements | FR-147, FR-148, FR-063 |
| Rules | RULE-133, RULE-134, RULE-065, RULE-066, RULE-089 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP + RULE-066 numbers on the staff lockout counter (per e-mail, separate from the customer counter; revision 3d) |

**Request:** JSON `SignInRequest`: `email`*, `password`*.\
**Validation & business rules:** Same body as API-002. **Revision 3d (ADR-042 §4):** the password is checked against the staff identity only (Argon2id hash in `platform.staff_credential`); a customer login and its password are never read. A wrong password, an unknown e-mail (a dummy hash is still computed) and a removed staff member all get the same `401 INVALID_CREDENTIALS` after the same constant minimum time; the admin host never answers `LOGIN_DEACTIVATED` (SEC-080). Failures count on the staff lockout counter keyed by the e-mail (5 in 15 minutes → `423 AUTH_LOCKED` for 15 minutes, also for an e-mail that is not staff). **Revision 3b (owner decision D-R2, RULE-134):** for a staff login whose authenticator app is enrolled a challenge is returned with `methods: [totp]` and `emailCodeSent: false`; **no e-mailed code exists for staff sign-in**, so no e-mail is sent. A staff login whose app is not enrolled (set-up not finished, or reset) → `403 AUTHENTICATOR_APP_REQUIRED` ("ask the platform owner for a new set-up link", EC-241). No session is created at this step.\
**Responses:** `200` Password accepted for a staff login; the app code is required. **Errors:** `400 VALIDATION_FAILED`, `401 INVALID_CREDENTIALS`, `403 CSRF_CHECK_FAILED`, `403 AUTHENTICATOR_APP_REQUIRED`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`.\
**Side effects:** Revision 3d: staff lockout counter; no `login_activity` entry and no `permission.refused` entry (a customer password is never checked here).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-sign-in](api-sequence-diagrams.md#wave-c-staff-sign-in)

#### API-199 — Admin host: finish staff sign-in with the authenticator app code (CR-020 revision 3; app code only since revision 3b) — `POST /admin/auth/mfa/verify`

| Field | Value |
|---|---|
| Stories | US-128 |
| Requirements | FR-147 |
| Rules | RULE-133, RULE-134, RULE-065, RULE-066, RULE-089 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 10/min per IP |

**Request:** JSON `StaffMfaVerifyRequest`: `challengeToken`*, `method`* (`totp`, or `backup_code` since revision 3c), `code`*.\
**Validation & business rules:** **Revision 3b:** the authenticator app code only; `method: email` → `400 VALIDATION_FAILED`. **Revision 3c (RULE-136):** `method: backup_code` accepts one unused **staff** backup code (revision 3d: `platform.staff_backup_code`; single use; wrong, used, old-set or a customer code → `401 MFA_CODE_INVALID`, counted on the staff lockout counter); the session is normal with `signedInWithBackupCode: true`; alert e-mail, staff audit `staff.backup_code_used`. Revision 3d: the app code is checked against the staff TOTP factor (RFC 6238, ±1 step), each code once (`last_used_step`). Re-checks the active `platform.staff` row and `app_enrolled_at`, then creates `platform.staff_session` and sets `__Host-msq_staff` (HttpOnly, Secure, SameSite=Strict, Path=/, no Domain). Idle 30 minutes, at most 2 hours. Does not create or touch a customer session. Audit entry `staff.sign_in` (revision 3d: not written to `identity.login_activity`).\
**Responses:** `200` Signed in to the admin portal; staff cookie set. **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `403 CSRF_CHECK_FAILED`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entries only (revision 3d: staff events are not written to `login_activity`; ADR-042).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-sign-in](api-sequence-diagrams.md#wave-c-staff-sign-in)

#### API-200 — Admin host: send or resend the e-mailed code that confirms a staff member's first set-up (CR-020 revision 3; revision 3b) — `POST /admin/auth/email-code`

| Field | Value |
|---|---|
| Stories | US-128, US-130 |
| Requirements | FR-147, FR-148 |
| Rules | RULE-090, RULE-133, RULE-134 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | RULE-090 (60 s between codes, 5 per invited address per 60 minutes on the admin host; revision 3d: not shared with the customer host) |

**Request:** JSON `StaffEmailCodeRequest`: `purpose`* (`staff_setup`), `setupChallengeToken`*.\
**Validation & business rules:** **Revision 3b (owner decision D-R2):** the purposes `sign_in` and `reauthenticate` are removed (staff use the app code). The only purpose is `staff_setup`: it resends the one-time code of a set-up attempt started with API-214; the earlier code stops working. RULE-090 limits are counted per invited address on the admin host only (revision 3d). A forgotten-password code is re-sent by calling API-224 again.\
**Responses:** `202` Code sent (or the same answer when the limits apply, with `resendAvailableAt`). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `429 RATE_LIMITED`, `503 EMAIL_CODE_NOT_SENT`.\
**Side effects:** One `auth_email_code` row and one e-mail.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-onboarding](api-sequence-diagrams.md#wave-c-staff-onboarding)

#### API-201 — Admin host: re-enter the password and the authenticator app code for a powerful staff action (CR-020 revision 3; revision 3b) — `POST /admin/auth/reauthenticate`

| Field | Value |
|---|---|
| Stories | US-123, US-128, US-129 |
| Requirements | FR-143, FR-147 |
| Rules | RULE-130, RULE-133, RULE-134, RULE-089 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | No |
| Rate limit | 5/min per staff session; failures count towards RULE-066 |

**Request:** JSON `StaffReauthRequest`: `password`*, `method`* (`totp`, or `backup_code` since revision 3c), `code`*.\
**Validation & business rules:** **Revision 3b (RULE-134):** the password and the authenticator app code; the e-mailed code is not accepted. **Revision 3c (RULE-136):** or a backup code (single use, alert e-mail, staff audit); the token is also needed by API-222 and by an app replacement (API-216, API-217). Returns a token valid 5 minutes, bound to this staff session, required as `X-Reauth-Token` by API-174, API-181, API-182, API-212 and API-218 (SEC-054, SEC-065) and, since revision 3d, API-223. Revision 3d: the staff password, staff app and staff backup codes only; failures count on the staff lockout counter. Never moves the session's `expires_at`. The customer re-authentication (API-007) is never accepted on the admin host.\
**Responses:** `200` Re-authenticated. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `401 INVALID_CREDENTIALS`, `403 CSRF_CHECK_FAILED`, `403 FORBIDDEN`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entries only (revision 3d: staff events are not written to `login_activity`; ADR-042).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-sign-in](api-sequence-diagrams.md#wave-c-staff-sign-in)

#### API-202 — Admin host: sign out of the admin portal (CR-020 revision 3) — `POST /admin/auth/sign-out`

| Field | Value |
|---|---|
| Stories | US-128 |
| Requirements | FR-147 |
| Rules | RULE-133 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** No body.\
**Validation & business rules:** Revokes this staff session (also an enrolment-only one) and clears `__Host-msq_staff`; a customer session of the same e-mail (a separate identity, revision 3d) is not touched (ADR-038 §4).\
**Responses:** `204` Signed out. **Errors:** `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`.\
**Side effects:** Staff audit entries only (revision 3d: staff events are not written to `login_activity`; ADR-042).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-sign-in](api-sequence-diagrams.md#wave-c-staff-sign-in)

#### API-203 — Admin host: the signed-in staff member, role, permissions and session limits (CR-020 revision 3) — `GET /admin/me`

| Field | Value |
|---|---|
| Stories | US-128 |
| Requirements | FR-147, FR-132 |
| Rules | RULE-115, RULE-133 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body.\
**Validation & business rules:** Re-reads `platform.staff`; a removed staff member → `401 UNAUTHENTICATED` (the session is revoked). Does not count as activity for the idle limit (polling). Revision 3b: also answers for an enrolment-only session (`enrolmentOnly: true`) so the portal shows the app set-up screen.\
**Responses:** `200` Staff session. **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`.\
**Side effects:** Staff audit entries only (revision 3d: staff events are not written to `login_activity`; ADR-042).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-sign-in](api-sequence-diagrams.md#wave-c-staff-sign-in)

#### API-214 — Admin host: staff set-up step 1 from the one-time link: new password and confirmation; the first-set-up code is e-mailed (CR-020 revision 3b) — `POST /admin/auth/setup`

| Field | Value |
|---|---|
| Stories | US-130, US-131 |
| Requirements | FR-148 |
| Rules | RULE-134, RULE-097, RULE-098, RULE-090 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | None (public; the set-up link token) |
| Idempotent | No |
| Rate limit | 10/min per IP; 5 attempts per set-up link |

**Request:** JSON `StaffSetupRequest`: `setupToken`*, `newPassword`*, `confirmPassword`*.\
**Validation & business rules:** The set-up page `https://ADMIN_HOST/setup/<token>` (page navigation, `Referrer-Policy: no-referrer`, path redacted in request logs) opens directly at new password + confirm new password. The link (`platform.staff_invitation`, purpose `invitation` from API-181 or `reenrol` from API-218) must exist, be unused, not superseded and younger than 24 hours (P), else `410 INVITATION_INVALID` ("This link is no longer valid. Ask the platform owner for a new one", EC-240). The password follows RULE-097 / RULE-098 (every failed rule at once, `422 PASSWORD_TOO_WEAK`; `confirmPassword` compared on the server). On success the link is consumed (single use), a set-up attempt opens for 15 minutes (P) holding only a keyed hash of the new password, and a one-time `staff_setup` code is e-mailed to the invited address. This e-mailed code confirms the first set-up only; it is never accepted for staff sign-in. Nothing about the password or the login changes yet.\
**Responses:** `202` `StaffSetupChallenge` (`setupChallengeToken`, `emailHint`, `codeExpiresAt`, `resendAvailableAt`, `expiresAt`). **Errors:** `400 VALIDATION_FAILED`, `403 CSRF_CHECK_FAILED`, `410 INVITATION_INVALID`, `422 PASSWORD_TOO_WEAK`, `429 RATE_LIMITED`, `503 EMAIL_CODE_NOT_SENT`.\
**Side effects:** The link is marked used; one `auth_email_code` row and one e-mail.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-onboarding](api-sequence-diagrams.md#wave-c-staff-onboarding)

#### API-215 — Admin host: staff set-up step 2: the e-mailed code confirms the first set-up; the password is set and an enrolment-only staff session starts (CR-020 revision 3b) — `POST /admin/auth/setup/verify`

| Field | Value |
|---|---|
| Stories | US-130, US-131 |
| Requirements | FR-148 |
| Rules | RULE-134, RULE-137, RULE-090, RULE-097 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | None (public; the set-up challenge token) |
| Idempotent | No |
| Rate limit | 10/min per IP; 5 wrong codes end the attempt |

**Request:** JSON `StaffSetupVerifyRequest`: `setupChallengeToken`*, `code`*, `newPassword`* (sent again; its keyed hash must equal step 1, else `409 CONFLICT`).\
**Validation & business rules:** Wrong, expired or used code → `401 MFA_CODE_INVALID`; after 5 wrong codes or 15 minutes (P) the attempt ends and the platform owner sends a new link. ~~On success the password is set with the identity provider's admin update … (RULE-100) (P). The save result follows RULE-099 as API-128.~~ **Revision 3d (ADR-042 §5, RULE-137):** on success, in one database transaction, the staff password is stored as an Argon2id hash in `platform.staff_credential`; no Supabase user is created or changed, a customer login with the same e-mail keeps its password, app, codes and sessions, no customer alert is sent, and the answer is never `202`. The `platform.staff` row is created from the invitation (or kept for `reenrol`) with `app_enrolled_at = null`, and an **enrolment-only** staff session starts (`__Host-msq_staff`, at most 30 minutes, P) that can call only API-216, API-217, API-202 and API-203.\
**Responses:** `201` `StaffSession` with `enrolmentOnly: true` (revision 3d: no `202`). **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `422 PASSWORD_TOO_WEAK`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit `staff.setup_done` (revision 3d: nothing on the customer side).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-onboarding](api-sequence-diagrams.md#wave-c-staff-onboarding)

#### API-216 — Admin host: start the mandatory authenticator app enrolment of a staff member (new QR code) (CR-020 revision 3b) — `POST /admin/auth/app/enrol`

| Field | Value |
|---|---|
| Stories | US-130, US-131 |
| Requirements | FR-148 |
| Rules | RULE-134, RULE-094 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Enrolment-only staff session `__Host-msq_staff` (admin host) |
| Idempotent | No |
| Rate limit | 5/min per staff session |

**Request:** No body.\
**Validation & business rules:** Only an enrolment-only session whose staff identity has no verified app; otherwise `409 CONFLICT`. **Revision 3d (ADR-042 §3):** always a **new** staff TOTP factor with a new random secret (sealed with the keyring, issuer "<product> Admin"); there is no path that confirms an existing app without a new QR code (earlier unverified factors removed first); the secret is shown once and never logged (RULE-094). **Revision 3c (ADR-038 §3a, P): replacing one's own app** - a normal staff session with a fresh `X-Reauth-Token` (API-201, which may use a backup code) may also start a new factor; the old verified factor stays until API-217 confirms the new one; without the token `403 REAUTH_REQUIRED`.\
**Responses:** `200` `MfaEnableStart` (QR code). **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `409 CONFLICT`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** One unverified row in `platform.staff_totp_factor` (revision 3d; no identity-provider call).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-onboarding](api-sequence-diagrams.md#wave-c-staff-onboarding)

#### API-217 — Admin host: confirm the authenticator app with its first code; the enrolment-only session becomes a normal staff session (CR-020 revision 3b) — `POST /admin/auth/app/enrol/confirm`

| Field | Value |
|---|---|
| Stories | US-130, US-131 |
| Requirements | FR-148 |
| Rules | RULE-134, RULE-133, RULE-066 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Enrolment-only staff session `__Host-msq_staff` (admin host) |
| Idempotent | No |
| Rate limit | 5/min per staff session; 5 wrong codes end the enrolment |

**Request:** JSON `StaffAppEnrolConfirmRequest`: `factorId`, `code`*.\
**Validation & business rules:** Confirms the factor started by API-216 (`factorId`, required since revision 3d; the path without `factorId` is removed). Wrong code → `401 MFA_CODE_INVALID` (as EC-143, not towards the sign-in lockout; 5 wrong codes end the enrolment, P). On success, in one transaction: `platform.staff.app_enrolled_at` set (revision 3d: `identity.login` never touched), the enrolment-only session revoked and a normal staff session started (idle 30 minutes, at most 2 hours). **Revision 3c (owner answer to Q-10, RULE-136):** the answer carries `backupCodes`, 10 one-time backup codes shown once (any earlier **staff** set is replaced; customer codes of the same e-mail are separate; `staff.backup_codes_created`). **Replacement (P):** from a normal staff session with a fresh `X-Reauth-Token` and the `factorId` of API-216, the new factor is verified, every other factor removed, a new set returned, the session continues; audit `staff.app_replaced`, alert e-mail.\
**Responses:** `200` `StaffSession` (normal, with `backupCodes`). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `401 MFA_CODE_INVALID`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `409 CONFLICT`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit `staff.app_enrolled` (revision 3d: not written to `identity.login_activity`).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-onboarding](api-sequence-diagrams.md#wave-c-staff-onboarding)

#### API-218 — Platform owner: reset a sub-admin's lost authenticator app; forces re-enrolment through a new set-up link (CR-020 revision 3b) — `POST /admin/staff/{staffId}/authenticator-reset`

| Field | Value |
|---|---|
| Stories | US-131 |
| Requirements | FR-148, FR-133 |
| Rules | RULE-134, RULE-115, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** JSON `StaffAppResetRequest`: `reason`*; parameters `userId` (path), header `X-Reauth-Token`*, header `Idempotency-Key`*.\
**Validation & business rules:** Platform owner only (role and `PLATFORM_OWNER_STAFF_ID`); fresh re-authentication (API-201), else `403 REAUTH_REQUIRED`; reason required. The target must be an active sub-admin; the platform owner's own row → `409 PLATFORM_OWNER_PROTECTED` (revision 3c: he recovers with a backup code and replaces his app himself, API-216, API-217). In one step: every staff TOTP factor deleted (revision 3d: the secret is gone, no identity-provider call), every staff backup code deleted (revision 3c), `app_enrolled_at` cleared, every staff session revoked, any open set-up link superseded and a new set-up link (purpose `reenrol`, 24 hours, P) e-mailed; the person then sets a new password, confirms with the e-mailed code and enrols a new app (API-214..API-217) with a new QR code. A customer login with the same e-mail is never touched (revision 3d).\
**Responses:** `200` `StaffMember` with `status: app_pending`. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `404 NOT_FOUND`, `409 IDEMPOTENCY_KEY_REUSED`, `409 PLATFORM_OWNER_PROTECTED`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit `staff.app_reset` with the reason (append-only, ADR-027); e-mail to the sub-admin.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-onboarding](api-sequence-diagrams.md#wave-c-staff-onboarding)

#### API-167 — Admin portal: list and search accounts (metadata only) (CR-020) — `GET /admin/accounts`

| Field | Value |
|---|---|
| Stories | US-116 |
| Requirements | FR-132 |
| Rules | RULE-116, RULE-115 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `accounts.view` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `q`, `state`, `type`, `cursor`, `limit`.\
**Validation & business rules:** From `staff_view.account_summary` (ids, type, state, plan and subscription status, trial end, dates, name). Opening the list is not audited; opening one account is (API-169). No content (RULE-116). Staff session on the admin host (`staffCookieAuth`); `platform.staff` is re-read and the permission checked on every call (ADR-027, ADR-038 §3).\
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Accounts from the global directory. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-169 — Staff page: account details and usage numbers (no content) (CR-020) — `GET /staff/accounts/{accountId}`

| Field | Value |
|---|---|
| Stories | US-116 |
| Requirements | FR-132, FR-139 |
| Rules | RULE-116, RULE-117, RULE-124 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `accounts.view` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `accountId` (path).\
**Validation & business rules:** Runs as `msq_staff` on the `staff_view` views only (ADR-027 §2). Inserts `account.view` into the staff audit log **before** reading the view (same database); if the insert fails → `503` and nothing shown. Name, type, state, plan, subscription status and end, dates, effective limits, counts (messages, AI tokens and estimated cost, storage, files, agents, tasks, platform and provider searches this month), AI connection status and provider name; never titles, texts, file names or keys.\
**Responses:** `200` Metadata only. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-170 — Staff page: member list (CR-020) — `GET /staff/accounts/{accountId}/members`

| Field | Value |
|---|---|
| Stories | US-116 |
| Requirements | FR-132 |
| Rules | RULE-116, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `members.view` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `accountId` (path), `cursor`, `limit`.\
**Validation & business rules:** Name, e-mail, role, state, last sign-in, authenticator on or off (from `identity.login`). Audited (`members.view`) before answering.\
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Members. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-171 — Staff page: which members use which agent (counts and dates only) (CR-020) — `GET /staff/accounts/{accountId}/agent-usage`

| Field | Value |
|---|---|
| Stories | US-122 |
| Requirements | FR-142 |
| Rules | RULE-129, RULE-116, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `usage.view` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `accountId` (path), `from`, `to`, `cursor`, `limit`.\
**Validation & business rules:** From `staff_view.agent_usage` (counts from `ai_usage` and message counts, no text, no titles, no file names; EC-230). Audited (`agent_usage.view`) before answering.\
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Member, agent, message count, last used. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-172 — Staff action: activate (starts the trial), set read-only or deactivate an account (reason required) (CR-020) — `POST /staff/accounts/{accountId}/state`

| Field | Value |
|---|---|
| Stories | US-114, US-116 |
| Requirements | FR-130, FR-132 |
| Rules | RULE-120, RULE-123, RULE-117, RULE-119 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `accounts.state` |
| Idempotent | No |
| Rate limit | 30/min per session |

**Request:** JSON `AccountStateChange`: `state`*, `planId`, `period`, `expectedPriceMinor`, `reason`*; parameters `accountId` (path).\
**Validation & business rules:** Allowed transitions in ADR-032 §1 (`409 CONFLICT` otherwise; a `deleting` account cannot be changed by staff). **Activation starts the subscription** in the same definer call: the default trial plan of the account type, or `planId` when given (ADR-040 §4); the owner gets an e-mail with the trial end date and an in-app notice (RULE-120, RULE-132). A subscription is started only when the account never had one for its current type (none since `upgraded_at`); activating again after `read_only` restores the state and leaves the subscription as it is, so it never restarts a trial. A sub-admin may give only a `trial` plan here; other plans are platform owner only (SEC-079). Deactivation ends every session in the account and silences its Telegram links (EC-210). Audit entry with before/after and reason. **CR-021 (owner decision 2026-12-24):** staff never create or approve a team; it is created active by its payment (API-229). Activating an existing organization that never had a plan needs a `paid` organization plan (`planId`) with `endsAt` under the SEC-079 rules and the permission `accounts.limits` too; it creates the places. No trial for organizations. ADR-040 §8. **CR-027 (built, DEV-263):** a paid plan needs `period` (`month`, `year`) and `expectedPriceMinor`, the shown price in US cents; the server computes its own with the better discount (RULE-160) and keeps period, normal price, percentage and price with the subscription. No price for the period: `409 PRICE_MISSING`; another price than the shown one: `409 PRICE_CHANGED` with the new one as `price`, nothing is saved. Without `endsAt` a paid plan ends after one period.\
**Responses:** `200` State changed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 PRICE_MISSING`, `409 PRICE_CHANGED`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-173 — Staff action: change per-account limit overrides (reason required) (CR-020) — `PUT /staff/accounts/{accountId}/limits`

| Field | Value |
|---|---|
| Stories | US-116 |
| Requirements | FR-139 |
| Rules | RULE-124, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `accounts.limits` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `LimitsChange`: `limits`*, `reason`*; parameters `accountId` (path).\
**Validation & business rules:** Per-account **overrides** of the plan limits (`null` = follow the plan, ADR-040 §5). Lowering below current use keeps everything and refuses new items (EC-217). Individual accounts keep a seat limit of 1. A `platformSearchMonthlyLimit` override above the plan's value is platform owner only (`403 FORBIDDEN`, SEC-079). Audit with before/after and reason.\
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-174 — Platform owner only: open a customer's knowledge with a reason (CR-020) — `POST /admin/knowledge-access`

| Field | Value |
|---|---|
| Stories | US-123 |
| Requirements | FR-143 |
| Rules | RULE-130, RULE-115, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only (no permission value exists) |
| Idempotent | No |
| Rate limit | 20/hour per session |

**Request:** JSON `KnowledgeAccessRequest`: `accountId`*, `reason`*; parameters header `X-Reauth-Token`*.\
**Validation & business rules:** Only when the signed-in login is `platform.staff.role = platform_owner` **and** equals `PLATFORM_OWNER_STAFF_ID`; anyone else → `403 FORBIDDEN` and an audit entry `permission.refused` (EC-227). Reason 1..500 characters after trimming, else `422 REASON_REQUIRED` (EC-229). In one transaction: audit entry `knowledge.access_start` and a 15-minute grant (P) in `platform.knowledge_grant` bound to this staff session (SEC-077 a). Returns the grant id; no hand-off (ADR-028 amendment). Covers the account's private and shared knowledge items and knowledge files, never chats, attachments or meetings (D-W4). Needs a fresh re-authentication on the admin host (password + code, API-201, `X-Reauth-Token`), else `403 REAUTH_REQUIRED` (SEC-054).\
**Responses:** `201` Audit entry and grant written (bound to this staff session). **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `404 NOT_FOUND`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-knowledge-access](api-sequence-diagrams.md#wave-c-knowledge-access)

#### API-175 — Platform owner only: list a customer's knowledge items and files under a grant (CR-020) — `GET /staff/knowledge/items`

| Field | Value |
|---|---|
| Stories | US-123 |
| Requirements | FR-143 |
| Rules | RULE-130, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner grant |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `grantId`, `cursor`, `limit`.\
**Validation & business rules:** Through `staff_view.knowledge_read(grant, user, account, 'list')` only (ADR-028 §1.3): every knowledge item and knowledge file of the account, private and shared (D-W4). Audit `knowledge.list` written before answering; no grant row, expired grant, a grant of another staff session, other user or not the configured platform owner → `403 FORBIDDEN` (logged).\
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Titles of knowledge items and names of knowledge files. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-knowledge-access](api-sequence-diagrams.md#wave-c-knowledge-access)

#### API-176 — Platform owner only: open one knowledge item under a grant (CR-020) — `GET /staff/knowledge/items/{itemId}`

| Field | Value |
|---|---|
| Stories | US-123 |
| Requirements | FR-143 |
| Rules | RULE-130, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner grant |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `itemId` (path), `grantId`.\
**Validation & business rules:** Audit `knowledge.item_open` with the item id and the reason before answering. Any id that is not a knowledge item of that account (a message, a chat attachment, a meeting) → `403 FORBIDDEN` and `content.refused` (EC-228). Viewing changes nothing (EC-226).\
**Responses:** `200` The item (read-only). **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-knowledge-access](api-sequence-diagrams.md#wave-c-knowledge-access)

#### API-177 — Platform owner only: open one knowledge file under a grant (5-minute download link) (CR-020) — `GET /staff/knowledge/documents/{documentId}`

| Field | Value |
|---|---|
| Stories | US-123 |
| Requirements | FR-143 |
| Rules | RULE-130, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner grant |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** No body; parameters `documentId` (path), `grantId`.\
**Validation & business rules:** Only `purpose = knowledge`; a chat attachment → `403 FORBIDDEN` and `content.refused` (EC-228). Audit `knowledge.file_open` before the link is made.\
**Responses:** `200` File metadata and a 5-minute presigned download link. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-knowledge-access](api-sequence-diagrams.md#wave-c-knowledge-access)

#### API-178 — Admin portal: find a login by e-mail (CR-020) — `GET /admin/logins`

| Field | Value |
|---|---|
| Stories | US-116 |
| Requirements | FR-132 |
| Rules | RULE-123, RULE-116 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `accounts.state` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `email`.\
**Validation & business rules:** Exact match on the normalised e-mail; returns state, methods, authenticator on or off, created and last sign-in, and the list of account ids with type and role. Audited (`login.view`). Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027).\
**Responses:** `200` Matching login (exact e-mail match). **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-179 — Admin portal: deactivate or activate a login (reason required) (CR-020) — `POST /admin/logins/{userId}/state`

| Field | Value |
|---|---|
| Stories | US-116 |
| Requirements | FR-132 |
| Rules | RULE-123, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `accounts.state` |
| Idempotent | No |
| Rate limit | 30/min per session |

**Request:** JSON `LoginStateChange`: `state`*, `reason`*; parameters `userId` (path).\
**Validation & business rules:** Deactivation ends every customer and staff session of the login, sign-in answers `403 LOGIN_DEACTIVATED`; memberships and data kept; organizations the person owns keep working (EC-211). The platform owner's login cannot be deactivated (`409 PLATFORM_OWNER_PROTECTED`); the login of a person with an active `platform.staff` row can be changed only by the platform owner (`403 FORBIDDEN`, entry `permission.refused`, SEC-072). E-mail to the person (P). Audit with reason. Staff session on the admin host; the permission is checked on every call (ADR-027).\
**Responses:** `200` Changed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 PLATFORM_OWNER_PROTECTED`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-180 — Platform owner: list platform staff (CR-020) — `GET /admin/staff`

| Field | Value |
|---|---|
| Stories | US-117 |
| Requirements | FR-133 |
| Rules | RULE-115 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body.\
**Validation & business rules:** Platform owner only. Lists staff and open staff invitations with their `status` (`invited`, `app_pending`, `active`; revision 3b). Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027).\
**Responses:** `200` Staff. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-181 — Platform owner: invite a sub-admin by e-mail with a role; a one-time set-up link is e-mailed (CR-020; revision 3b) — `POST /admin/staff`

| Field | Value |
|---|---|
| Stories | US-117, US-130 |
| Requirements | FR-133, FR-148 |
| Rules | RULE-115, RULE-117, RULE-134 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 10/min per session |

**Request:** JSON `StaffCreate`: `email`*, `role`*, `permissions`, `reason`*; parameters header `X-Reauth-Token`*, header `Idempotency-Key`*.\
**Validation & business rules:** **Revision 3b (owner decision D-R2, ADR-038 §3a):** the e-mail does not need a login. The server creates a `platform.staff_invitation` (purpose `invitation`) and e-mails a one-time set-up link (`https://ADMIN_HOST/setup/<token>`, 24 hours (P), single use, stored as SHA-256); calling again for an open invitation of the same e-mail supersedes the old link and sends a new one; an e-mail that is already active staff, or a deactivated or deleting login → `409 CONFLICT`. The staff row is created when the person finishes set-up (API-215); portal access starts only after the app is enrolled (API-217). Audit `staff.invite`. Role `account_manager` or `operations`; permissions default per role (ADR-027 §1) and only from the closed list (knowledge access does not exist as a value). `platform_owner` cannot be given (`409 CONFLICT`, EC-206). Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027). Needs a fresh re-authentication on the admin host (password + app code, API-201, `X-Reauth-Token`), else `403 REAUTH_REQUIRED` (SEC-054).\
**Responses:** `201` Invitation created and set-up link e-mailed (`status: invited`). **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `409 IDEMPOTENCY_KEY_REUSED`, `409 CONFLICT`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-182 — Platform owner: change a sub-admin's role or permissions (CR-020) — `PATCH /admin/staff/{staffId}`

| Field | Value |
|---|---|
| Stories | US-117 |
| Requirements | FR-133 |
| Rules | RULE-115, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 20/min per session |

**Request:** JSON `StaffPatch`: `role`, `permissions`, `reason`*; parameters header `X-Reauth-Token`*, `userId` (path).\
**Validation & business rules:** The platform owner's own row cannot be changed (`409 PLATFORM_OWNER_PROTECTED`). Every staff session of that person is revoked (ADR-038 §3). Staff session on the admin host; the permission is checked on every call (ADR-027). Needs a fresh re-authentication on the admin host (password + code, API-201, `X-Reauth-Token`), else `403 REAUTH_REQUIRED` (SEC-054).\
**Responses:** `200` Changed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `404 NOT_FOUND`, `409 PLATFORM_OWNER_PROTECTED`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-183 — Platform owner: remove a sub-admin (CR-020) — `DELETE /admin/staff/{staffId}`

| Field | Value |
|---|---|
| Stories | US-117 |
| Requirements | FR-133 |
| Rules | RULE-115, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 20/min per session |

**Request:** No body; parameters `userId` (path), `reason`.\
**Validation & business rules:** The platform owner cannot be removed (EC-206). Staff sessions of the person end at once. Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027).\
**Responses:** `204` Removed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 PLATFORM_OWNER_PROTECTED`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-184 — Platform owner: read and filter the staff audit log (CR-020) — `GET /admin/audit-log`

| Field | Value |
|---|---|
| Stories | US-117, US-123 |
| Requirements | FR-134, FR-143 |
| Rules | RULE-117, RULE-130 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `actor`, `accountId`, `action`, `outcome`, `from`, `to`, `cursor`, `limit`.\
**Validation & business rules:** Only the platform owner (sub-admins → `403 FORBIDDEN`, logged). Knowledge-access entries are therefore visible only to him (RULE-130). Read-only: there is no endpoint to change or delete entries (NFR-035). Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027).\
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Entries, newest first. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-pages](api-sequence-diagrams.md#wave-c-staff-pages)

#### API-185 — Logs page: errors with filters and search by reference (no content) (CR-020) — `GET /admin/error-logs`

| Field | Value |
|---|---|
| Stories | US-118 |
| Requirements | FR-135 |
| Rules | RULE-125, RULE-116, RULE-094 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `errors.view` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; parameters `reference`, `accountId`, `userId`, `action`, `code`, `from`, `to`, `cursor`, `limit`.\
**Validation & business rules:** From `platform.error_log` (ADR-033): one row per group with count, first and last time; search by reference finds its group (EC-220). Kept 90 days (P). A filter on one account is audited (`errors.view`). Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027).\
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Error groups, newest first, 50 per page. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-logs](api-sequence-diagrams.md#wave-c-logs)

#### API-186 — Logs page: e-mail alert on error spikes (later, Could) (CR-020) — `PUT /admin/error-logs/alert`

| Field | Value |
|---|---|
| Stories | US-118 |
| Requirements | FR-136 |
| Rules | RULE-125 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 10/min per session |

**Request:** JSON `ErrorAlertSettings`: `enabled`*, `threshold`*, `windowMinutes`*.\
**Validation & business rules:** Default off; threshold 50 errors in 5 minutes (P); one e-mail per crossing. Built after the first Wave C build (FR-136 Could). Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027).\
**Responses:** `200` Saved. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-logs](api-sequence-diagrams.md#wave-c-logs)

#### API-204 — Plan settings: list plans with their trial length and limits (CR-020 revision 3) — `GET /admin/plans`

| Field | Value |
|---|---|
| Stories | US-127 |
| Requirements | FR-146 |
| Rules | RULE-124, RULE-132 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body; parameters `includeArchived`.\
**Validation & business rules:** Any staff member (read only; needed to activate accounts and give plans); archived plans only with `includeArchived=true`. Each plan carries the number of accounts on it. ADR-040 §1. CR-027 (built): `prices` (US cents for `month` and `year`, null = none), `discount`, and `pricesNow`, what everybody pays now.\
**Responses:** `200` Plans. **Errors:** `401 UNAUTHENTICATED`, `403 FORBIDDEN`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-plans-trials](api-sequence-diagrams.md#wave-c-plans-trials)

#### API-205 — Plan settings: create a plan (platform owner only) (CR-020 revision 3) — `POST /admin/plans`

| Field | Value |
|---|---|
| Stories | US-127 |
| Requirements | FR-146 |
| Rules | RULE-124, RULE-132 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | No |
| Rate limit | 10/min per staff session |

**Request:** JSON `PlanCreate`: `nameEn`*, `nameAr`*, `kind`*, `accountType`*, `trialDays`, `isDefaultTrial`, `limits`*, `agents`*, `prices`, `discount`; parameters header `Idempotency-Key`*.\
**Validation & business rules:** Platform owner only (`PLATFORM_OWNER_STAFF_ID` and role; anyone else `403 FORBIDDEN`, `permission.refused`). Ranges of ADR-040 §1 (`400 VALIDATION_FAILED`); `trialDays` required for `kind = trial` and refused otherwise; individual plans have `seatLimit = 1`; making a plan the default trial takes the mark from the old one (DEV-237). Audit `plan.create` with the values. CR-030: the system makes the `code` (RULE-163); there is no reason. CR-027 (built): `prices` and `discount` of a paid plan in US dollars (cents); refused for a trial (RULE-159). CR-023: `agents` sets the list; an offered or default trial plan without agents is refused (`400 VALIDATION_FAILED`, EC-277). ADR-044 §1.\
**Responses:** `201` Plan created. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT`, `409 IDEMPOTENCY_KEY_REUSED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-plans-trials](api-sequence-diagrams.md#wave-c-plans-trials)

#### API-206 — Plan settings: change a plan's name, trial length, limits or archive it (platform owner only) (CR-020 revision 3) — `PATCH /admin/plans/{planId}`

| Field | Value |
|---|---|
| Stories | US-127 |
| Requirements | FR-146 |
| Rules | RULE-124, RULE-132 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** JSON `PlanPatch`: `nameEn`, `nameAr`, `trialDays`, `isDefaultTrial`, `limits`, `prices`, `agents`, `discount`, `archived`; at least one; parameters `planId` (path).\
**Validation & business rules:** Platform owner only. New limits apply to every account on the plan from its next request; lowering never deletes or disables anything, new items are refused until the account is under the limit (EC-217, ADR-040 §5). A new `trialDays` applies to trials started afterwards. Archiving keeps the plan for accounts already on it; the last default trial plan of an account type cannot be archived (`409 CONFLICT`). Audit `plan.change` with before/after, no reason (CR-030, RULE-163). CR-023: `agents` replaces the list; accounts keep the agents they have chosen (EC-274). ADR-044 §1. CR-027 (built): `prices` changes only the periods it names; `discount` takes the place of the one there is, null ends it. Plans that customers have keep their price (EC-315).\
**Responses:** `200` Plan changed. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-plans-trials](api-sequence-diagrams.md#wave-c-plans-trials)

#### API-233 — Dashboard: totals of the whole platform (CR-022) — `GET /admin/dashboard`

| Field | Value |
|---|---|
| Stories | US-138 |
| Requirements | FR-155 |
| Rules | RULE-141, RULE-115, RULE-116 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body. Query `timeZone` (IANA, optional).\
**Validation & business rules:** Any staff member; every group only with its permission, otherwise it is left out (EC-264). `null` = not available now (EC-265), also for `attention`. At most 60 seconds old. Counts only. ADR-043 §2.\
**Responses:** `200` Totals. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-portal](api-sequence-diagrams.md#wave-c-portal)

#### API-234 — The platform's own AI connections (platform owner only) (CR-022) — `GET /admin/ai-connections`

| Field | Value |
|---|---|
| Stories | US-139 |
| Requirements | FR-157 |
| Rules | RULE-142, RULE-115 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body.\
**Validation & business rules:** Platform owner only; another staff member is refused and logged (EC-271). Never returns a key. ADR-043 §3.\
**Responses:** `200` Connections. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-portal](api-sequence-diagrams.md#wave-c-portal)

#### API-235 — Connect or replace one of the platform's own AI connections (platform owner only) (CR-022) — `PUT /admin/ai-connections/{role}`

| Field | Value |
|---|---|
| Stories | US-139 |
| Requirements | FR-157 |
| Rules | RULE-142, RULE-051, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** `PlatformAiConnectionSave`. Header `X-Reauth-Token`.\
**Validation & business rules:** Platform owner only, with a fresh re-authentication (API-201). Tests the key first; a failing test saves nothing. Stored sealed, apart from customer keys. Audit `platform_ai.change` without the key. ADR-043 §3.\
**Responses:** `200` Saved after a passing test. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `422 AI_KEY_REJECTED`, `422 AI_OUT_OF_CREDIT`, `429 RATE_LIMITED`, `429 AI_RATE_LIMITED`.\
**Side effects:** Connection stored; audit entry; one call to the provider.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-portal](api-sequence-diagrams.md#wave-c-portal)

#### API-236 — Remove one of the platform's own AI connections (platform owner only) (CR-022) — `DELETE /admin/ai-connections/{role}`

| Field | Value |
|---|---|
| Stories | US-139 |
| Requirements | FR-157 |
| Rules | RULE-142, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** No body. Header `X-Reauth-Token`.\
**Validation & business rules:** Platform owner only, with a fresh re-authentication (API-201). The sealed key is deleted. Customers are not affected (EC-272). Audit `platform_ai.change`. ADR-043 §3.\
**Responses:** `204` Removed. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `404 NOT_FOUND`.\
**Side effects:** Connection and key deleted; audit entry.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-portal](api-sequence-diagrams.md#wave-c-portal)

#### API-237 — Test one of the platform's own AI connections now (platform owner only) (CR-022) — `POST /admin/ai-connections/{role}/test`

| Field | Value |
|---|---|
| Stories | US-139 |
| Requirements | FR-157 |
| Rules | RULE-142, RULE-051 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | No |
| Rate limit | 10/min per staff session |

**Request:** No body.\
**Validation & business rules:** Platform owner only. A passing test sets the state to active, a failing one to invalid or out_of_credit. ADR-043 §3.\
**Responses:** `200` Test result. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `429 RATE_LIMITED`.\
**Side effects:** State and test time updated; one call to the provider.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-portal](api-sequence-diagrams.md#wave-c-portal)

#### API-238 — Customers' AI connections as totals per provider (CR-022) — `GET /admin/ai-connections/customers`

| Field | Value |
|---|---|
| Stories | US-139 |
| Requirements | FR-157 |
| Rules | RULE-142, RULE-116 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `accounts.view` |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body.\
**Validation & business rules:** Counts only: no account, no key, no last 4 characters. ADR-043 §3.\
**Responses:** `200` Totals. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-portal](api-sequence-diagrams.md#wave-c-portal)

#### API-239 — Catalogue: test an agent or a draft version (CR-022) — `POST /admin/catalogue/agents/{catalogueAgentId}/versions/{version}/test`

| Field | Value |
|---|---|
| Stories | US-140 |
| Requirements | FR-158 |
| Rules | RULE-143, RULE-142, RULE-113 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `catalogue.manage` |
| Idempotent | No |
| Rate limit | 20/min per staff session |

**Request:** `AgentTestRequest`.\
**Validation & business rules:** Uses only the platform's own connection, the instructions and expertise knowledge of this version, and no tools. The text is not stored or logged; tokens and cost are. 200 test messages a day for the platform (P). ADR-043 §4.\
**Responses:** `200` Answer of the agent. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 NO_AI_CONNECTION`, `422 AI_KEY_REJECTED`, `422 AI_OUT_OF_CREDIT`, `429 RATE_LIMITED`, `429 TEST_LIMIT_REACHED`, `429 AI_RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** One call to the provider; numbers in `platform.agent_test_usage`; no text stored.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-portal](api-sequence-diagrams.md#wave-c-portal)

#### API-250 — The skills of my agents (CR-032) — `GET /skills`

| Field | Value |
|---|---|
| Stories | US-161 |
| Requirements | FR-181 |
| Rules | RULE-164, RULE-114 |
| Host | Customer (`APP_HOST`); also in the workspace of the portal (API-249) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** no body.\
**Validation & business rules:** The agents this person may use and that are on. The method of a skill is never part of the answer (RULE-085).\
**Responses:** `200` list of `AgentSkill`. **Errors:** `401 UNAUTHENTICATED`, `429 RATE_LIMITED`.\
**Side effects:** none.\
**Sequence diagram:** none (one call).

#### API-251 — What my agents remember (CR-032) — `GET /memories`

| Field | Value |
|---|---|
| Stories | US-162 |
| Requirements | FR-182 |
| Rules | RULE-165 |
| Host | Customer (`APP_HOST`); also in the workspace of the portal (API-249) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** no body.\
**Validation & business rules:** Only the entries of this person in the open account, by agent, newest first.\
**Responses:** `200` `AgentMemories`. **Errors:** `401 UNAUTHENTICATED`, `429 RATE_LIMITED`.\
**Side effects:** none.\
**Sequence diagram:** none (one call).

#### API-252 — Change one memory (CR-032) — `PATCH /memories/{memoryId}`

| Field | Value |
|---|---|
| Stories | US-162 |
| Requirements | FR-182 |
| Rules | RULE-165, EC-331 |
| Host | Customer (`APP_HOST`); also in the workspace of the portal (API-249) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** `content` (1 to 300 characters).\
**Validation & business rules:** A password, code, key, card number or IBAN is refused (`422 MEMORY_NOT_ALLOWED`). A changed entry is marked `edited` and is never dropped by the limit of 200.\
**Responses:** `200` `AgentMemory`. **Errors:** `400 VALIDATION_FAILED`, `422 MEMORY_NOT_ALLOWED`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `429 RATE_LIMITED`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`.\
**Side effects:** none.\
**Sequence diagram:** none (one call).

#### API-253 — Delete one memory (CR-032) — `DELETE /memories/{memoryId}`

| Field | Value |
|---|---|
| Stories | US-162 |
| Requirements | FR-182 |
| Rules | RULE-165 |
| Host | Customer (`APP_HOST`); also in the workspace of the portal (API-249) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** no body.\
**Validation & business rules:** Deleted at once, not to the Trash.\
**Responses:** `204`. **Errors:** `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `429 RATE_LIMITED`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`.\
**Side effects:** none.\
**Sequence diagram:** none (one call).

#### API-254 — Delete everything one agent remembers (CR-032) — `DELETE /memories`

| Field | Value |
|---|---|
| Stories | US-162 |
| Requirements | FR-182 |
| Rules | RULE-165 |
| Host | Customer (`APP_HOST`); also in the workspace of the portal (API-249) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** parameter `agentId`.\
**Validation & business rules:** Only the entries of this person. Chats and knowledge stay.\
**Responses:** `204`. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `429 RATE_LIMITED`, `403 ACCOUNT_READ_ONLY`, `404 NOT_FOUND`.\
**Side effects:** none.\
**Sequence diagram:** none (one call).

#### API-255 — Switch the memory on or off (CR-032) — `PUT /memories`

| Field | Value |
|---|---|
| Stories | US-162 |
| Requirements | FR-182 |
| Rules | RULE-165 |
| Host | Customer (`APP_HOST`); also in the workspace of the portal (API-249) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 120/min per session |

**Request:** `enabled`.\
**Validation & business rules:** For this person in this account. Off: nothing is learned and nothing is used; the entries stay.\
**Responses:** `200`. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 CSRF_CHECK_FAILED`, `429 RATE_LIMITED`.\
**Side effects:** none.\
**Sequence diagram:** none (one call).

#### API-256 — Catalogue: check a version in Arabic and English (CR-032) — `POST /admin/catalogue/agents/{catalogueAgentId}/versions/{version}/language-check`

| Field | Value |
|---|---|
| Stories | US-163 |
| Requirements | FR-183 |
| Rules | RULE-166, RULE-143 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `catalogue.manage` |
| Idempotent | No |
| Rate limit | 20/min per staff session |

**Request:** no body.\
**Validation & business rules:** Two fixed questions in each language through the test of API-239; counts as four tests of the day, reserved together. ADR-046 §3.\
**Responses:** `200` `LanguageCheckResult` with the answers. **Errors:** as API-239.\
**Side effects:** Four calls to the provider; the result in `platform.catalogue_language_check`. No text is stored.\
**Sequence diagram:** none (one call).

#### API-240 — Catalogue: one agent with its versions and their knowledge (CR-023) — `GET /admin/catalogue/agents/{catalogueAgentId}`

| Field | Value |
|---|---|
| Stories | US-144 |
| Requirements | FR-162 |
| Rules | RULE-147, RULE-114 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body. Query `version` (optional).\
**Validation & business rules:** Versions newest first, with state, author and dates; instructions and knowledge items of the version in `version` (default: the draft, otherwise the current one). Names the plans that have the agent and the number of accounts that have it switched on. ADR-044 §3.\
**Responses:** `200` Agent. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-agent-training](api-sequence-diagrams.md#wave-c-agent-training)

#### API-241 — Catalogue: add a file or a text to the knowledge of a draft (CR-023) — `POST /admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge`

| Field | Value |
|---|---|
| Stories | US-144 |
| Requirements | FR-162 |
| Rules | RULE-147, RULE-011 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `catalogue.manage` |
| Idempotent | No |
| Rate limit | 30/min per staff session |

**Request:** `CatalogueKnowledgeCreate`.\
**Validation & business rules:** Only while the version is a draft, otherwise `409 CONFLICT`. `rightsConfirmed` must be true. A text is ready at once. For a file the answer has a signed upload address (15 minutes) and API-242 follows. A file that the agent already has is linked again without an upload. Limits (P): 25 MB a file, 100 items and 200 MB a version. Audit `catalogue.knowledge_add` with id, kind and size. ADR-044 §3.\
**Responses:** `201` Added. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `422 KNOWLEDGE_LIMIT_REACHED`, `422 FILE_TYPE_NOT_ALLOWED`, `422 FILE_TOO_LARGE`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Item stored and linked to the draft; audit entry.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-agent-training](api-sequence-diagrams.md#wave-c-agent-training)

#### API-242 — Catalogue: read an uploaded training file (CR-023) — `POST /admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/complete`

| Field | Value |
|---|---|
| Stories | US-144 |
| Requirements | FR-162 |
| Rules | RULE-147, RULE-011 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 30/min per staff session |

**Request:** No body.\
**Validation & business rules:** Checks size, type by content and SHA-256, extracts the text and stores it in parts, at most 60 seconds (P). A file without readable text, damaged, with a password or too slow gets the status `refused` with a reason (EC-280); that is a `200`. May be called again. ADR-044 §3.\
**Responses:** `200` The item with its new status. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** Text parts stored; status changed.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-agent-training](api-sequence-diagrams.md#wave-c-agent-training)

#### API-243 — Catalogue: take a file or text out of a draft (CR-023) — `DELETE /admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge/{knowledgeId}`

| Field | Value |
|---|---|
| Stories | US-144 |
| Requirements | FR-162 |
| Rules | RULE-147 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 30/min per staff session |

**Request:** No body.\
**Validation & business rules:** Only while the version is a draft, otherwise `409 CONFLICT`. Other versions keep it. Audit `catalogue.knowledge_remove`. ADR-044 §3.\
**Responses:** `204` Removed from the draft. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`.\
**Side effects:** Link removed; audit entry.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-agent-training](api-sequence-diagrams.md#wave-c-agent-training)

#### API-244 — Catalogue: withdraw a file or text at once from all versions (platform owner only) (CR-023) — `POST /admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/withdraw`

| Field | Value |
|---|---|
| Stories | US-144 |
| Requirements | FR-162 |
| Rules | RULE-147, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner only |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** `CatalogueDecision`. Header `X-Reauth-Token`.\
**Validation & business rules:** Platform owner only, with a fresh re-authentication (API-201). No new answer uses it from now on; its text and file are deleted. Cannot be undone. Audit `catalogue.knowledge_withdraw` with the reason. ADR-044 §3, EC-283.\
**Responses:** `200` Withdrawn. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `404 NOT_FOUND`.\
**Side effects:** Item withdrawn, text parts, links and file deleted; audit entry.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-agent-training](api-sequence-diagrams.md#wave-c-agent-training)

#### API-245 — Agents a customer has chosen, and the agents of the plan (CR-023) — `GET /admin/accounts/{accountId}/agents`

| Field | Value |
|---|---|
| Stories | US-145 |
| Requirements | FR-164 |
| Rules | RULE-146, RULE-115 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `accounts.agents` |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body.\
**Validation & business rules:** Platform owner or permission `accounts.agents`. Names and states only, no content and no usage. Logged like the account page. ADR-044 §2.\
**Responses:** `200` Agents of the account. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`.\
**Side effects:** Audit entry.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-agent-training](api-sequence-diagrams.md#wave-c-agent-training)

#### API-246 — Swap a chosen agent of a customer for another agent of the plan (CR-023) — `POST /admin/accounts/{accountId}/agents/swap`

| Field | Value |
|---|---|
| Stories | US-145 |
| Requirements | FR-164 |
| Rules | RULE-146, RULE-115, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); permission `accounts.agents` |
| Idempotent | No |
| Rate limit | 10/min per staff session |

**Request:** `AccountAgentSwap`.\
**Validation & business rules:** Platform owner or permission `accounts.agents`; anyone else is refused and logged. The old agent must be chosen, the new one must be in the plan and not chosen, neither is the Coordinator (else `409 CONFLICT`). The place moves in one step; tasks of the old agent pause; nothing is deleted. Audit `account.agent_swap` with the reason. ADR-044 §2, EC-284.\
**Responses:** `200` Swapped. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `429 RATE_LIMITED`.\
**Side effects:** Place moved, old agent off, tasks paused, notification to the owner and admins, audit entry.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-agent-training](api-sequence-diagrams.md#wave-c-agent-training)

#### API-226 — Platform settings: the automatic trial start, the daily summary and the contact address (CR-021) — `GET /admin/settings`

| Field | Value |
|---|---|
| Stories | US-127 |
| Requirements | FR-146, FR-130 |
| Rules | RULE-120, RULE-115 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body.\
**Validation & business rules:** Any staff member (read only). `automaticTrialsToday` counts the automatic starts of the current UTC day. `dailySummary`: `enabled`, `time` (Riyadh), `topics`, `language` (SEC-079, DEV-261). `contactEmail`: the address on the landing page or null (CR-031). ADR-040 §7, §12.\
**Responses:** `200` Settings. **Errors:** `401 UNAUTHENTICATED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-plans-trials](api-sequence-diagrams.md#wave-c-plans-trials)

#### API-227 — Platform settings: change the automatic trial start, the daily summary or the contact address (platform owner only) (CR-021) — `PATCH /admin/settings`

| Field | Value |
|---|---|
| Stories | US-127 |
| Requirements | FR-146, FR-130 |
| Rules | RULE-120, RULE-115 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** JSON `PlatformSettingsPatch`: `automaticTrialStart`, `automaticTrialsPerDay`, `dailySummary` (always whole: `enabled`*, `time`* at a full or half hour, `topics`* one to four, `language`*), `contactEmail` (null takes it away), `reason` (needed for everything but `contactEmail`).\
**Validation & business rules:** Platform owner only (anyone else `403 FORBIDDEN`, `permission.refused`). Applies to accounts created afterwards; waiting, running and staff-set accounts do not change (EC-253). ADR-040 §7.\
**Responses:** `200` Settings changed. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`.\
**Side effects:** Staff audit entry `setting.change` with before and after, in the same database transaction; one entry each for the trial start, the daily summary and the contact address.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-plans-trials](api-sequence-diagrams.md#wave-c-plans-trials)

#### API-228 — Plans a customer can choose (CR-021) — `GET /plans`

| Field | Value |
|---|---|
| Stories | US-136 |
| Requirements | FR-152 |
| Rules | RULE-138, RULE-124 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; `accountType`* (`individual` or `organization`).\
**Validation & business rules:** Only paid plans that are offered and not archived; for an organization plan also the limits of its member plan. No prices until Wave D. ADR-040 §8. CR-023 (when built): also the names of the agents to choose from and the number. ADR-044 §1.\
**Responses:** `200` Offered plans. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-team](api-sequence-diagrams.md#wave-c-team)

#### API-229 — Buy a plan: create my team or start a plan for my personal account (CR-021, with online payment) — `POST /me/plan-orders`

| Field | Value |
|---|---|
| Stories | US-136 |
| Requirements | FR-152, FR-154 |
| Rules | RULE-138, RULE-140, RULE-132 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 10/hour per session |

**Request:** JSON `PlanOrderInput`: `planId`*, `accountId` (my personal account) or `team` (`name`*, `description`), exactly one of the two; header `Idempotency-Key`*.\
**Validation & business rules:** The plan must be offered and fit (`400 VALIDATION_FAILED`). A person who already owns a team → `409 TEAM_ALREADY_OWNED` before any payment (EC-256). An open order is replaced. The order itself creates nothing: the team or the subscription is created only by the confirmed payment, without staff (RULE-140). Payment is not available → `503 SERVICE_UNAVAILABLE`. ADR-040 §8.\
**Responses:** `201` Order with the address of the payment page. **Errors:** `400 VALIDATION_FAILED`, `403 CSRF_CHECK_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 TEAM_ALREADY_OWNED`, `409 IDEMPOTENCY_KEY_REUSED`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.\
**Side effects:** None until the payment is confirmed.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-team](api-sequence-diagrams.md#wave-c-team)

#### API-230 — Places of the organization and their use (CR-021) — `GET /account/places`

| Field | Value |
|---|---|
| Stories | US-137 |
| Requirements | FR-153 |
| Rules | RULE-139, RULE-107 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body; header `X-Account-Id`*.\
**Validation & business rules:** Owner and admins: every place with the person or the open invitation, its part and its use of searches, tasks and tokens, whether the part was set by hand, and the totals of the team (numbers only). A member: the own place only, no totals. Individual account → `409 CONFLICT`. CR-026 (built, DEV-253). ADR-040 §9.\
**Responses:** `200` Places. **Errors:** `409 CONFLICT`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-team](api-sequence-diagrams.md#wave-c-team)

#### API-231 — Set the limits of a place (owner only) (CR-021, CR-026) — `PATCH /account/places/{placeId}`

| Field | Value |
|---|---|
| Stories | US-137 |
| Requirements | FR-153 |
| Rules | RULE-139 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `PlacePatch`: `searchPart`, `taskPart` (number or `null` = equal part), `tokenLimit` (number or `null` = no limit), at least one; header `X-Account-Id`*.\
**Validation & business rules:** Owner only. A place of another account → `404 NOT_FOUND`. A limit below the use so far is allowed and stops that member until the next month (EC-260). Parts by hand above the team's total → `400 VALIDATION_FAILED` with the number that is left (EC-307). CR-026 (built, DEV-253). ADR-040 §9.\
**Responses:** `200` The place. **Errors:** `400 VALIDATION_FAILED`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 MEMBERSHIP_ENDED`, `403 ACCOUNT_DEACTIVATED`, `403 ACCOUNT_DELETING`, `409 ACCOUNT_SWITCHED`, `429 RATE_LIMITED`.\
**Side effects:** Account activity entry `place_changed`.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-team](api-sequence-diagrams.md#wave-c-team)

#### API-232 — Withdrawn with CR-026: staff change the member plan of places (CR-021) — `PUT /admin/accounts/{accountId}/places`

| Field | Value |
|---|---|
| Stories | US-137, US-127 |
| Requirements | FR-153, FR-146 |
| Rules | RULE-139, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 30/min per staff session |

**Request:** JSON `PlacesChange`: `places`* (list of `placeId`, `memberPlanId`), `reason`*.\
**Validation & business rules:** Permission `accounts.limits`. Only member plans that are not archived. The use of the month stays with the place. The number of places changes with the plan (API-207) or the seat override (API-173). **CR-026 (DEV-253): withdrawn and removed;** only the team owner divides the limits (RULE-157).\
**Responses:** `200` Places (numbers and person ids, no content). **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `422 REASON_REQUIRED`.\
**Side effects:** Staff audit entry `place.change` with before and after, in the same database transaction.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-team](api-sequence-diagrams.md#wave-c-team)

#### API-207 — Give an account a plan, or extend or restart its trial (manual until Wave D) (CR-020 revision 3) — `PUT /admin/accounts/{accountId}/subscription`

| Field | Value |
|---|---|
| Stories | US-127 |
| Requirements | FR-146, FR-130 |
| Rules | RULE-120, RULE-132 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 30/min per staff session |

**Request:** JSON `SubscriptionChange`: `planId`*, `endsAt`, `period`, `expectedPriceMinor`, `reason`*; parameters `accountId` (path).\
**Validation & business rules:** Permission `accounts.limits`; extending or restarting a **trial**, giving an `internal` plan, and a paid plan without `endsAt` or ending more than 12 months ahead (P) are platform owner only (`403 FORBIDDEN`, `permission.refused`; SEC-079); a change by a sub-admin is listed in the daily summary e-mail to the platform owner (P). Only for an `active` account (activation itself is API-172). In one definer call (`staff_view.set_account_subscription`): the current subscription is closed (`cancelled`, or `expired` if past its end) and a new one starts on `planId` (not archived, same account type, else `400 VALIDATION_FAILED`) with `endsAt` (required for a trial: now + the plan's trial days unless given; optional for a paid plan). E-mail and in-app notice to the account owner. Audit `subscription.change` with before/after and the reason. **CR-021 (owner decision 2026-12-24):** an organization plan change keeps the places and their use; more places are added, fewer places close free ones first. No trial plan for an organization. **CR-027 (built, DEV-263):** a paid plan needs `period` (`month`, `year`) and `expectedPriceMinor`, the shown price in US cents; the server computes its own with the better discount (RULE-160) and keeps period, normal price, percentage and price with the subscription. No price for the period: `409 PRICE_MISSING`; another price than the shown one: `409 PRICE_CHANGED` with the new one as `price`, nothing is saved. Without `endsAt` a paid plan ends after one period.\
**Responses:** `200` Subscription changed. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 PRICE_MISSING`, `409 PRICE_CHANGED`, `422 REASON_REQUIRED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-plans-trials](api-sequence-diagrams.md#wave-c-plans-trials)

#### API-248 — Give one account a discount, or end it (platform owner only) (CR-027) — `PUT`, `DELETE /admin/accounts/{accountId}/discount`

| Field | Value |
|---|---|
| Stories | US-157 |
| Requirements | FR-177 |
| Rules | RULE-160, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** `PUT`: JSON `AccountDiscountChange`: `percent`* (1..100), `startsOn`*, `endsOn`* (days in Riyadh, the last one included), `reason`*. `DELETE`: parameter `reason`*; parameters `accountId` (path).\
**Validation & business rules:** Platform owner only, checked by the app and by the database (`403 FORBIDDEN`, `permission.refused`). One discount per account; a new one takes the place of the old one, which stays in the audit log. It counts for both periods of every paid plan; the better of this and the plan's discount is used, never both (EC-317). The last day may not be over. Running subscriptions keep their price. Audit `discount.change` with the old and the new discount and the reason. ADR-040 §10.\
**Responses:** `200` `AccountDiscount`; `204` Ended. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND` (also: there is no discount to end), `409 CONFLICT` (the account is being deleted), `422 REASON_REQUIRED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-plans-trials](api-sequence-diagrams.md#wave-c-plans-trials)

#### API-208 — Add an add-on (extra platform searches or extra active tasks) to an account, valid until the end of the plan period (manual until Wave D) (CR-020 revision 3; generalized in revision 3b) — `POST /admin/accounts/{accountId}/add-ons`

| Field | Value |
|---|---|
| Stories | US-126, US-132 |
| Requirements | FR-145, FR-149 |
| Rules | RULE-131, RULE-135, RULE-026 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | No |
| Rate limit | 30/min per staff session |

**Request:** JSON `AddOnGrant`: `kind`* (`searches` or `tasks`), `quantity`*, `price`* (`amountMinor`, `currency`), `reason`*; parameters `accountId` (path), header `Idempotency-Key`*.\
**Validation & business rules:** **Revision 3b (owner answer Q-8, RULE-135; was "search pack" valid 12 months):** `searches` = 1..100,000 extra platform searches, used after the monthly plan allowance, oldest add-on first (ADR-041 §3); `tasks` = 1..1,000 extra active tasks, raising the account's active-task limit for the period (ADR-040 §5). Staff set the size and the price (recorded for the manual invoice; no payment in Wave C). Permission `accounts.limits`; a search add-on above 1,000 or a task add-on above 50 (P) is platform owner only (`403 FORBIDDEN`, SEC-079). The account needs a live subscription (`403 SUBSCRIPTION_INACTIVE`); the add-on **expires with the current plan period** (`expiresAt` = the subscription's end, or the end of the current UTC month for a subscription without an end, P); unused add-ons are not carried into a new subscription. Through `staff_view.grant_addon`. E-mail to the account owner (P). Audit `addon.grant` with kind, quantity, price and the reason.\
**Responses:** `201` `AddOn`. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `403 SUBSCRIPTION_INACTIVE`, `404 NOT_FOUND`, `409 IDEMPOTENCY_KEY_REUSED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-web-search](api-sequence-diagrams.md#wave-c-web-search)

#### API-249 — Open my workspace; the first time it is made, empty (CR-028) — `POST /admin/workspace`

| Field | Value |
|---|---|
| Stories | US-158 |
| Requirements | FR-178 |
| Rules | RULE-161 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); platform owner |
| Idempotent | Yes |
| Rate limit | 30/min per staff session |

**Request:** no body.\
**Validation & business rules:** Platform owner only, checked by the app and by the database (`403 FORBIDDEN`, `permission.refused`). Repeated or parallel requests give the same workspace (EC-321). Within 30 days after the role ended and came back, it is opened again. The admin host then serves a closed list of 54 customer requests for this account (ADR-045 §3, `src/lib/host-guard.ts`): chat, knowledge with files, Coordinator, notifications, the Trash entries of these with "Restore", transcription, the live token and the transfer notice. There the staff session decides on every request; a customer cookie is never read, and `X-Account-Id` is the `accountId` of this answer. Everything else of the customer API stays `404` on the admin host.\
**Responses:** `200` `Workspace`. **Errors:** `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `409 CONFLICT` (its deletion is already running), `429 RATE_LIMITED`.\
**Side effects:** The first time: an account of the type `platform` with all published agents. It is in no list and no number of customers.\
**Sequence diagram:** none (one call).

#### API-209 — Web search usage across accounts for a month (counts only) (CR-020 revision 3) — `GET /admin/search-usage`

| Field | Value |
|---|---|
| Stories | US-126 |
| Requirements | FR-145 |
| Rules | RULE-131, RULE-116 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 60/min per staff session |

**Request:** No body; parameters `month`, `atLeastPercent`, `cursor`, `limit`.\
**Validation & business rules:** Permission `usage.view` (the platform owner always). Per account: platform searches used and the limit, add-on searches left (until the plan period end), provider searches (counted, billed to the customer), and the share of the limit used; totals for the month (for the Tavily cost). Counts only: no queries, no results (RULE-116). Sorted by share used, highest first. ADR-041 §4.\
**CR-045 (RULE-198):** `page` (from 1, not together with `cursor`) gives a numbered page with `paging` (`page`, `pages`, `total`); a page after the last one gives the last one. `limit` is 1–100.  
**Responses:** `200` Usage per account. **Errors:** `401 UNAUTHENTICATED`, `403 FORBIDDEN`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-web-search](api-sequence-diagrams.md#wave-c-web-search)

### 3.23 Agent catalogue with owner approval (CR-020, admin host)

#### API-187 — Catalogue: list agents (CR-020) — `GET /admin/catalogue/agents`

| Field | Value |
|---|---|
| Stories | US-113 |
| Requirements | FR-127 |
| Rules | RULE-114 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 60/min per session |

**Request:** No body.\
**Validation & business rules:** Includes disabled and restricted agents with their allow-list size. Staff session on the admin host (`staffCookieAuth`, ADR-038 §3); `platform.staff` is re-read and the permission checked on every call (ADR-027).\
**Responses:** `200` Agents. **Errors:** `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

#### API-188 — Catalogue: create an agent (CR-020) — `POST /admin/catalogue/agents`

| Field | Value |
|---|---|
| Stories | US-113 |
| Requirements | FR-127 |
| Rules | RULE-114, RULE-067, RULE-006, RULE-047 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 20/min per session |

**Request:** JSON `CatalogueAgentCreate`: `name`*, `aliases`, `role`*, `instructions`*, `defaultModel`, `visibility`, `reason`*; parameters header `Idempotency-Key`*.\
**Validation & business rules:** Names and aliases unique across the catalogue (RULE-006 normalisation); instructions ≤ 8,000 characters. CR-020 revision 3 (D-W2): the agent is created **disabled and not visible**, with its first version as a draft; a sub-admin's draft is submitted for approval and the platform owner gets an e-mail; it reaches customers only when the platform owner publishes it (API-212). Audit with reason. Staff session on the admin host; `catalogue.manage` checked on every call (ADR-027).\
**Responses:** `201` Created (version 1) and queued for publishing. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `409 IDEMPOTENCY_KEY_REUSED`, `409 AGENT_NAME_TAKEN`, `422 INSTRUCTIONS_TOO_LONG`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

#### API-189 — Catalogue: switch an agent on or off, open it to plans or keep it for chosen accounts (CR-020) — `PATCH /admin/catalogue/agents/{catalogueAgentId}`

| Field | Value |
|---|---|
| Stories | US-113 |
| Requirements | FR-127 |
| Rules | RULE-114, RULE-068 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** JSON `CatalogueAgentPatch`: `enabled`, `visibility`, `reason`*; parameters `catalogueAgentId` (path).\
**Validation & business rules:** Platform owner only (`403 FORBIDDEN` for a sub-admin). Names, aliases, role, notice and instructions belong to a version (API-190; DEV-235). Disabling stops mentions and pauses the tasks of that agent in every account (EC-203); history and the customers' places are kept. An agent without a published version cannot be switched on, and one that is in a plan list cannot become restricted (`409 CONFLICT`).\
**Responses:** `200` Changed. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `422 COORDINATOR_CANNOT_BE_DISABLED`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

#### API-190 — Catalogue: save new instructions as a draft version and submit it for approval (CR-020) — `POST /admin/catalogue/agents/{catalogueAgentId}/versions`

| Field | Value |
|---|---|
| Stories | US-113 |
| Requirements | FR-127 |
| Rules | RULE-114, RULE-047 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 20/min per session |

**Request:** JSON `CatalogueVersionCreate`: `nameEn`*, `nameAr`*, `roleEn`*, `roleAr`*, `aliases`*, `disclaimer`, `instructions`*, `submit`, `reason`*; parameters `catalogueAgentId` (path).\
**Validation & business rules:** Append-only versions; one open draft per agent, and saving again replaces it; a version that waits for approval cannot be changed (`409 CONFLICT`). CR-020 revision 3 (D-W2): a new version is saved as `draft`; with `submit = true` (default) it becomes `pending_approval` and the platform owner gets an e-mail (agent name, author, link to the admin host; no instructions in the e-mail). It applies to customers only after the platform owner publishes it (API-212), from the next reply in every account (EC-203). Staff session on the admin host; `catalogue.manage` checked on every call (ADR-027).\
**Responses:** `201` The draft. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 AGENT_NAME_TAKEN`, `422 INSTRUCTIONS_TOO_LONG`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

#### API-212 — Catalogue: publish a version to every account (platform owner only) (CR-020 revision 3) — `POST /admin/catalogue/agents/{catalogueAgentId}/versions/{version}/publish`

| Field | Value |
|---|---|
| Stories | US-129 |
| Requirements | FR-127 |
| Rules | RULE-114 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** JSON `CatalogueDecision`: `reason`*; parameters `catalogueAgentId` (path), `version` (path), header `X-Reauth-Token`*.\
**Validation & business rules:** Platform owner only (role and `PLATFORM_OWNER_STAFF_ID`; anyone else `403 FORBIDDEN`, `permission.refused`). Needs a fresh re-authentication (API-201, `X-Reauth-Token`), else `403 REAUTH_REQUIRED` (SEC-065). The version must be `draft` or `pending_approval` (else `409 CONFLICT`); it becomes `published` and current, applies from the next reply in every account (EC-203); a first published version makes a new agent visible (still disabled until the owner enables it, API-189). E-mail to the author when it is a sub-admin. Audit `catalogue.publish` with the version numbers. ADR-029 amendment (D-W2). CR-023: publishes all texts of the version; the body carries the `revision` that was read, another one is refused (`409 CONFLICT`). With part B2 (when built): together with the knowledge of the version; every item must be ready (`409 CONFLICT`, EC-281). An older `published` version can be published again. ADR-044 §3.\
**Responses:** `200` Published. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 REAUTH_REQUIRED`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `409 KNOWLEDGE_NOT_READY`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

#### API-213 — Catalogue: reject a version waiting for approval (platform owner only) (CR-020 revision 3) — `POST /admin/catalogue/agents/{catalogueAgentId}/versions/{version}/reject`

| Field | Value |
|---|---|
| Stories | US-129 |
| Requirements | FR-127 |
| Rules | RULE-114 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host) |
| Idempotent | Yes |
| Rate limit | 10/min per staff session |

**Request:** JSON `CatalogueDecision`: `reason`*; parameters `catalogueAgentId` (path), `version` (path).\
**Validation & business rules:** Platform owner only. The version must be `pending_approval` (else `409 CONFLICT`); it becomes `rejected` with the reason (1..500 characters, required), the live version stays. E-mail to the author. Audit `catalogue.reject`. ADR-029 amendment (D-W2).\
**Responses:** `200` Rejected. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `409 CONFLICT`, `422 REASON_REQUIRED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

#### API-191 — Catalogue: delete an agent (CR-020) — `DELETE /admin/catalogue/agents/{catalogueAgentId}`

| Field | Value |
|---|---|
| Stories | US-113 |
| Requirements | FR-127 |
| Rules | RULE-114, RULE-067 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 10/min per session |

**Request:** No body; parameters `catalogueAgentId` (path), `reason`.\
**Validation & business rules:** Platform owner only (D-W2; a sub-admin → `403 FORBIDDEN`). The Coordinator cannot be deleted. In each account the agent row is disabled and its tracking tasks stop; knowledge scoped only to it goes to the Trash as today (DEV-20); messages keep the agent name. Staff session on the admin host (ADR-027).\
**Responses:** `204` Deleted (soft) and queued for publishing. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `422 BUILTIN_AGENT_NOT_DELETABLE`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

#### API-192 — Catalogue: accounts allowed to use a restricted agent (CR-020) — `PUT /admin/catalogue/agents/{catalogueAgentId}/accounts`

| Field | Value |
|---|---|
| Stories | US-113 |
| Requirements | FR-127, FR-128 |
| Rules | RULE-114, RULE-128 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Staff session `__Host-msq_staff` (admin host); `catalogue.manage` |
| Idempotent | Yes |
| Rate limit | 20/min per session |

**Request:** JSON `CatalogueAgentAccounts`: `accountIds`*, `reason`*; parameters `catalogueAgentId` (path).\
**Validation & business rules:** Platform owner only (D-W2). For `visibility = restricted` (for example account 1's former custom agents, RULE-128). Staff session on the admin host (ADR-027).\
**Responses:** `200` Saved and queued for publishing. **Errors:** `400 VALIDATION_FAILED`, `401 SESSION_IDLE_TIMEOUT`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `403 CSRF_CHECK_FAILED`, `404 NOT_FOUND`, `422 REASON_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit entry (append-only, ADR-027), written in the same database transaction; for views it is written before the answer and the call fails closed when it cannot be written.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-catalogue-approval](api-sequence-diagrams.md#wave-c-catalogue-approval)

### 3.24 Deferred, not in Wave C (CR-020 revision 3)

These ids stay reserved and are never reused. The owner's decisions of 2026-12-18 removed them from Wave C (CR-020 §12).

| API | Was | Why deferred |
|---|---|---|
| API-132, API-133, API-134 | Google or Microsoft sign-in, callback, finish sign-up | No SSO at launch (ADR-039) |
| API-141, API-142, API-143 | Settings → Security: sign-in methods, link, remove | Only e-mail and password exist (ADR-039) |
| API-138 | Regional host: redeem a hand-off code | One EU region and one customer host (ADR-037) |
| API-168 | Admin portal: open an account's staff pages in its region | Staff pages are served by the admin host itself (ADR-038) |
| API-193..API-197 | Signed calls between the regions and the global plane | No second region, no global plane (ADR-037) |

### 3.25 Changes to existing endpoints (CR-020)

These changes apply when the Wave C slices are built. Until then the endpoints behave as described above.

| API | Change | ADR |
|---|---|---|
| API-001..API-129 (customer endpoints) | Served by the customer host `APP_HOST` (revision 3: one EU deployment, no regional host); need `__Host-msq_session` and `X-Account-Id`; run inside `withAccountContext()` (role `msq_app`); answer `409 ACCOUNT_SWITCHED`, `403 MEMBERSHIP_ENDED`, the account state codes and, for writes, `403 SUBSCRIPTION_INACTIVE` (ADR-040). Idle sign-out after 30 minutes (RULE-065). Owner-only actions in an organization (settings that belong to the account, API-104 "Delete everything" for the whole account) need the role named in each row below | ADR-022, ADR-038, ADR-032, ADR-040 |
| API-002, API-003, API-120, API-125..API-129 | Customer host only; on success they create the customer session with the last used account as the active account (no hand-off, revision 3). A deactivated login → `403 LOGIN_DEACTIVATED`. Staff use API-198, API-199 on the admin host instead (authenticator app code only, revision 3b); a customer sign-in never creates a staff session | ADR-038 |
| API-004, API-005, API-007, API-117..API-119, API-121..API-124 | Login-level (password, authenticator app, e-mailed codes, re-authentication, the Supabase e-mail hook): customer host, keyed by user, never by account. The re-authentication grant of API-007 is bound to the customer session and is checked in the same deployment (SEC-064 moot, revision 3). Staff re-authenticate with API-201 on the admin host; a customer re-authentication token is never accepted there. Revision 3b: API-117 refuses to switch the app off for a login with an active staff row (`403 AUTHENTICATOR_APP_REQUIRED`, RULE-134) | ADR-038, ADR-007 |
| API-006 | Signs out the customer session only; the staff session on the admin host is separate and ends with API-202 | ADR-038 |
| API-008 `GET /me` | Adds `activeAccountId` (the customer session's active account) and `platformRole`; `role` is the role in the active account (`owner`, `admin`, `member`) | ADR-025 |
| API-014..API-021 | A connection is either the account's (owner and admins) or a member's own (`owner_user_id`, allowed by API-160); the reply uses the resolver of ADR-031 | ADR-031 |
| API-024 | Members see only their own usage; owner and admins may filter `byMember` | ADR-022 |
| API-026..API-033 | Agents come from the platform catalogue: customers cannot create, rename, delete or change instructions of catalogue agents (`403 FORBIDDEN`, RULE-114); they may still choose the colour (API-114) and, in an organization, availability (API-161/162) | ADR-029 |
| API-034..API-043, API-060..API-092 | Threads, daily reports, tracking tasks, reminders, tasks, notes, agenda and meetings are private to the member who created them (`owner_user_id`; Coordinator items private by default, P) | ADR-022, ADR-030 |
| API-044 | Realtime topics become `thread:<accountId>:<threadId>` and `notifications:<accountId>:<userId>`; the token carries the account and user; deltas batched 300 ms (P) | ADR-022, ADR-035 |
| API-046..API-059, API-110..API-112 | Knowledge items and knowledge files carry a sharing scope (`private`, `members`, `account`; API-163, API-164); names are unique per scope | ADR-030 |
| API-097..API-100 | One Telegram bot (EU only, revision 3); a link belongs to one member in one account | ADR-012 amendment |
| API-021, API-030..API-033 (agent settings and chat) | Each agent has a web search mode (API-211: `auto` default, `provider`, `platform`, `off`); platform searches count against the plan limit and search add-ons, at the limit the reply carries `PLATFORM_SEARCH_LIMIT_REACHED` and the agent answers without search (RULE-131) | ADR-041 |
| API-102, API-103 | Export kinds: a member exports their own data; the account owner exports the account | ADR-030 |
| API-104 | In an organization "Delete everything" for the whole account is owner-only; a member deletes only their own private data | ADR-030 |
| API-003, API-007, API-117, API-119, API-124, API-127 | **Revision 3c (RULE-136, ADR-004 amendment):** API-119 also returns `backupCodes` (10 codes, shown once; an earlier set is replaced). API-003, API-007, API-124 and API-127 accept `method: backup_code` with one unused backup code while the app is on (single use; wrong, used or old-set → `401 MFA_CODE_INVALID`, counted towards RULE-066; alert e-mail; `login_activity` `mfa_backup_code_used`; staff audit `staff.backup_code_used` for a staff login). API-117 deletes every backup code of the login in its transaction. API-119 and API-217 never accept a backup code | ADR-004, ADR-038 §3a |

### 3.26 Backup codes for the authenticator app (CR-020 revision 3c, both hosts)

Owner answer to Q-10 of 2026-12-18 22:29 UTC: every login that uses the authenticator app gets 10 one-time backup codes, shown once when the
app is turned on (API-119 on the customer host, API-217 on the admin host). They belong to the login, so the same set works on both hosts.
Rules: RULE-136; design: [ADR-004](adr/ADR-004-auth.md) amendment CR-020 revision 3c and [ADR-038](adr/ADR-038-customer-and-staff-hosts-and-sessions.md) §3a;
data: `identity.mfa_backup_code` ([data-model.md §2.12.2](data-model.md)). The codes are never logged and never returned after their one display
(RULE-094). No new error code.

#### API-219 — How many backup codes are left (CR-020 revision 3c) — `GET /auth/mfa/backup-codes`

| Field | Value |
|---|---|
| Stories | US-133 |
| Requirements | FR-150 |
| Rules | RULE-136, RULE-091 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session`; login level (no `X-Account-Id`) |
| Idempotent | Yes |
| Rate limit | 30/min per session |

**Request:** None.\
**Validation & business rules:** Answers whether the app is on and how many codes of the current set are unused; never the codes. A login that turned the app on before revision 3c has `remaining: 0` and `createdAt: null` until it makes a set (API-220). `lowWarning` is true at 2 or fewer (P).\
**Responses:** `200` `BackupCodeStatus`. **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-backup-codes](api-sequence-diagrams.md#wave-c-backup-codes)

#### API-220 — Make a new set of 10 backup codes; the old set stops working at once (CR-020 revision 3c) — `POST /auth/mfa/backup-codes`

| Field | Value |
|---|---|
| Stories | US-133 |
| Requirements | FR-150 |
| Rules | RULE-136, RULE-094, RULE-134 |
| Host | Customer (`APP_HOST`) |
| Auth | Customer session `__Host-msq_session` + `X-Reauth-Token` (API-007, 5 minutes) |
| Idempotent | No |
| Rate limit | 5/min per session |

**Request:** No body; header `X-Reauth-Token`*.\
**Validation & business rules:** Without a fresh re-authentication `403 REAUTH_REQUIRED`; app off `409 CONFLICT`. In one transaction (the `identity.login` row locked) every code of the login is deleted and 10 new keyed hashes (HMAC-SHA-256, keyring-derived key) are stored with a new `set_id`; the codes are returned once with `Cache-Control: no-store`. ~~A login with an active `platform.staff` row → `403 AUTHENTICATOR_APP_REQUIRED`.~~ Revision 3d (ADR-042): removed; this makes only customer codes, which never open the admin host.\
**Responses:** `200` `BackupCodeSet`. **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `403 AUTHENTICATOR_APP_REQUIRED`, `409 CONFLICT`, `429 RATE_LIMITED`.\
**Side effects:** `login_activity` `mfa_backup_codes_created` (reason `regenerated`); no e-mail (P).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-backup-codes](api-sequence-diagrams.md#wave-c-backup-codes)

#### API-221 — Admin host: how many backup codes the staff member has left (CR-020 revision 3c) — `GET /admin/auth/backup-codes`

| Field | Value |
|---|---|
| Stories | US-133, US-134 |
| Requirements | FR-150, FR-148 |
| Rules | RULE-136, RULE-134 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Normal staff session `__Host-msq_staff` |
| Idempotent | Yes |
| Rate limit | 30/min per staff session |

**Request:** None.\
**Validation & business rules:** As API-219 for the staff member's **staff** codes (revision 3d: `platform.staff_backup_code`, a separate set from any customer codes of the same e-mail). An enrolment-only session → `403 AUTHENTICATOR_APP_REQUIRED`.\
**Responses:** `200` `BackupCodeStatus`. **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 AUTHENTICATOR_APP_REQUIRED`, `429 RATE_LIMITED`.\
**Side effects:** None.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-backup-codes](api-sequence-diagrams.md#wave-c-backup-codes)

#### API-222 — Admin host: make a new set of 10 backup codes (CR-020 revision 3c) — `POST /admin/auth/backup-codes`

| Field | Value |
|---|---|
| Stories | US-133, US-134 |
| Requirements | FR-150, FR-148 |
| Rules | RULE-136, RULE-134, RULE-094, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Normal staff session `__Host-msq_staff` + `X-Reauth-Token` (API-201: password + app code or a backup code) |
| Idempotent | No |
| Rate limit | 5/min per staff session |

**Request:** No body; header `X-Reauth-Token`*.\
**Validation & business rules:** Enrolment-only session → `403 AUTHENTICATOR_APP_REQUIRED`; no fresh staff re-authentication → `403 REAUTH_REQUIRED`; app off → `409 CONFLICT`. Same rules as API-220 on the staff table (revision 3d). The only place where staff codes are made.\
**Responses:** `200` `BackupCodeSet`. **Errors:** `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `403 AUTHENTICATOR_APP_REQUIRED`, `409 CONFLICT`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit `staff.backup_codes_created` (reason `regenerated`).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-backup-codes](api-sequence-diagrams.md#wave-c-backup-codes)

### 3.27 Separate staff identities and staff password change and reset (CR-020 revision 3d, admin host)

Owner decisions of 2026-12-18 22:44 UTC (ADR-042, RULE-137, FR-151, US-135, EC-248..EC-251): a staff login and a customer login are
**separate identities**, also for the same e-mail. The customer endpoints keep Supabase Auth and `identity.*`; the staff endpoints use only
`platform.staff`, `platform.staff_credential` (Argon2id with a keyring pepper), `platform.staff_totp_factor` (secret sealed with the keyring,
each code once), `platform.staff_backup_code` and `platform.staff_lockout` (per e-mail, RULE-066 numbers). Re-enabling the authenticator app
always makes a new secret and a new code set, on both hosts (EC-250).

| Endpoint | Change in revision 3d |
|---|---|
| API-117, API-118, API-220 | Customer host: no staff rule any more (no `403 AUTHENTICATOR_APP_REQUIRED`); API-117 deletes the factor and codes, API-118 always enrols a new secret |
| API-104, API-179 | Customer logins only; a staff identity with the same e-mail is not affected; the platform-owner-only rule for "logins of staff" (SEC-072) is no longer needed |
| API-181..API-183, API-218 | Paths take `{staffId}` (the staff id); `StaffMember.userId` → `staffId`; API-181 ignores customer logins |
| API-198..API-203 | Staff credential tables only, staff lockout counter; no `login_activity` and no `permission.refused` for customer passwords; `StaffSession.userId` → `staffId` |
| API-214..API-217 | API-215 writes only the staff credential (never `202`, no customer change); API-216 always a new secret; API-217 needs `factorId` |
| API-221, API-222 | Staff codes only (`platform.staff_backup_code`) |

#### API-223 — Admin host: change the staff password (CR-020 revision 3d) — `POST /admin/auth/password`

| Field | Value |
|---|---|
| Stories | US-135 |
| Requirements | FR-151, FR-148 |
| Rules | RULE-137, RULE-097, RULE-098, RULE-134, RULE-117 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | Normal staff session `__Host-msq_staff` + `X-Reauth-Token` (API-201: staff password + app code or a staff backup code) |
| Idempotent | No |
| Rate limit | 5/min per staff session |

**Request:** JSON `StaffPasswordChangeRequest`: `newPassword`*, `confirmPassword`*; header `X-Reauth-Token`*.\
**Validation & business rules:** Enrolment-only session → `403 AUTHENTICATOR_APP_REQUIRED`; no fresh staff re-authentication → `403 REAUTH_REQUIRED`. RULE-097 / RULE-098 as API-124 (every failed rule at once, `422 PASSWORD_TOO_WEAK`; `same_as_current` against the staff hash). One transaction: new Argon2id hash in `platform.staff_credential`, every **other** staff session of this staff member revoked (this one continues). A customer login with the same e-mail is not touched (EC-249). No identity-provider call.\
**Responses:** `204`. **Errors:** `400 VALIDATION_FAILED`, `401 UNAUTHENTICATED`, `401 SESSION_IDLE_TIMEOUT`, `403 CSRF_CHECK_FAILED`, `403 REAUTH_REQUIRED`, `403 AUTHENTICATOR_APP_REQUIRED`, `422 PASSWORD_TOO_WEAK`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit `staff.password_changed`; alert e-mail to the staff address.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-password-reset](api-sequence-diagrams.md#wave-c-staff-password-reset)

#### API-224 — Admin host: forgotten staff password, step 1: e-mail a reset code (CR-020 revision 3d) — `POST /admin/auth/password-reset`

| Field | Value |
|---|---|
| Stories | US-135 |
| Requirements | FR-151 |
| Rules | RULE-137, RULE-090, RULE-134, RULE-066 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | None (public) |
| Idempotent | No |
| Rate limit | 5/min per IP; RULE-090 per e-mail (60 s between codes, 5 per 60 minutes) |

**Request:** JSON `StaffPasswordResetRequest`: `email`*.\
**Validation & business rules:** Always `202` with a `resetChallengeToken`, after the same constant minimum time, whatever the e-mail. A one-time `staff_reset` code (15 minutes, P) is e-mailed only to an **active staff member with an enrolled app** that is not locked; any other e-mail gets a token that can never succeed. Calling again re-sends a code within RULE-090 and supersedes the open reset. The customer reset is API-125..API-128 and never sees this one.\
**Responses:** `202` `StaffPasswordResetChallenge`. **Errors:** `400 VALIDATION_FAILED`, `403 CSRF_CHECK_FAILED`, `429 RATE_LIMITED`.\
**Side effects:** One `platform.staff_password_reset` row and one e-mail (only for an eligible staff member).\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-password-reset](api-sequence-diagrams.md#wave-c-staff-password-reset)

#### API-225 — Admin host: forgotten staff password, step 2: e-mailed code plus app code or staff backup code, new password (CR-020 revision 3d) — `POST /admin/auth/password-reset/complete`

| Field | Value |
|---|---|
| Stories | US-135 |
| Requirements | FR-151, FR-150 |
| Rules | RULE-137, RULE-134, RULE-136, RULE-066, RULE-097, RULE-098 |
| Host | Admin (`ADMIN_HOST`) |
| Auth | None (public; the reset challenge) |
| Idempotent | No |
| Rate limit | 10/min per IP; 5 wrong attempts end the reset; failures count on the staff lockout counter |

**Request:** JSON `StaffPasswordResetCompleteRequest`: `resetChallengeToken`*, `emailCode`*, `method`* (`totp` or `backup_code`), `code`*, `newPassword`*, `confirmPassword`*.\
**Validation & business rules:** **Both** the e-mailed code and the staff app code (or one staff backup code) must be right, so a mailbox alone never resets a staff password (D-R2). Any wrong part, an expired, used or dummy challenge → the same `401 MFA_CODE_INVALID`, counted. RULE-097 / RULE-098 → `422 PASSWORD_TOO_WEAK`. On success, in one transaction: new Argon2id hash, the reset row and a used backup code consumed, every staff session revoked; no session is started (sign in with API-198, API-199). Without the app and without codes the platform owner uses API-218 (EC-251).\
**Responses:** `204`. **Errors:** `400 VALIDATION_FAILED`, `401 MFA_CODE_INVALID`, `403 CSRF_CHECK_FAILED`, `422 PASSWORD_TOO_WEAK`, `423 AUTH_LOCKED`, `429 RATE_LIMITED`.\
**Side effects:** Staff audit `staff.password_reset` (and `staff.backup_code_used`); alert e-mail.\
**Sequence diagram:** [api-sequence-diagrams.md#wave-c-staff-password-reset](api-sequence-diagrams.md#wave-c-staff-password-reset)

## 4. Endpoint index

| API | Method | Path | Stories |
|---|---|---|---|
| API-001 | GET | `/health` | US-031 |
| API-002 | POST | `/auth/sign-in` | US-001 |
| API-003 | POST | `/auth/mfa/verify` | US-001 |
| API-004 | POST | `/auth/mfa/enroll` | US-001 |
| API-005 | POST | `/auth/mfa/enroll/confirm` | US-001 |
| API-006 | POST | `/auth/sign-out` | US-001 |
| API-007 | POST | `/auth/reauthenticate` | US-056, US-002 |
| API-008 | GET | `/me` | US-001, US-065 |
| API-009 | GET | `/settings` | US-026, US-050, US-051, US-052, US-024, US-006, US-043, US-063 |
| API-010 | PATCH | `/settings` | US-026, US-050, US-051, US-052, US-024, US-006, US-043, US-010, US-030, US-063 |
| API-011 | GET | `/settings/notification-preferences` | US-039 |
| API-012 | PUT | `/settings/notification-preferences` | US-039 |
| API-013 | GET | `/settings/processors` | US-005 |
| API-014 | GET | `/ai/connections` | US-002, US-003, US-004 |
| API-015 | POST | `/ai/connections` | US-002, US-004 |
| API-016 | POST | `/ai/connections/openrouter/start` | US-003 |
| API-017 | GET | `/ai/connections/openrouter/callback` | US-003 |
| API-018 | PATCH | `/ai/connections/{connectionId}` | US-004 |
| API-019 | DELETE | `/ai/connections/{connectionId}` | US-002 |
| API-020 | POST | `/ai/connections/{connectionId}/test` | US-004 |
| API-021 | GET | `/ai/models` | US-010 |
| API-022 | POST | `/privacy/data-transfer-acknowledgements` | US-005 |
| API-023 | GET | `/privacy/data-transfer-acknowledgements` | US-005 |
| API-024 | GET | `/usage/summary` | US-049, US-006, US-070 |
| API-025 | PUT | `/usage/model-prices` | US-006 |
| API-026 | GET | `/agents` | US-007, US-009, US-014, US-066 |
| API-027 | POST | `/agents` | US-008 |
| API-028 | GET | `/agents/{agentId}` | US-009 |
| API-029 | PATCH | `/agents/{agentId}` | US-009, US-010 |
| API-030 | DELETE | `/agents/{agentId}` | US-009, US-067 |
| API-031 | GET | `/agents/{agentId}/instruction-versions` | US-047 |
| API-032 | POST | `/agents/{agentId}/instruction-versions` | US-047 |
| API-033 | POST | `/agents/{agentId}/instruction-versions/{versionId}/restore` | US-047 |
| API-034 | GET | `/threads` | US-011, US-012, US-069, US-182 |
| API-035 | POST | `/threads` | US-011 |
| API-036 | GET | `/threads/{threadId}` | US-011 |
| API-037 | PATCH | `/threads/{threadId}` | US-011, US-024, US-069 |
| API-038 | DELETE | `/threads/{threadId}` | US-012, US-067 |
| API-039 | POST | `/threads/{threadId}/restore` | US-012, US-061, US-067 |
| API-040 | GET | `/threads/{threadId}/messages` | US-013, US-023, US-053 |
| API-041 | POST | `/threads/{threadId}/messages` | US-013, US-014, US-015, US-016, US-017, US-019, US-020, US-023, US-051, US-053, US-054, US-028, US-021 |
| API-042 | POST | `/threads/{threadId}/turns/{turnId}/stop` | US-013, US-017 |
| API-043 | POST | `/messages/{messageId}/retry` | US-004 |
| API-044 | POST | `/realtime/token` | US-013 |
| API-045 | PUT | `/messages/{messageId}/rating` | US-048 |
| API-046 | POST | `/documents/upload-url` | US-019, US-046, US-058, US-060, US-061 |
| API-047 | POST | `/documents/{documentId}/complete` | US-019, US-046 |
| API-048 | GET | `/documents/{documentId}` | US-019 |
| API-049 | GET | `/documents` | US-019, US-046, US-058 |
| API-050 | DELETE | `/documents/{documentId}` | US-019, US-058, US-061, US-067 |
| API-051 | GET | `/kb/items` | US-022 |
| API-052 | POST | `/kb/items` | US-022, US-025 |
| API-053 | GET | `/kb/items/{kbItemId}` | US-022 |
| API-054 | PATCH | `/kb/items/{kbItemId}` | US-022, US-059 |
| API-055 | DELETE | `/kb/items/{kbItemId}` | US-022, US-067 |
| API-056 | POST | `/kb/items/from-document` | US-046, US-019, US-058 |
| API-057 | GET | `/kb/proposals` | US-027, US-048, US-058, US-062 |
| API-058 | POST | `/kb/proposals/{proposalId}/decision` | US-027, US-048, US-025, US-062 |
| API-059 | POST | `/kb/proposals/bulk-decision` | US-027 |
| API-060 | GET | `/daily-reports` | US-026 |
| API-061 | GET | `/daily-reports/{reportId}` | US-026, US-027 |
| API-062 | POST | `/daily-reports/send-now` | US-026 |
| API-063 | GET | `/scheduled-tasks` | US-028 |
| API-064 | POST | `/scheduled-tasks` | US-028, US-030 |
| API-065 | PATCH | `/scheduled-tasks/{taskId}` | US-028 |
| API-066 | DELETE | `/scheduled-tasks/{taskId}` | US-028, US-067 |
| API-067 | GET | `/scheduled-tasks/{taskId}/runs` | US-029, US-031 |
| API-068 | GET | `/reminders` | US-033 |
| API-069 | POST | `/reminders/parse` | US-033 |
| API-070 | POST | `/reminders` | US-033 |
| API-071 | PATCH | `/reminders/{reminderId}` | US-033 |
| API-072 | POST | `/reminders/{reminderId}/actions` | US-033 |
| API-073 | DELETE | `/reminders/{reminderId}` | US-033 |
| API-074 | GET | `/tasks` | US-034 |
| API-075 | POST | `/tasks` | US-034 |
| API-076 | PATCH | `/tasks/{taskId}` | US-034 |
| API-077 | DELETE | `/tasks/{taskId}` | US-034, US-067 |
| API-078 | GET | `/agenda/today` | US-034, US-052 |
| API-079..API-082 | — | `/notes` | Removed (CR-043) |
| API-083 | POST | `/meetings` | US-035, US-038 |
| API-084 | POST | `/meetings/{meetingId}/chunks/upload-url` | US-035 |
| API-085 | POST | `/meetings/{meetingId}/chunks/{seq}/complete` | US-035, US-036 |
| API-086 | POST | `/meetings/{meetingId}/finish` | US-035, US-036, US-037, US-038 |
| API-087 | GET | `/meetings` | US-035, US-036 |
| API-088 | GET | `/meetings/{meetingId}` | US-036, US-037 |
| API-089 | PUT | `/meetings/{meetingId}/mom` | US-037 |
| API-090 | POST | `/meetings/{meetingId}/mom/tasks` | US-037 |
| API-091 | PATCH | `/meetings/{meetingId}` | US-035 |
| API-092 | DELETE | `/meetings/{meetingId}` | US-035, US-067 |
| API-093 | POST | `/speech/transcriptions` | US-018, US-032 |
| API-094 | GET | `/notifications` | US-039, US-045, US-040, US-182 |
| API-095 | POST | `/notifications/{notificationId}/read` | US-039 |
| API-096 | POST | `/notifications/read-all` | US-039 |
| API-097 | GET | `/channels` | US-041 |
| API-098 | POST | `/channels/telegram/link-codes` | US-041 |
| API-099 | DELETE | `/channels/{linkId}` | US-041 |
| API-100 | POST | `/channels/telegram/webhook` | US-041, US-043, US-027, US-032, US-033, US-034, US-045 |
| API-269 | POST | `/channels/teams/webhook` | US-171, US-172 |
| API-270 | GET | `/channels/teams/package` | US-171 |
| API-271 | POST | `/channels/teams/link-codes` | US-171 |
| API-257 | GET | `/apps` | US-147, US-153 |
| API-258 | POST | `/apps/{id}/start` | US-147 |
| API-259 | GET | `/apps/{id}/callback` | US-147 |
| API-260 | PATCH | `/apps/{id}` | US-147 |
| API-261 | DELETE | `/apps/{id}` | US-147 |
| API-262 | GET | `/apps/{id}/files` | US-148 |
| API-262 | POST | `/apps/{id}/files/window` | US-148 |
| API-263 | POST | `/apps/{id}/files/import` | US-148 |
| API-264 | POST | `/documents/{documentId}/refresh` | US-148 |
| API-265 | GET | `/app-actions` | US-150 |
| API-265 | GET, PATCH, DELETE | `/app-actions/{actionId}` | US-150 |
| API-266 | POST | `/app-actions/{actionId}/confirm` | US-150 |
| API-268 | PATCH | `/account/apps` | US-153 |
| API-101 | POST | `/webhooks/email` | US-040 |
| API-102 | POST | `/privacy/exports` | US-055 |
| API-103 | GET | `/privacy/exports/{exportId}` | US-055 |
| API-104 | POST | `/privacy/delete-everything` | US-056 |
| API-105 | GET | `/activity-log` | US-057, US-071 |
| API-106 | GET | `/trash` | US-012, US-068, US-182 |
| API-107 | POST | `/trash/{itemType}/{itemId}/restore` | US-012, US-022, US-060, US-061, US-067 |
| API-108 | POST | `/internal/jobs/tick` | US-026, US-029, US-031, US-033 |
| API-109 | POST | `/internal/jobs/{jobId}/run` | US-026, US-029, US-031, US-033, US-045, US-021 |
| API-110 | GET | `/documents/{documentId}/access` | US-059 (CR-009) |
| API-111 | PUT | `/documents/{documentId}/access` | US-059 (CR-009) |
| API-112 | POST | `/kb/proposals/{proposalId}/answer` | US-062 (CR-009) |
| API-113 | PATCH | `/me` | US-065 (CR-012) |
| API-114 | PUT | `/agents/{agentId}/colour` | US-066 (CR-012) |
| API-115 | POST | `/trash/restore` | US-068 (CR-012) |
| API-116 | POST | `/privacy/exports/{exportId}/cancel` | US-094 (CR-016) |
| API-117 | POST | `/auth/mfa/disable` | US-096 (CR-016, CR-017) |
| API-118 | POST | `/auth/mfa/enable` | US-096 (CR-016, CR-017) |
| API-119 | POST | `/auth/mfa/enable/confirm` | US-096 (CR-016, CR-017) |
| API-120 | POST | `/auth/mfa/email-code` | US-098 (CR-017) |
| API-121 | POST | `/auth/email-code` | US-098, US-099, US-056 (CR-017) |
| API-122 | POST | `/auth/password` | US-099 (CR-017) |
| API-123 | POST | `/webhooks/auth-email` | US-001, US-099 (CR-017) |
| API-124 | POST | `/auth/password/confirm` | US-099 (CR-017) |
| API-125 | POST | `/auth/password-reset` | US-100 (CR-017) |
| API-126 | POST | `/auth/password-reset/verify` | US-100 (CR-017) |
| API-127 | POST | `/auth/password-reset/app-code` | US-100 (CR-017) |
| API-128 | POST | `/auth/password-reset/complete` | US-100 (CR-017) |
| API-129 | POST | `/auth/password/save-status` | US-102 (CR-018; row added by CR-020, it was missing from this index) |
| API-130 | POST | `/auth/sign-up` | US-103, US-124 (CR-020) |
| API-131 | POST | `/auth/sign-up/verify` | US-103, US-114 (CR-020) |
| API-132 | GET | `/auth/oauth/{provider}/start` | US-104 (CR-020) — **deferred, not in Wave C** |
| API-133 | GET | `/auth/oauth/{provider}/callback` | US-104, US-103 (CR-020) — **deferred, not in Wave C** |
| API-134 | POST | `/auth/sign-up/complete` | US-103, US-104, US-124 (CR-020) — **deferred, not in Wave C** |
| API-135 | GET | `/me/accounts` | US-105 (CR-020) |
| API-136 | POST | `/me/accounts` | US-103, US-106 (CR-020) |
| API-137 | POST | `/me/active-account` | US-105 (CR-020) |
| API-138 | POST | `/auth/handoff` | US-105, US-103 (CR-020) — **deferred, not in Wave C** |
| API-139 | GET | `/invitations/{token}` | US-107 (CR-020) |
| API-140 | POST | `/invitations/{token}/accept` | US-107 (CR-020) |
| API-141 | GET | `/me/sign-in-methods` | US-104 (CR-020) — **deferred, not in Wave C** |
| API-142 | POST | `/me/sign-in-methods/{method}/confirm` | US-104 (CR-020) — **deferred, not in Wave C** |
| API-143 | DELETE | `/me/sign-in-methods/{method}` | US-104 (CR-020) — **deferred, not in Wave C** |
| API-144 | POST | `/me/delete-login` | US-115 (CR-020) |
| API-145 | POST | `/me/restore-login` | US-115 (CR-020) |
| API-146 | GET | `/account` | US-105, US-106, US-114 (CR-020) |
| API-147 | PATCH | `/account` | US-106 (CR-020) |
| API-148 | GET | `/account/members` | US-108 (CR-020) |
| API-149 | PATCH | `/account/members/{userId}` | US-108 (CR-020) |
| API-150 | DELETE | `/account/members/{userId}` | US-108 (CR-020) |
| API-151 | POST | `/account/leave` | US-108 (CR-020) |
| API-152 | GET | `/account/invitations` | US-107 (CR-020) |
| API-153 | POST | `/account/invitations` | US-107 (CR-020) |
| API-154 | POST | `/account/invitations/{invitationId}/resend` | US-107 (CR-020) |
| API-155 | DELETE | `/account/invitations/{invitationId}` | US-107 (CR-020) |
| API-156 | POST | `/account/ownership-transfer` | US-108 (CR-020) |
| API-157 | POST | `/account/ownership-transfer/accept` | US-108 (CR-020) |
| API-158 | DELETE | `/account/ownership-transfer` | US-108 (CR-020) |
| API-159 | POST | `/account/upgrade` | US-109 (CR-020) |
| API-160 | PUT | `/account/ai-policy` | US-110 (CR-020) |
| API-161 | GET | `/account/agents/{agentId}/availability` | US-112 (CR-020) |
| API-162 | PUT | `/account/agents/{agentId}/availability` | US-112 (CR-020) |
| API-163 | PUT | `/kb/items/{kbItemId}/sharing` | US-120, US-155 (CR-020, CR-026) |
| API-164 | PUT | `/documents/{documentId}/sharing` | US-120, US-155 (CR-020, CR-026) |
| API-165 | POST | `/account/delete` | US-115 (CR-020) |
| API-166 | POST | `/account/restore` | US-115 (CR-020) |
| API-167 | GET | `/admin/accounts` | US-116 (CR-020) |
| API-168 | POST | `/admin/region-handoff` | US-116, US-122 (CR-020) — **deferred, not in Wave C** |
| API-169 | GET | `/staff/accounts/{accountId}` | US-116 (CR-020) |
| API-170 | GET | `/staff/accounts/{accountId}/members` | US-116 (CR-020) |
| API-171 | GET | `/staff/accounts/{accountId}/agent-usage` | US-122 (CR-020) |
| API-172 | POST | `/staff/accounts/{accountId}/state` | US-114, US-116 (CR-020) |
| API-173 | PUT | `/staff/accounts/{accountId}/limits` | US-116 (CR-020) |
| API-174 | POST | `/admin/knowledge-access` | US-123 (CR-020) |
| API-175 | GET | `/staff/knowledge/items` | US-123 (CR-020) |
| API-176 | GET | `/staff/knowledge/items/{itemId}` | US-123 (CR-020) |
| API-177 | GET | `/staff/knowledge/documents/{documentId}` | US-123 (CR-020) |
| API-178 | GET | `/admin/logins` | US-116 (CR-020) |
| API-179 | POST | `/admin/logins/{userId}/state` | US-116 (CR-020) |
| API-180 | GET | `/admin/staff` | US-117 (CR-020) |
| API-181 | POST | `/admin/staff` | US-117, US-130 (CR-020; set-up link in rev. 3b) |
| API-182 | PATCH | `/admin/staff/{staffId}` | US-117 (CR-020) |
| API-183 | DELETE | `/admin/staff/{staffId}` | US-117 (CR-020) |
| API-184 | GET | `/admin/audit-log` | US-117, US-123 (CR-020) |
| API-185 | GET | `/admin/error-logs` | US-118 (CR-020) |
| API-186 | PUT | `/admin/error-logs/alert` | US-118 (CR-020) |
| API-187 | GET | `/admin/catalogue/agents` | US-113 (CR-020) |
| API-188 | POST | `/admin/catalogue/agents` | US-113 (CR-020) |
| API-189 | PATCH | `/admin/catalogue/agents/{catalogueAgentId}` | US-113 (CR-020) |
| API-190 | POST | `/admin/catalogue/agents/{catalogueAgentId}/versions` | US-113 (CR-020) |
| API-191 | DELETE | `/admin/catalogue/agents/{catalogueAgentId}` | US-113 (CR-020) |
| API-192 | PUT | `/admin/catalogue/agents/{catalogueAgentId}/accounts` | US-113 (CR-020) |
| API-193 | POST | `/internal/region/handoff/redeem` | US-105 (CR-020) — **deferred, not in Wave C** |
| API-194 | POST | `/internal/region/sessions/check` | US-105 (CR-020) — **deferred, not in Wave C** |
| API-195 | POST | `/internal/region/events` | US-105, US-118 (CR-020) — **deferred, not in Wave C** |
| API-196 | POST | `/internal/region/audit` | US-116, US-123 (CR-020) — **deferred, not in Wave C** |
| API-197 | POST | `/internal/global/commands` | US-103, US-105, US-113, US-123 (CR-020) — **deferred, not in Wave C** |
| API-198 | POST | `/admin/auth/sign-in` | US-128 (CR-020 rev. 3) |
| API-199 | POST | `/admin/auth/mfa/verify` | US-128 (CR-020 rev. 3) |
| API-200 | POST | `/admin/auth/email-code` | US-128 (CR-020 rev. 3) |
| API-201 | POST | `/admin/auth/reauthenticate` | US-123, US-128, US-129 (CR-020 rev. 3) |
| API-202 | POST | `/admin/auth/sign-out` | US-128 (CR-020 rev. 3) |
| API-203 | GET | `/admin/me` | US-128 (CR-020 rev. 3) |
| API-204 | GET | `/admin/plans` | US-127 (CR-020 rev. 3) |
| API-205 | POST | `/admin/plans` | US-127 (CR-020 rev. 3) |
| API-206 | PATCH | `/admin/plans/{planId}` | US-127 (CR-020 rev. 3) |
| API-207 | PUT | `/admin/accounts/{accountId}/subscription` | US-127 (CR-020 rev. 3) |
| API-248 | PUT, DELETE | `/admin/accounts/{accountId}/discount` | US-157 (CR-027) |
| API-249 | POST | `/admin/workspace` | US-158 (CR-028) |
| API-208 | POST | `/admin/accounts/{accountId}/add-ons` | US-126, US-132 (CR-020 rev. 3; path and body changed in rev. 3b) |
| API-209 | GET | `/admin/search-usage` | US-126 (CR-020 rev. 3) |
| API-210 | GET | `/account/search-usage` | US-126 (CR-020 rev. 3) |
| API-211 | PUT | `/account/agents/{agentId}/web-search` | US-125 (CR-020 rev. 3) |
| API-212 | POST | `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/publish` | US-129 (CR-020 rev. 3) |
| API-213 | POST | `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/reject` | US-129 (CR-020 rev. 3) |
| API-214 | POST | `/admin/auth/setup` | US-130, US-131 (CR-020 rev. 3b) |
| API-215 | POST | `/admin/auth/setup/verify` | US-130, US-131 (CR-020 rev. 3b) |
| API-216 | POST | `/admin/auth/app/enrol` | US-130, US-131 (CR-020 rev. 3b) |
| API-217 | POST | `/admin/auth/app/enrol/confirm` | US-130, US-131 (CR-020 rev. 3b) |
| API-218 | POST | `/admin/staff/{staffId}/authenticator-reset` | US-131 (CR-020 rev. 3b) |
| API-219 | GET | `/auth/mfa/backup-codes` | US-133 (CR-020 rev. 3c) |
| API-220 | POST | `/auth/mfa/backup-codes` | US-133 (CR-020 rev. 3c) |
| API-221 | GET | `/admin/auth/backup-codes` | US-133, US-134 (CR-020 rev. 3c) |
| API-222 | POST | `/admin/auth/backup-codes` | US-133, US-134 (CR-020 rev. 3c) |
| API-223 | POST | `/admin/auth/password` | US-135 (CR-020 rev. 3d) |
| API-224 | POST | `/admin/auth/password-reset` | US-135 (CR-020 rev. 3d) |
| API-225 | POST | `/admin/auth/password-reset/complete` | US-135 (CR-020 rev. 3d) |
| API-226 | GET | `/admin/settings` | US-127 (CR-021) |
| API-227 | PATCH | `/admin/settings` | US-127 (CR-021) |
| API-228 | GET | `/plans` | US-136 (CR-021) |
| API-229 | POST | `/me/plan-orders` | US-136 (CR-021) |
| API-230 | GET | `/account/places` | US-137 (CR-021) |
| API-231 | PATCH | `/account/places/{placeId}` | US-137 (CR-021) |
| API-232 | - | withdrawn (CR-026) | US-137, US-127 (CR-021) |
| API-233 | GET | `/admin/dashboard` | US-138 (CR-022) |
| API-234 | GET | `/admin/ai-connections` | US-139 (CR-022) |
| API-235 | PUT | `/admin/ai-connections/{role}` | US-139 (CR-022) |
| API-236 | DELETE | `/admin/ai-connections/{role}` | US-139 (CR-022) |
| API-237 | POST | `/admin/ai-connections/{role}/test` | US-139 (CR-022) |
| API-238 | GET | `/admin/ai-connections/customers` | US-139 (CR-022) |
| API-239 | POST | `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/test` | US-140 (CR-022) |
| API-240 | GET | `/admin/catalogue/agents/{catalogueAgentId}` | US-144 (CR-023) |
| API-241 | POST | `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge` | US-144 (CR-023) |
| API-242 | POST | `/admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/complete` | US-144 (CR-023) |
| API-243 | DELETE | `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge/{knowledgeId}` | US-144 (CR-023) |
| API-244 | POST | `/admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/withdraw` | US-144 (CR-023) |
| API-245 | GET | `/admin/accounts/{accountId}/agents` | US-145 (CR-023) |
| API-246 | POST | `/admin/accounts/{accountId}/agents/swap` | US-145 (CR-023) |
| API-247 | POST | `/kb/unavailable-agents` | US-155 (CR-026, DEV-256) |
| API-250 | GET | `/skills` | US-161 (CR-032) |
| API-251 | GET | `/memories` | US-162 (CR-032) |
| API-252 | PATCH | `/memories/{memoryId}` | US-162 (CR-032) |
| API-253 | DELETE | `/memories/{memoryId}` | US-162 (CR-032) |
| API-254 | DELETE | `/memories` | US-162 (CR-032) |
| API-255 | PUT | `/memories` | US-162 (CR-032) |
| API-256 | POST | `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/language-check` | US-163 (CR-032) |
| API-272 | GET | `/meetings/{meetingId}/recording` | US-174, US-175 (CR-037) |
| API-273 | POST | `/meetings/{meetingId}/mom/retry` | US-176 (CR-037) |
| API-274 | DELETE | `/trash/{itemType}/{itemId}` | US-177 (CR-038) |
| API-275 | POST | `/meetings/{meetingId}/people` | US-178 (CR-039) |
| API-276 | POST | `/trash/delete` | US-179 (CR-040) |
| API-277 | POST | `/agenda/look` | US-185 (CR-043) |
| API-278 | POST | `/agenda/calendar` | US-185 (CR-043) |
| API-279 | POST | `/agenda/event` | US-185 (CR-043) |
| API-280 | GET, DELETE | `/day-cards`, `/day-cards/{cardId}` | US-184 (CR-043) |
| API-281 | POST | `/day-cards/{cardId}/confirm` | US-184 (CR-043) |
| API-282 | GET | `/daily-reports/export` | US-186 (CR-044) |
| API-283 | POST | `/daily-reports/trash` | US-186 (CR-044) |
