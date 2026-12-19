# Change Request CR-020 — Wave C design: tenancy, EU region, admin host, plans and the admin portal

| Field | Value |
|---|---|
| Raised by | solution-architect, step **CR-W2** of `docs/backlog/wave-c-plan.md` §7, designing the requirements approved in CR-019 (merged to `main` on 2026-12-17) |
| Raised in phase | Pre-production (after phase 08 UAT), Wave C planning |
| Date | 2026-12-17 |
| Affects approved phase(s) | 04 (ADRs, architecture, data model, OpenAPI, API documentation, sequence diagrams, technical options, project structure, traceability matrix) and, from revision 3, **03** (the owner's decisions of 2026-12-18 change CR-019 decisions Q-7 and Q-13 and add requirements: §12.2) |
| Priority | High (every Wave C build slice C1..C7 waits for this CR) |
| Status | Proposed, revision 3d. The owner's decisions of 2026-12-18 are applied (§12); they answer or make moot §7 Q-1..Q-5. The owner's answers of 2026-12-18 20:54 UTC (D-R1, D-R2, Q-7, Q-8, Q-9) are applied (§12.7); his answer to Q-10 of 22:29 UTC (backup codes for every authenticator-app user) is applied (§12.8); his decisions of 22:44 UTC (separate staff identities; a new authenticator secret on every re-enable) are applied (§12.9). Still open: Q-6 (budget) and Q-11 (staff credential store, recommendation given), §12.5 |

> **Revision 3d (2026-12-18, 22:44 UTC): your decisions are applied (§12.9).** A staff login and a customer login are now **two separate
> accounts, even with the same e-mail**: different passwords, authenticator entries, backup codes, sessions and password resets; changing or
> resetting one never touches the other. Because Supabase allows only one user per e-mail, staff logins are kept in our own database
> (strong password hashing, app secrets encrypted with the existing key), not in a second Supabase project: **no extra cost** (a second
> project would cost about US$10 a month more). Staff can now change and reset their own staff password on the admin address (the reset needs
> the e-mailed code **and** the app or a backup code). Switching the authenticator app on again **always** shows a new QR code. Open: Q-6
> (budget) and **Q-11** (please confirm the staff login store; recommendation: yes).
>
> **Revision 3c (2026-12-18, 22:29 UTC): your answer to Q-10 is applied (§12.8).** Backup codes for **everyone** who uses the
> authenticator app (customers, organization members, staff, sub-admins and you): 10 one-time codes shown once when the app is turned on,
> usable instead of the app code, a new set at any time after re-authentication, an e-mail on every use (and the staff audit log for staff).
> If you lose your own phone you sign in with a backup code and set up the app again yourself. Still open: Q-6 (budget).
>
> **Revision 3b (2026-12-18, evening): your answers are applied (§12.7).** D-R1 yes (provider-search sentence in the privacy notice);
> D-R2 yes, stronger: on the admin address staff use the **authenticator app only**, new staff set up their login from a one-time link and
> must enrol the app before doing anything, you reset a sub-admin's lost app; Q-7 trial defaults accepted; Q-8 add-ons for **searches and
> tasks** that expire with the plan period. Open: Q-6 (per-service budget sent, awaiting you) and new Q-10 (your own backup codes).
>
> **Revision 3 (2026-12-18): your decisions of today are applied (§12).** Simpler than revision 1: **EU only**, no region choice;
> **no Google or Microsoft sign-in**; a **separate admin host** with its own sign-in, idle sign-out after 30 minutes for everyone and
> staff password + code every 2 hours; **plans with a trial** (no account acts without one; you set the trial days and limits);
> sub-admins' agent changes are **drafts you approve**; only you open customers' knowledge (private and shared, never chats or files);
> **web search per agent** with a monthly platform limit; Vercel Pro + Supabase Pro in Frankfurt, files on Cloudflare R2, DNS at
> Cloudflare. Points 3, 4 and 7 below are replaced by ADR-037..ADR-041; the rest stands.
>
> **Summary for the owner (revision 1)**
>
> CR-019 said **what** Wave C must do. This CR says **how** we will build it. It changes documents only: no code, no database change,
> nothing on staging.
>
> 1. **Isolation by the database.** Every request runs as "this person, in this account". The database itself (Row Level Security)
>    then hides every row of other accounts and every private item of other members, even if a programmer forgets a filter. A test with
>    two accounts checks every endpoint on every build. (ADR-022)
> 2. **Accounts.** One login per e-mail; one individual account; membership in many organizations with one owner, admins and members;
>    invitations, ownership transfer, upgrade, limits. (ADR-023)
> 3. **Two regions.** Each account lives in one **regional cell** (EU, or Saudi Arabia when opened). A small **global part** in the EU
>    holds only logins, sessions, the account list and the admin portal; never chats, knowledge, files or keys. You sign in once on
>    `app.<domain>` and are sent safely to the region of your account (`eu.` or `sa.`). (ADR-024, ADR-025)
> 4. **Sign-up and Google / Microsoft.** Free sign-up with an e-mailed code; Google and Microsoft through Supabase Auth with no extra code
>    (your decision Q-13). (ADR-026)
> 5. **Admin portal.** You and sub-admins with a fixed list of permissions; staff screens show numbers and settings only; every staff
>    look and change is written first to an audit log nobody can change. **Only you** can open a customer's knowledge, with a reason,
>    for 15 minutes, and the database checks it is really you. (ADR-027, ADR-028)
> 6. **Agents, knowledge, AI keys, account life, Logs page, fairness** follow your CR-019 decisions. (ADR-029..ADR-034)
> 7. **Hosting and cost.** Wave C needs paid plans: **Vercel Pro and Supabase Pro** (today's free Vercel plan is for non-commercial use
>    only) and, later, **hosting in Saudi Arabia** (neither Supabase nor Vercel has a Middle East region). Rough monthly cost at step 1:
>    staging US$20–40; production EU US$180–450; Saudi region US$150–400 once opened. Several prices are not verified yet. This is far
>    above the US$10/month of NFR-011, so **you decide in Q-3**. (ADR-035)
> 8. **Your data** becomes account 1 in small, rehearsed steps. (ADR-036)
>
> **What you need to decide (§7):** Q-1 account names in the global list; Q-2 when to open the Saudi region; Q-3 the new monthly budget
> and the plan upgrades; Q-4 who pays for customers' web searches; Q-5 the Saudi hosting choice after a short test.

## 1. What is wrong or missing

CR-019 added the Wave C requirements (BR-043..BR-053, RULE-100..RULE-130, EC-170..EC-231, FR-119..FR-144, NFR-027..NFR-039, UC-028..UC-043,
US-103..US-124, TC-380..TC-463), but phase 04 has no design for them: the traceability matrix shows "(CR-W2)" in the API and ADR columns,
the data model has one owner per account, the server connects with a role that skips Row Level Security, there is no sign-up, no second
region, no platform staff and no admin portal. `docs/backlog/wave-c-plan.md` §5 lists twelve design decisions D-1..D-12 that must be
made before any Wave C code.

## 2. Why it matters (evidence)

- **Isolation (R-28, RULE-118, NFR-032):** today the server uses the database owner connection, so RLS protects only the Data API. With
  thousands of accounts one forgotten filter would show one customer's data to another.
- **Residency (R-26, RULE-102, NFR-033, Q-11, Q-19):** Supabase and Vercel have **no Middle East region** (checked in current docs with
  Context7 on 2026-12-17), so the Saudi region needs another host and a design that keeps content in its region.
- **Hosting terms (R-32, ADR-005):** Vercel Hobby is for personal, non-commercial use and one region; paying customers need a paid plan.
- **Staff access (R-29, R-39, RULE-116, RULE-130, NFR-039):** "staff never see content, only the platform owner may open knowledge" must be
  impossible to break by a bug or a wrong setting.
- Every build slice C1..C7 needs these answers first (wave-c-plan §7).

## 3. Proposed change

### 3.1 Decisions

> Revision 1 text, kept for history. Revision 3 (§12) replaced rows D-7 (Google and Microsoft part), D-11 (Saudi cell), D-13, D-14, D-15 and D-18 (regional parts); ADR-024, ADR-025 and ADR-026 are superseded by ADR-037, ADR-038 and ADR-039.

| # | Decision (wave-c-plan) | Options compared | Chosen (proposed) and why | ADR |
|---|---|---|---|---|
| D-1 | How isolation is enforced | A. code filters only; **B. RLS-bound role + account context per transaction**; C. schema per account; D. database per account | **B.** The database refuses other accounts' rows even when code forgets a filter; works with Supavisor transaction mode (`set_config(..., true)` inside the transaction, verified); tenant role `msq_app` has no `BYPASSRLS`; only a lint-fenced `msq_system`, a content-free `msq_staff` and the global `msq_global` roles exist besides it | [ADR-022](../04-design/adr/ADR-022-tenant-isolation-in-the-database.md) |
| D-2 | Account model | **A. `account` + `membership`**; B. one account per login; C. login per organization | **A.** One login, one individual account, many organizations (RULE-100); exactly one owner enforced by the database | [ADR-023](../04-design/adr/ADR-023-account-model.md) |
| D-3 | Platform staff | Same roles as customers; **separate platform roles** | **Separate** `platform.staff` with a closed permission list; append-only staff audit log; staff pages run as `msq_staff`, which can read only metadata views | [ADR-027](../04-design/adr/ADR-027-platform-staff-and-audit.md) |
| D-4 | Agents | Copy per account; **versioned platform catalogue** | **Catalogue** published to every region; each account keeps its agent rows (ids kept) linked to the catalogue; customers choose availability only | [ADR-029](../04-design/adr/ADR-029-agent-catalogue.md) |
| D-5 | Knowledge scopes | Per account only; **private / chosen members / whole account** | **Three scopes** with `owner_user_id`, `share_scope` and member lists; private items purged 30 days after leaving | [ADR-030](../04-design/adr/ADR-030-knowledge-scopes-and-private-items.md) |
| D-6 | AI connection | Per account; per member | **Account key, plus a member's own key when the organization allows it**; the member key falls back to the account key; no platform AI keys (RULE-113) | [ADR-031](../04-design/adr/ADR-031-ai-key-resolution.md) |
| D-7 | Sign-up protection | E-mail code, bot check, rate limits | **All three:** e-mailed code (RULE-090 rules), bot check (Cloudflare Turnstile, P), 5 per IP per hour, same answer for existing e-mails; the authenticator app stays optional for everyone (Q-14) | [ADR-026](../04-design/adr/ADR-026-sign-up-and-social-sign-in.md) |
| D-8 | Current owner data | Keep as account 1 | **Account 1** in steps M1..M7 inside the slices, each rehearsed on a staging copy, stop-and-list on conflicts | [ADR-036](../04-design/adr/ADR-036-release-migration-account-1.md) |
| D-9 | Read-only and deactivated | Flag per action; **one state + one guard** | **One `account.state`** checked by one guard before every write and agent call, plus a restrictive `account_writable` policy as a second wall | [ADR-032](../04-design/adr/ADR-032-account-lifecycle.md) |
| D-10 | Audit | Account activity log; **platform staff audit log** | **Staff audit log** in the global plane: written before any staff view (fail closed), append-only, 2 years (P), readable only by the platform owner | [ADR-027](../04-design/adr/ADR-027-platform-staff-and-audit.md) |
| D-11 | Hosting step 1 | **Vercel Pro + Supabase Pro**; Azure; own VMs | **Vercel Pro + Supabase Pro** for the EU cell and the global plane; the Saudi cell chosen by a hosting spike (Q-5) | [ADR-035](../04-design/adr/ADR-035-hosting-step-1.md) |
| D-12 | Background jobs | One queue; **fair claim** | **Priority classes and per-account caps** (≤ 3 new and ≤ 4 running jobs per account per tick) in the existing job claim | [ADR-034](../04-design/adr/ADR-034-job-fairness.md) |
| D-13 | Two regions (new) | **A. regional cells + global identity plane in the EU**; B. one database with a region column; C. separate products | **A.** Content, files, keys, backups stay in the cell; the global plane holds ids, logins, sessions, the account list, staff data, the Logs store and the catalogue | [ADR-024](../04-design/adr/ADR-024-two-data-regions.md) |
| D-14 | Login across regions (new) | **A. global session + regional session by a one-time hand-off**; B. parent-domain cookie; C. browser tokens | **A.** `__Host-` cookies per host; code posted by a form (never in a URL), 60 s, single use; revocation pushed, checked every 60 s with a 5-minute grace (P); `X-Account-Id` stops stale tabs (`409 ACCOUNT_SWITCHED`) | [ADR-025](../04-design/adr/ADR-025-global-login-and-sessions.md) |
| D-15 | Google and Microsoft (new) | **A. Supabase Auth providers with server-side PKCE**; B. own OAuth; C. identity service | **A.** Decision table for every callback case: confirmed method signs in with no extra code (Q-13); unverified e-mail refused; an auto-linked identity stays pending until confirmed with password and code | [ADR-026](../04-design/adr/ADR-026-sign-up-and-social-sign-in.md) |
| D-16 | Platform owner knowledge access (new) | Permission value; **owner-only grant checked in both planes** | **Owner-only:** no permission value exists; reason; audit entry first; 15-minute grant (P) pushed to the region; a regional definer function checks the grant and the configured platform owner; only knowledge items and knowledge files are reachable | [ADR-028](../04-design/adr/ADR-028-platform-owner-knowledge-access.md) |
| D-17 | Logs page (new) | **Own closed-column events**; Sentry only; log service | **Closed columns** (no text), reference `XXXX-XXXX` on every error, shipped every 15 s, grouped per 5 minutes, kept 90 days (P) | [ADR-033](../04-design/adr/ADR-033-error-log-and-logs-page.md) |
| D-18 | Telegram and live updates per region and member (new) | One global bot; **one bot per region (P)** | **One bot per region** so chat ids stay in the region; a link belongs to one member in one account; Realtime topics carry account and user; deltas every 300 ms (P) | ADR-012, ADR-017 amendments |

### 3.2 Smaller defaults chosen by the architect (P)

These are design details, not owner decisions of CR-019. Each is marked (P) in the documents; the owner may change any of them.

| Detail | Proposed value | Where |
|---|---|---|
| Telegram | One bot per region | ADR-012 amendment |
| Coordinator items (reminders, tasks, notes, meetings, tracking tasks, daily report) | Private to the member who created them, like chats | ADR-030 |
| Staging Saudi cell | Runs in the EU with synthetic data only | ADR-024, ADR-035 |
| Live reply batching | 300 ms (was about 150 ms) | ADR-017 amendment, ADR-035 |
| Bot check | Cloudflare Turnstile | ADR-026 |
| Regional session check | Every 60 s, 5-minute grace when the global plane cannot be reached | ADR-025 |
| Staff regional session | 30 minutes idle, 2 hours at most | ADR-025 §6 |
| Knowledge-access grant | 15 minutes | ADR-028 |
| Catalogue version 1 | Account 1's current built-in agent texts | ADR-036 M6 |
| Production compute | Supabase Small at the start, Medium when measurements say so | ADR-035 |
| Closed invitations and ownership offers | Kept 90 days, then deleted | data-model §5 |
| Login restore | Organization memberships are not restored (CR-019 decision), the individual account is | API-145 |

### 3.3 Documents changed

> Revision 1 table. Revision 3 raised architecture to v0.11, data-model to v0.20, api-documentation to v0.18, api-sequence-diagrams to v0.17 and openapi.yaml stays 0.8.0 with 200 operations (API-198..API-213 added; 13 deferred; no `regionCookieAuth`, `regionHmac` or `globalHmac`). tech-options (v0.4) and project-structure (v0.7) carry a revision 3 section or note.

| Document | Section | Current | Proposed |
|---|---|---|---|
| `docs/04-design/adr/ADR-022..ADR-036` | new | — | 15 new ADRs (Proposed; accepted when this CR is merged) |
| ADR-004, ADR-005, ADR-007, ADR-010, ADR-012, ADR-013, ADR-016, ADR-017, ADR-018 | Amendment sections | Single owner, one region | CR-020 amendments (ADR-005 partly superseded by ADR-024 and ADR-035; ADR-016 partly superseded by ADR-022 and ADR-023) |
| `architecture.md` | v0.10, §0, §1, new §13 | Single-owner architecture | Wave C summary, decision rows, C4 context and containers, database roles, environments, topology, cross-cutting changes, STRIDE threat model, cost, v2 readiness, risks AR-11..AR-16 |
| `data-model.md` | v0.19, new §2.12, §3, §4, §5, §6, §9 | One owner per account | Regional and global ERDs, changed columns, RLS for `msq_app`, region placement, migration plan per slice, constraints, indexes, retention, PII, DQ-5, DQ-6 |
| `openapi.yaml` | 0.7.1 → 0.8.0 | 129 operations | 197 operations: API-130..API-197, tags `accounts`, `organization`, `admin`, `staff`, `region`; security schemes `regionCookieAuth`, `staffCookieAuth`, `regionHmac`, `globalHmac`; parameter `X-Account-Id`; 82 new schemas; `Me.role` (owner, admin, member), `Me.activeAccountId`, `Me.platformRole`; `x-host` on new operations |
| `api-documentation.md` | v0.17, §1, §2, §3.20..§3.25, §4 | — | Hosts, account context and staff conventions; 24 new error codes and 2 system codes; one section per new endpoint; changes to existing endpoints; index |
| `api-sequence-diagrams.md` | v0.16, new Wave C part | — | Sign-up with region, Google / Microsoft, invitation, account switch and session check, request with account context, staff pages, knowledge access, Logs write path, delete account with 30 days to restore |
| `tech-options.md` | v0.4, new §8 | — | Short comparison of the Wave C options |
| `project-structure.md` | v0.7, new §7.1 | — | Wave C environment variable names, lint rules for the database clients, test harnesses |
| `docs/traceability-matrix.md` | header, §1, §4, §5, new §20 | "(CR-W2)" | API and ADR columns filled for FR-119..FR-144 and NFR-027..NFR-039; API-130..API-197; ADR-022..ADR-036; coverage check |
| `docs/backlog/wave-c-plan.md` | §7 table, row CR-W2 | Planned | "Written as CR-020" |
| `gates/04-design.approved` | `revision:` | 15 | **16**, CR-020 added to the list; ADR-022..ADR-036 added to the deliverables |
| **Revision 3 (2026-12-18)** | | | |
| `docs/04-design/adr/ADR-037..ADR-041` | new | — | EU only (supersedes ADR-024), customer and staff hosts and sessions (supersedes ADR-025), sign-up with e-mail and password only (supersedes ADR-026), plans and trials, web search modes and limits |
| ADR-024, ADR-025, ADR-026 | Status | Proposed | Superseded by ADR-037, ADR-038, ADR-039 |
| ADR-004, ADR-005, ADR-009, ADR-012, ADR-022, ADR-023, ADR-027, ADR-028, ADR-029, ADR-031, ADR-032, ADR-033, ADR-035, ADR-036 | Amendment sections | Revision 1 | "Amendment (CR-020 revision 3)" |
| `architecture.md` | v0.11, §0, §1, §13 | Two regions and a global plane | One EU deployment, two hosts, plans, web search, revised cost, AR-17 |
| `data-model.md` | v0.20, §2.12, §3..§6 | Regional and global tables | One EU database; subscriptions, plans, limit overrides, search usage and packs, staff sessions, catalogue version states; no region projections |
| `openapi.yaml` | 0.8.0 (unchanged) | 197 operations | **200** operations: API-198..API-213 added; API-132..API-134, API-138, API-141..API-143, API-168, API-193..API-197 removed (deferred, ids reserved); `x-host` `app` / `admin`; schemes `cookieAuth`, `staffCookieAuth` only |
| `api-documentation.md` | v0.18 | §3.20..§3.24 regional and global | Sections regenerated from `openapi.yaml`; §3.24 deferred list; §1, §2, §3.25, §4 updated |
| `api-sequence-diagrams.md` | v0.17 | Wave C with hand-off | Redrawn for two hosts; new staff sign-in, plans and trials, web search, catalogue approval flows |
| `tech-options.md` §8.1, `project-structure.md` §7.1 | | | Owner decisions table; host and search variables, region variables removed |
| Phase 03: BRD, PRD, use cases, user stories, test cases, process diagrams, impact analysis | CR-020 notes | CR-019 text | Owner decisions of 2026-12-18 (§12.2) |
| `gates/03-analysis.approved` | `revision:` | 15 | **16**, CR-020 added |
| `gates/04-design.approved` | deliverables | ADR-022..ADR-036 | ADR-037..ADR-041 added (revision stays 16) |

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | None changed. Every FR-119..FR-144 and NFR-027..NFR-039 now has an API and an ADR (matrix §20). TCs stay "Not run" until the slices |
| Design / API / data model | 15 new ADRs, 9 amended; 68 new operations; new regional and global tables; RLS for a new tenant role; region placement; migration plan |
| Code already written | None changed by this CR. When built: the database client gains `withAccountContext()` and three more connections; every customer route moves behind the account context guard; `app_user.account_id` / `role` move to `membership`; agents link to the catalogue |
| Staging and production | No change by this CR. Each slice applies its migration to staging **by hand with the owner's approval before its PR is merged**, migration first and code after (SEC-025), after a rehearsal on a copy |
| Schedule / cost | Seven build slices plus code review, security review and QA (§8); a hosting spike before C2 merges; paid hosting (Q-3) |
| Legal | Unchanged dependencies: the lawyer's view on the two regions and the EU global plane (R-26, Q-19) and on the platform owner's knowledge access (R-39, OQ-29) |

## 5. Affected IDs

- **New:** ADR-022..ADR-036; API-130..API-197; error codes `ACCOUNT_SWITCHED`, `MEMBERSHIP_ENDED`, `ACCOUNT_READ_ONLY`, `ACCOUNT_DEACTIVATED`,
  `ACCOUNT_DELETING`, `LOGIN_DEACTIVATED`, `INVITATION_EMAIL_MISMATCH`, `INDIVIDUAL_ACCOUNT_EXISTS`, `REGION_NOT_AVAILABLE`, `ALREADY_MEMBER`,
  `INVITATION_PENDING`, `OWNER_PROTECTED`, `OWNER_MUST_TRANSFER`, `TRANSFER_PENDING`, `OWNS_ORGANIZATION`, `LAST_SIGN_IN_METHOD`,
  `PLATFORM_OWNER_PROTECTED`, `INVITATION_INVALID`, `SEAT_LIMIT_REACHED`, `STORAGE_QUOTA_REACHED`, `REASON_REQUIRED`, `BOT_CHECK_FAILED`,
  `INVITATION_LIMIT_REACHED`, `TENANT_CONTEXT_MISSING`; redirect reasons `PROVIDER_UNAVAILABLE`, `PROVIDER_EMAIL_NOT_VERIFIED`,
  `LINK_CONFIRMATION_REQUIRED`; system code `ACCOUNT_NOT_ACTIVE`; job kinds `region.outbox_ship`, `region.command_apply`, `error.ship`,
  `catalogue.publish`, `account.purge_due`, `invitation.expire`, `ownership.expire`, `signup.cleanup`, `member.private_purge`; risks AR-11..AR-16;
  data-model questions DQ-5, DQ-6; Supabase dashboard checklist item C-17 (Google and Microsoft providers, ADR-026).
- **Amended:** ADR-004, ADR-005, ADR-007, ADR-010, ADR-012, ADR-013, ADR-016, ADR-017, ADR-018; API-002, API-003, API-006, API-008,
  API-014..API-021, API-024, API-026..API-033, API-034..API-043, API-044, API-046..API-059, API-060..API-092, API-097..API-100, API-102..API-104,
  API-110..API-112 (behaviour in Wave C, api-documentation §3.25).
- **Linked (unchanged):** FR-119..FR-144, NFR-027..NFR-039, US-103..US-124, RULE-100..RULE-130, EC-170..EC-231, R-26..R-39.
- **Revision 3 (2026-12-18):** new ADR-037..ADR-041, API-198..API-213, RULE-131..RULE-133, FR-145..FR-147, US-125..US-129,
  EC-232..EC-239, TC-464..TC-476, codes `SUBSCRIPTION_INACTIVE`, `WEB_SEARCH_MODE_UNSUPPORTED`, system code
  `PLATFORM_SEARCH_LIMIT_REACHED`, risk AR-17; superseded ADR-024, ADR-025, ADR-026; deferred (ids reserved, never reused) API-132..API-134,
  API-138, API-141..API-143, API-168, API-193..API-197, RULE-103, US-104, EC-177..EC-181, the redirect reasons `PROVIDER_*` and
  `LINK_CONFIRMATION_REQUIRED`, the codes `REGION_NOT_AVAILABLE` and `LAST_SIGN_IN_METHOD`, the job kinds `region.outbox_ship`,
  `region.command_apply`, `error.ship` (replaced by `error.group`) and C-17; changed RULE-065, RULE-101, RULE-102, RULE-114, RULE-120,
  RULE-124, RULE-130, FR-063, FR-119, FR-120, FR-121, FR-127, FR-130, FR-139, FR-143, NFR-033 (§12.2).

## 6. Decision (owner)

Merging this CR PR = approval of the design. Gate file `gates/04-design.approved` `revision:` bumped from 15 to **16**. The answers to
§7 can be given in the PR or in chat; the architect then updates the same PR (CLAUDE.md §2.6).

## 7. Questions for the owner

**Revision 3:** the owner's decisions of 2026-12-18 settle this table: Q-1 **moot** (one EU database, the name stays with the
account), Q-2 **answered** (Saudi deferred until Saudi hosting and a lawyer check exist), Q-3 **partly answered** (Vercel Pro +
Supabase Pro in Frankfurt, review at about 12 months; the new budget figure is still open, §12.5), Q-4 **answered** (the platform pays
for platform search with a monthly limit per plan and packs; provider search is on the customer's key, ADR-041), Q-5 **moot**.

Each question has a proposed answer (P). Cost figures are estimates from [ADR-035](../04-design/adr/ADR-035-hosting-step-1.md); figures
marked "not verified" still need a price check.

| # | Question | Proposed answer (P) | Cost implication |
|---|---|---|---|
| Q-1 | May the **organization name** be stored in the global account list in the EU (next to the account id, region and state), so the account menu and the admin portal can show it for both regions? | **Yes.** The name is account information, not customer content. Without it, Saudi organizations would show only an id in the account menu and the admin portal. Your lawyer confirms with the residency question (R-26). If the answer is no, the name stays only in the region and screens show "Organization" with the region | None |
| Q-2 | Open the **Saudi Arabia region** for sign-ups only after (a) the Saudi hosting is chosen and deployed, (b) the residency check is recorded and (c) your lawyer has answered? Until then sign-up shows Saudi Arabia as "coming soon" and new accounts use the EU | **Yes.** Data cannot be moved between regions later (RULE-102), so we should not store Saudi accounts anywhere before the Saudi cell is ready | No Saudi hosting cost until you open it |
| Q-3 | Replace the platform budget of **US$10/month** (NFR-011) with a Wave C budget, and upgrade the hosting plans? | **Yes.** Accept the step-1 estimate: **staging about US$20–40/month**; **production EU about US$180–450/month**; **Saudi region about US$150–400/month** once opened (not verified, spike). You upgrade **Vercel to Pro** (US$20/month including one seat and US$20 of usage; more seats US$20 each) and **Supabase to Pro** (US$25/month including US$10 of compute; compute Micro about US$10, Small about US$15, Medium about US$60 per project) with your own card when slice C2 needs the second staging project for the Saudi cell, and at the latest before the first pilot customer. Vercel Hobby cannot be used for a commercial service (ADR-005). A later phase 03 change request updates NFR-011 | Main cost change of Wave C. Not verified yet: Vercel usage at peak, database disk growth, object storage at 2.5 TB (about US$40–55), a paid e-mail plan for sign-in codes, the Saudi provider |
| Q-4 | Who pays for **web searches** that customers' agents make (today the platform's Tavily and Brave keys)? | **The platform pays during the pilot, with a monthly limit per account** (P: 300 searches per account per month; the agent says when the limit is reached). Later a plan setting (Wave D). Alternative: each customer adds their own search key, like their AI key | Depends on use: for example 100 pilot accounts × 300 = 30,000 searches/month; search prices not verified |
| Q-5 | How do we choose the **Saudi hosting**? | **A short hosting spike** (solution-architect, about 1–2 days, before slice C2 is merged): compare Azure Saudi Arabia East (listed as "coming soon / preview" in the docs read on 2026-12-17), self-hosted Supabase on virtual machines in a Saudi data centre, and other providers with a Saudi region, against the "regional cell contract" of ADR-035 §4. A throwaway test deployment outside `src/` needs your approval and your cloud account. You choose from the spike report; the choice is recorded as an amendment to ADR-035 | A small test cost on your cloud account during the spike (not verified); then about US$150–400/month once the region is opened (Q-2) |

## 8. Build plan (after this CR is merged)

**Revision 3:** the slice contents change as listed in §12.6; the table below is revision 1 (its Saudi region, Google / Microsoft, hand-off and API-193..API-197 items are deferred, see §12.3).

Each slice is its own PR from `phase/05-development-c<N>-<slice>` (CLAUDE.md §2.3), references story IDs, and ships its migration. Each
migration is **rehearsed on a copy of the staging database** (row counts and failed checks recorded in `docs/08-qa-uat/staging-status.md`)
and **applied to staging by hand with the owner's approval before the PR is merged, migration first and code after** (SEC-025). A
migration **stops and lists conflicts** instead of guessing. Production follows in phase 09 with a backup taken just before.

| Order | Slice | Content | Migrations (ADR-036 steps) | Model and effort (CLAUDE.md §6) |
|---|---|---|---|---|
| 1 | **C1 Tenancy core** | Database roles, `withAccountContext()`, `msq_app` policies on every table, `membership` and account columns, `owner_user_id` on private tables, identity split (global `identity` schema), `X-Account-Id`, account state guard skeleton, two-account and two-region test harnesses, lint rules for the database clients | `wave_c_roles_and_context` (M1), `wave_c_account_model` (M2), `wave_c_private_items` (M3), `wave_c_identity` (M4) | developer, strongest model, high (migration and security) |
| 2 | **Hosting spike** (in parallel with C1, must finish before C2 merges) | Saudi hosting comparison and report (Q-5); throwaway test outside `src/` | none | solution-architect, strongest model, high |
| 3 | **C2 Sign-up, regions, Google / Microsoft, invitations, hand-off** | API-130..API-145, API-146..API-158, API-193..API-195, API-197; regional sessions; Turnstile; C-17 dashboard checklist (owner sets the Google and Microsoft apps in Supabase) | `wave_c_signup_invitations` | developer, strongest model, high (auth) |
| 4 | **C3 Platform roles, admin portal, audit, Logs page, usage per agent, knowledge access** | API-167..API-186, API-196; `staff_view`; error events and shipping | `wave_c_platform_staff` (M5) | developer, strongest model, high (permissions) |
| 5 | **C4 AI keys per account and member** | API-160; resolver; guide texts AR/EN | `wave_c_ai_keys` | developer, cheaper model, medium |
| 6 | **C5 Agent catalogue and availability** | API-161, API-162, API-187..API-192; catalogue publish | `wave_c_catalogue` (M6) | developer, cheaper model, medium; the migration part on the strongest model |
| 7 | **C6 Knowledge scopes and export per account** | API-163, API-164; scope policies in search; export kinds; organization "Delete everything" owner-only | `wave_c_knowledge_scopes` | developer, strongest model, high (isolation in search) |
| 8 | **C7 Account states, delete account, delete and deactivate login** | API-144, API-145, API-165, API-166, API-172, API-179; guard everywhere; purge | `wave_c_account_states` (M7) | developer, strongest model, high (data deletion) |
| 9 | Code review and security review of all of Wave C | Isolation, sessions across hosts, staff access, knowledge access, sign-up abuse | — | code-reviewer and security-reviewer, strongest model, high |
| 10 | QA | Regression, two-account isolation tests, UAT with a second test account and a second region on staging | — | qa-engineer, cheaper model, medium |

Dependencies: C2 and C3 need C1; C4 and C5 need C2; C6 needs C5; C7 needs C3 (wave-c-plan §7). The Saudi region stays "coming soon"
until Q-2 is met.

## 9. Risks

> Revision 1 text. R-26, R-38, AR-11 and AR-15 no longer apply in Wave C (EU only, no SSO, no hand-off); R-26 stays as the EU legal check (§12.5).

| # | Risk | Mitigation |
|---|---|---|
| R-26 | The lawyer does not accept the two-region design or the EU global plane | Only the login record or the name moves (Q-1, Q-19); the cell design stays |
| R-28 | A missed check shows one customer's data to another | Database-enforced isolation (ADR-022); harness over 100 % of routes (NFR-032); security review |
| R-32 | Free plans cannot serve paying customers | Q-3 upgrade before the first pilot customer |
| R-38 | A Google or Microsoft account is only as safe as that provider account | Owner decision Q-13 kept; unverified e-mails refused; linking needs password and code |
| R-39 | The platform owner's knowledge access is not accepted legally | Audit with reason, owner-only, terms disclosure (FR-144); the lawyer confirms (OQ-29) |
| AR-11 | No Saudi host with the needed services | Hosting spike (Q-5); "coming soon" (Q-2); portable cell contract |
| AR-12 | Monthly cost far above NFR-011 | Q-3; start small; measure before upgrading |
| AR-13 | A route uses the system connection by mistake | Lint allow-list; review checklist; harness also runs jobs as two accounts |
| AR-14 | The account 1 migration meets unexpected data | Rehearsal on a staging copy; stop-and-list |
| AR-15 | Session bugs across hosts | Pushed revocation, 60 s check, full e2e coverage of hand-off paths |
| AR-16 | Prices not verified (usage, disk, storage, e-mail, Saudi host) | Checked in the spike and before the pilot; ADR-035 updated by amendment |

## 10. What was checked in current documentation (Context7, 2026-12-17)

Verified: Supavisor transaction mode keeps no session state, so settings must be set inside the transaction; `BYPASSRLS` and
`service_role` skip policies; custom login roles and the pooler user format `<role>.<project-ref>`; the Supabase region list has no Middle
East region; Vercel has no Middle East region and Hobby allows functions in one region only (Pro allows more); Supabase links identities with the same
e-mail automatically and manual linking is a beta setting; the Azure provider uses tenant `common` and needs the `email` and `xms_edov`
optional claims; Vercel Pro and Supabase Pro prices, compute sizes, pooler and connection limits, Realtime quotas and spend-cap limits;
Redocly lint rules. Listed as **coming soon / preview** in the docs read: Azure Saudi Arabia East. **Not verified:** object storage price at
2.5 TB, Supabase disk prices, Resend paid plans, Sentry quotas at scale, Cloudflare Turnstile behaviour for Saudi users, Saudi hosting
providers and their prices.

## 11. Revision history

| Rev | Date | Author | Change |
|---|---|---|---|
| 1 | 2026-12-17 | solution-architect | First version |
| 2 | 2026-12-18 | security-reviewer | Design security review ([security-review.md §13](../07-security/security-review.md)): SEC-054..SEC-077; targeted fixes in ADR-022..ADR-028, ADR-030, ADR-034, architecture §13, data-model §2.12, api-documentation and openapi (existing error codes only); owner decisions D-W1 (SEC-055, before merge), D-W2..D-W4 |
| 3 | 2026-12-18 | solution-architect | Owner decisions of 2026-12-18 applied (§12): ADR-037..ADR-041, ADR-024..ADR-026 superseded, 14 ADRs amended, API-198..API-213 added, 13 operations deferred, phase 03 changes (§12.2), SEC impact list (§12.4) |
| 3a | 2026-12-18 | security-reviewer | Re-review of revision 3 ([security-review.md §14](../07-security/security-review.md)): §12.4 statuses confirmed with corrections (SEC-061 b kept, a / c moot; SEC-064 resolved; SEC-077 c moot because the invitation index is not built); new SEC-078..SEC-088; targeted fixes in ADR-022, ADR-027, ADR-038, ADR-040, ADR-041, architecture §13, openapi and api-documentation (existing error codes only); owner decisions D-R1 (SEC-078, before merge) and D-R2 (SEC-086, before C3) |
| 3b | 2026-12-18 | solution-architect | Owner answers of 2026-12-18 20:54 UTC applied (§12.7): D-R1 (RULE-013 note, provider-search sentence in the RULE-012 notice), D-R2 (staff authenticator app only on the admin host, one-time set-up link, mandatory app enrolment, sub-admin app reset; SEC-086 resolved by owner decision), Q-7 accepted, Q-8 changed (add-ons of type searches or tasks, size and price by staff, expire with the plan period), Q-9 answered; new RULE-134, RULE-135, FR-148, FR-149, US-130..US-132, EC-240..EC-244, TC-477..TC-485, API-214..API-218, code `AUTHENTICATOR_APP_REQUIRED`; API-117, API-180, API-181, API-198..API-201, API-203, API-208..API-210 changed; Q-10 added; Q-6 still open. Gate revisions unchanged (03 and 04 stay 16) |
| 3c | 2026-12-18 | solution-architect | Owner answer to Q-10 of 2026-12-18 22:29 UTC applied (§12.8): backup codes for **every** login that uses the authenticator app (wider than proposed); new RULE-136, FR-150, US-133, US-134, EC-245..EC-247, TC-486..TC-492, API-219..API-222, table `identity.mfa_backup_code` (replaces the reserved `platform.staff_backup_code`); EC-244 and OQ-30 answered; API-003, API-007, API-117, API-119, API-124, API-127, API-199, API-201, API-216..API-218 changed; ADR-004 amendment, ADR-038 §3a, ADR-027; no new error code; dated note in security-review §14.6. Gate revisions unchanged (03 and 04 stay 16) |
| 3d | 2026-12-18 | solution-architect | Owner decisions of 2026-12-18 22:44 UTC applied (§12.9): staff and customer accounts are separate identities; re-enabling the app always makes a new secret. New ADR-042 (staff credential store in the `platform` schema, US$0/month), RULE-137, FR-151, US-135, EC-248..EC-251, TC-493..TC-497, API-223..API-225, tables `platform.staff_credential`, `staff_totp_factor`, `staff_backup_code`, `staff_lockout`, `staff_password_reset`; amendments to ADR-004, ADR-027, ADR-028, ADR-036, ADR-038, ADR-039; API-104, API-117, API-118, API-179, API-181..API-183, API-198..API-203, API-214..API-218, API-220..API-222 changed (staff paths `{staffId}`); EC-242, TC-483 changed; `PLATFORM_OWNER_STAFF_ID`; Q-11 added; no new error code; dated note in security-review §14.6. Gate revisions unchanged (03 and 04 stay 16) |

## 12. Owner decisions of 2026-12-18 (revision 3)

The owner reviewed revision 2 and decided the points below in chat on 2026-12-18. They are final; this revision applies them. Where a
decision reverses a CR-019 decision (Q-7, Q-13), the phase 03 documents are updated in this same PR (CLAUDE.md §2.7) and
`gates/03-analysis.approved` goes to revision 16.

### 12.1 Decisions and where they are applied

| # | Decision | Applied in |
|---|---|---|
| 1 | **No SSO at launch.** Google and Microsoft sign-in are dropped (reverses CR-019 Q-7 and Q-13). Sign-in is e-mail + password, then a code: the e-mailed code is always available; the authenticator app is optional, and when it is on the person chooses the app code or the e-mailed code at each sign-in (CR-017 behaviour) | ADR-039 (supersedes ADR-026), ADR-004 amendment; API-132..API-134, API-141..API-143 deferred; RULE-103, US-104, EC-177..EC-181 deferred |
| 2 | **Idle sign-out after 30 minutes** of inactivity for all users (was 60) | ADR-038 §2, §3; RULE-065, FR-063; API-documentation §1 |
| 3 | **Separate admin host** (for example `admin.<product>.<domain>`) with host-only `__Host-` cookies and no parent-domain cookie; staff and customer sessions stay separate, also for one e-mail that is both; staff sign in again with password + code every **2 hours** (D-W1). Resolves SEC-055 and SEC-066 | ADR-038 (supersedes ADR-025), ADR-027 amendment; API-198..API-203; RULE-133, FR-147, US-128, EC-236, EC-237 |
| 4 | **D-W2:** a sub-admin's catalogue changes are drafts; only the platform owner approves and publishes, with an e-mail notice | ADR-029 amendment; API-190 (draft and submit), API-212 (publish), API-213 (reject); RULE-114 note; US-129; EC-238 |
| 5 | **Plans and trials** (replaces D-W3): no account acts without a subscription; on activation the account gets a TRIAL plan; the owner sets trial days and features (limits) in plan settings; activation is manual until Wave D; SEC-074 is controlled by plan limits | ADR-040, ADR-032 amendment; API-172 (activation starts the trial), API-204..API-207; RULE-132, FR-146, US-127, EC-232, EC-233 |
| 6 | **D-W4 / RULE-130:** only the platform owner can open customers' knowledge, private and shared items; never chats or files; the private access log and the one general terms sentence stay; no hidden or unlogged access | ADR-028 amendment; API-174..API-177; RULE-130 note |
| 7 | **EU only.** Saudi region deferred (needs Saudi hosting and a lawyer check); no region choice at sign-up; routing simplified; a later region can be added without a rewrite | ADR-037 (supersedes ADR-024) §5 "How a second region can be added later"; API-138, API-168, API-193..API-197 deferred; RULE-102, NFR-033 notes |
| 8 | **Hosting:** Vercel Pro + Supabase Pro (Frankfurt), review at about 12 months; files on Cloudflare R2; DNS and SSL at Cloudflare, domain configurable | ADR-035 amendment, ADR-005 amendment; architecture §13.5..§13.9 |
| 9 | **AI keys:** customers' own keys only; OpenAI "Sign in with ChatGPT" is a future option only | ADR-031 amendment; ADR-041 §8 |
| 10 | **Web search per agent:** Off / Provider built-in (customer's key) / Platform via Tavily (owner pays); default on (provider search when supported, otherwise platform); owner or admin can switch it off per agent; a monthly platform-search limit per plan (pilot 300 per account per month) plus add-on packs; at the limit the agent answers without search and shows a clear message; usage page for customers, the owner sees usage across accounts; "one search = one web lookup an agent makes; answers from knowledge files or the AI itself don't count"; search provider behind an adapter (Brave possible later) | ADR-041, ADR-009 amendment; API-208..API-211; RULE-131, FR-145, US-125, US-126, EC-234, EC-235 |

### 12.2 Phase 03 changes (same PR)

New requirements (full text in the BRD, PRD, user stories and test cases; each marked "CR-020 (owner decision 2026-12-18)"):

| ID | Short text |
|---|---|
| RULE-131 | Web search per agent: modes Off / Provider / Platform, default on; platform searches count against the plan's monthly limit plus packs; at the limit the agent answers without search and says so; provider searches use the customer's key and never count; the definition of one search |
| RULE-132 | No account acts without a live subscription; activation starts the trial plan of the account type; the owner sets trial days and limits per plan; when the subscription ends writes are refused (reading, export, profile, security, leaving still work) and scheduled work pauses |
| RULE-133 | Staff use only the admin host with their own sign-in (password + code) and their own host-only session: idle 30 minutes, at most 2 hours; powerful staff actions need a fresh password + code; a login that is not staff gets the same answer as a wrong password |
| FR-145 | Web search modes per agent, monthly platform-search limit with packs, usage page for customers and usage across accounts for the owner |
| FR-146 | Plan settings (trial days and limits), subscription per account, trial start on activation, reminders and trial end, manual plan change until Wave D |
| FR-147 | Admin host with staff sign-in, staff session limits and staff re-authentication |
| US-125 | As an owner or admin, I set an agent's web search mode (or switch it off) |
| US-126 | As an account owner, I see how many web searches my account used this month; as the platform owner I see usage across accounts and add packs |
| US-127 | As the platform owner, I set plans with trial days and limits, and activation gives the account its trial |
| US-128 | As a staff member, I sign in on the admin host with password and code, separately from my customer login |
| US-129 | As the platform owner, I approve or reject catalogue changes that sub-admins submit as drafts |
| EC-232 | A write in an account whose trial or plan has ended (or that was never activated): refused with a clear message; reading and export still work |
| EC-233 | The trial ends while scheduled tasks and reminders are waiting: they pause and are not run back-dated when a plan is given |
| EC-234 | The platform-search limit is reached during a reply: the reply finishes without search and shows the limit message |
| EC-235 | The agent's AI provider or model has no built-in search, or the customer's provider organization has search switched off: `auto` falls back to platform search; `provider` answers without search and says so |
| EC-236 | One e-mail is both a staff login and a customer login: two separate sessions on two hosts; signing out of one leaves the other |
| EC-237 | A staff session reaches its 2-hour maximum during work: the next call asks for password and code again; the unsaved form stays in the page |
| EC-238 | A sub-admin submits a second draft of an agent while one is waiting for approval: refused, the waiting draft must be decided first |
| EC-239 | Only background requests (polling, live updates) for 30 minutes: the person is signed out; an answer that was being generated is still saved |
| TC-464..TC-476 | One test case per new story and edge case (test-cases.md) |

Changed by a note (text kept, note added): RULE-065 (idle 30 minutes for all users), RULE-101 (no SSO sign-up), RULE-102 (EU only, no
choice), RULE-114 (sub-admin drafts, owner publishes), RULE-120 (activation starts the trial), RULE-124 (limits come from the plan with
per-account overrides), RULE-130 (private and shared knowledge, never chats or files), FR-063, FR-119, FR-120, FR-121, FR-127, FR-130,
FR-139, FR-143, NFR-033 (no second region to test in Wave C), EC-174..EC-176, EC-191, P-19, UC-036, R-26, R-27, R-38.
Deferred (ids reserved): RULE-103, US-104, EC-177..EC-181 and their test cases.

### 12.3 Deferred design items (ids reserved, never reused)

API-132, API-133, API-134, API-138, API-141, API-142, API-143, API-168, API-193..API-197; ADR-024, ADR-025, ADR-026 (superseded, kept
for history and for a later region or SSO); the region projections, saga, hand-off, internal HMAC calls and two-region harness;
the job kinds `region.outbox_ship`, `region.command_apply` and `error.ship`; `identity.login_method`, `ops.oauth_pkce_state`; C-17.

### 12.4 Effect on the design security review (SEC-054..SEC-077)

The security review (security-review.md §13) is not rewritten here; the security-reviewer confirms these statuses when it reviews
revision 3.

| Finding | Effect of revision 3 | Proposed status |
|---|---|---|
| SEC-055 | Separate admin host, staff password + code at sign-in and every 2 hours, staff session idle 30 minutes (ADR-038 §3, D-W1) | Resolved by design |
| SEC-066 | Staff pages no longer share an origin with the customer app: everything staff-facing is on `ADMIN_HOST` with its own `__Host-msq_staff` cookie (SameSite=Strict); `Sec-Fetch-Site` + `Origin` check (ADR-038 §5) | Resolved by design |
| SEC-065 | Sub-admin catalogue changes are drafts; only the platform owner publishes, after re-authentication (API-212, API-201) | Resolved by design |
| SEC-074 | Invitations need a live subscription; the per-day and seat limits come from the plan (trial 5 per day, 5 seats, P) (ADR-040) | Resolved by design |
| SEC-076 | The owner confirmed private **and** shared knowledge items; never chats, chat attachments or meetings (ADR-028 amendment) | Resolved (owner decision) |
| SEC-063 | No regional staff session, no claims copied into a hand-off; `platform.staff` re-read on every call; staff sessions revoked on change (ADR-038 §3) | Resolved (most of it moot) |
| SEC-064 | All login-level endpoints and the re-authentication grant are on the one customer host; staff re-authenticate on the admin host (API-201); no SSO-only logins exist | Moot |
| SEC-056, SEC-067 | No hand-off and no inter-plane HMAC calls | Moot (deferred with ADR-037) |
| SEC-061 (b), SEC-062 | No Google or Microsoft identities | Moot (deferred with ADR-039) |
| SEC-077 (c) | Concerned the hand-off code | Moot |
| SEC-054 | Kept: re-authentication for API-174, API-181, API-182; extended to API-212 | Kept, extended |
| SEC-061 (a), (c) | Kept: the pending Supabase user is cleaned before a new sign-up (API-130) | Kept |
| SEC-077 (a) | The knowledge grant is now bound to the staff session (`staff_session_id`) | Kept, design changed |
| SEC-077 (b) | Invitation token in the URL path: unchanged | Kept (C2) |
| SEC-057..SEC-060, SEC-068..SEC-073, SEC-075 | Not affected by these decisions | Kept |

**Confirmed by the security-reviewer** in [security-review.md §14.2](../07-security/security-review.md) with three corrections: SEC-061 (b)
(no squatting, orphan clean-up) is the part that is kept, (a) and (c) are moot; SEC-064 is resolved by design; SEC-077 (c) is moot because
`identity.invitation_index` is not built. The five items below are answered in §14.3 (new findings SEC-078..SEC-088, decisions D-R1, D-R2).

New items for the security-reviewer in revision 3: (1) provider-side web search and RULE-013 / RULE-069 (search results are untrusted
text; no state-changing tool call after a search result in the same turn; ADR-041 §4); (2) staff sign-in must not reveal which logins
are staff (same answer and timing, no lockout count, API-198); (3) same-site requests between `APP_HOST` and `ADMIN_HOST` (both under one
parent domain, so `SameSite` alone does not separate them; ADR-038 §5); (4) the atomic platform-search counter and its release on failure
(ADR-041 §5); (5) the subscription guard checks `ends_at` at request time so a missed expiry job never lets an ended trial act (ADR-040).

### 12.5 Open questions for the owner (revision 3)

| # | Question | Proposed answer (P) | Owner answer |
|---|---|---|---|
| Q-6 | The new monthly budget that replaces NFR-011 (US$10): production is estimated at about US$180–400 plus platform search, staging about US$10–30 (ADR-035 amendment) | Accept as the Wave C budget; a phase 03 CR updates NFR-011 with the measured figure after the first pilot month | **Accepted** by the owner after the per-service breakdown (chat 2026-12-18 22:51 UTC), together with Supabase Realtime as designed |
| Q-7 | Trial defaults: 14 days; individual 1 seat, organization 5 seats; 10 agents; 5 invitations per day; 1 GB storage; 5 active tasks; 300 platform searches per month (ADR-040) | Accept as the day-1 plan settings (you can change them any time in plan settings) | **Accepted** (2026-12-18): day-1 plan settings; the owner changes them later in plan settings (ADR-040 §1) |
| Q-8 | Search packs: staff enter the number of searches per pack; a pack is valid 12 months and is given manually until Wave D (ADR-041) | Accept | **Changed** (2026-12-18): add-ons are **not** valid 12 months; an add-on **expires with the current main plan period** (unused add-ons expire with it). Add-ons cover **searches and tasks**; staff set the size and the price. Applied: RULE-135, FR-149, US-132, ADR-040 §5a, ADR-041 §3, data-model `account_addon`, API-208 (now `/admin/accounts/{accountId}/add-ons`) |
| Q-9 | Provider built-in search sends the search query to the customer's AI provider under the customer's key: add one line to the terms and the privacy notice for the lawyer's check (with R-26 and OQ-29) | Yes, the lawyer checks it with the other Wave C texts | **Answered with D-R1** (2026-12-18): the sentence "When provider search is used, your question may be sent to your AI provider's search service." goes into the privacy / data-transfer notice (RULE-012); the lawyer still checks the wording (BRD OQ-31) |
| D-R1 | Security re-review decision ([security-review.md §14.6](../07-security/security-review.md)): accept that RULE-013 is guaranteed only for platform search (SEC-078, before merge) | Yes, with the data-transfer notice sentence | **Yes** (2026-12-18): BRD RULE-013 note and RULE-012 sentence added; ADR-041 §2; condition R-M1 met |
| D-R2 | Security re-review decision: require the authenticator app for staff on the admin host (SEC-086, before C3) | Yes, at least for the platform owner | **Yes, stronger** (2026-12-18): every staff member (platform owner and sub-admins) signs in and re-authenticates on the admin host with password + **authenticator app code only**, no e-mailed code; onboarding by a one-time set-up link (new password + confirm, an e-mailed code for the first set-up only), the app must be enrolled before any admin action; a sub-admin's lost app is reset by the platform owner (logged, forces re-enrolment). Applied: RULE-134, FR-148, US-130, US-131, ADR-038 §3a, API-214..API-218. SEC-086 resolved by owner decision |
| Q-10 | (new, revision 3b) How does the **platform owner** get back in if he loses his own authenticator app? Nobody can reset his app in the admin portal (RULE-134, EC-244) | **Recommended:** one-time **backup codes** (10, P), shown once when he enrols the app, stored only as hashes, each usable once in place of the app code, all replaced when new ones are made, every use audited and e-mailed. Until answered: the documented recovery step that only the owner can run with the migration role (ADR-038 §3a) | **Answered, wider** (owner, 2026-12-18 22:29 UTC): backup codes apply to **every login that uses the authenticator app** (customers, organization members, staff, sub-admins and the platform owner), not only to the platform owner. Applied in revision 3c (§12.8): RULE-136, FR-150, US-133, US-134, ADR-004 amendment, ADR-038 §3a, API-219..API-222 |
| Q-11 | (new, revision 3d) Where staff logins are kept now that they are separate from customer logins. Supabase allows one user per e-mail per project, so a staff login with a customer's e-mail cannot be a second Supabase user in our project. Options: **(a)** a second Supabase project only for staff sign-in: about **US$10/month more** in production (one more compute instance; a free project would pause after a week without use, which is not acceptable for sign-in), plus a second set of auth settings, keys and backups; **(b)** staff logins in our own database (`platform` schema): **US$0**, strong password hashing (Argon2id) with a secret pepper, app secrets encrypted with the existing key, our own lockout and reset, reusing helpers already reviewed; risk: a small amount of our own security code, which the phase 07 review of slice C3 must check (ADR-042) | **Recommended: (b)**, applied in revision 3d. Needed before slice C3; until answered the design follows (b) | **(b) accepted** by the owner (chat 2026-12-19 08:42 UTC): staff accounts in their own table in our database, separate from Supabase sign-in |

### 12.6 Build plan changes

- **C1** adds the host guard (`APP_HOST`, `ADMIN_HOST`) and drops the two-region harness; the identity split stays (schemas `identity`
  and `platform` in the one EU database, role `msq_global`).
- **No hosting spike** (Q-5 moot).
- **C2** becomes "Sign-up, account menu, invitations": API-130, API-131, API-135..API-137, API-139, API-140, API-146..API-158; idle
  30 minutes; Turnstile. No Google / Microsoft, no hand-off, no C-17.
- **C3** adds the admin host sign-in and staff sessions (API-198..API-203), plans and subscriptions (API-204..API-207, API-172
  activation), and keeps the portal, audit, Logs page and knowledge access (no API-168, no API-196).
- **C5** adds the draft / approve / publish flow (API-190, API-212, API-213).
- **New C8 Web search modes and limits** (API-208..API-211, adapter, counters, usage pages), after C3 and C5; developer, strongest
  model, high (prompt-injection surface and billing counter).
- QA: UAT with a second test account on the one staging deployment (no second region).

### 12.7 Owner answers of 2026-12-18, 20:54 UTC (revision 3b)

The owner answered in chat on 2026-12-18 at 20:54 UTC; the answers are final and approved by him. This revision applies them; it does
not bump the gate revisions again (03 and 04 stay at 16 for CR-020).

| # | Answer | Applied in |
|---|---|---|
| 1 | **D-R1 = yes (SEC-078):** RULE-013 is guaranteed only for platform search; the privacy / data-transfer notice says "When provider search is used, your question may be sent to your AI provider's search service." Answers Q-9; the lawyer still checks the wording | BRD RULE-013 note, RULE-012 note, OQ-31; ADR-041 §2; architecture §13.8; api-sequence-diagrams wave-c-web-search; TC-485 |
| 2 | **D-R2 = yes, stronger (SEC-086):** staff use password + authenticator app code only on the admin host; one-time set-up link → new password + confirm → e-mailed code for the first set-up only → mandatory app enrolment before any admin action; sub-admin app reset by the platform owner (logged, forces re-enrolment); the platform owner's own recovery is Q-10 (proposed backup codes) | RULE-134, notes on RULE-104 and RULE-133; FR-148, FR-147 note; US-130, US-131, US-128 note; EC-240..EC-242, EC-244; TC-477, TC-478, TC-480..TC-484; ADR-038 §3a, ADR-004, ADR-027, ADR-028, ADR-039 amendments; architecture §13.1, §13.7, §13.8; data-model `platform.staff_invitation`, `staff.app_enrolled_at`, `staff_session.enrolment_only`; openapi and api-documentation API-117, API-180, API-181, API-198..API-201, API-203, new API-214..API-218, code `AUTHENTICATOR_APP_REQUIRED`; api-sequence-diagrams wave-c-staff-sign-in (redrawn), wave-c-staff-onboarding (new) |
| 3 | **Q-7 accepted:** the trial defaults are the day-1 plan settings | ADR-040 §1 |
| 4 | **Q-8 changed:** add-ons for searches and tasks, size and price set by staff, expire with the current plan period | RULE-135, notes on RULE-026, RULE-124, RULE-131; FR-149, FR-145 note; US-132, US-126 note; EC-243; TC-479; ADR-040 §5, §5a, ADR-041 §3, ADR-027 amendment; data-model `account_addon` (was `account_search_pack`); API-208 path and body, API-209, API-210 fields (`addOnSearchesRemaining`, `addOns`) |
| 5 | **Q-6:** the owner asked for a per-service breakdown and has not accepted yet | §12.5 (open) |

Design details chosen by the architect for these answers, marked (P): set-up link valid **24 hours**; set-up attempt 15 minutes; an
enrolment-only staff session lasts at most 30 minutes; a re-enrolment after a reset also sets a new password; for an e-mail that already
has a customer login the new password replaces that login's password (one login per e-mail, RULE-100) and every session of the login
ends (**revision 3d: replaced**, the staff set-up never touches a customer login, §12.9); a staff login without an enrolled app gets `403 AUTHENTICATOR_APP_REQUIRED` at the admin sign-in (this tells only someone who has the
correct password that the login is staff, accepted in security-review §14.3); a staff login cannot switch the app off on the customer host (revision 3d: withdrawn, §12.9);
an add-on given for a subscription without an end expires at the end of the current UTC month; a plan change before the end of the period
also ends the add-ons of that period; a sub-admin may give at most 1,000 searches or 50 tasks in one add-on.

**Affected IDs (revision 3b).** New: RULE-134, RULE-135, FR-148, FR-149, US-130..US-132, EC-240..EC-244, TC-477..TC-485,
API-214..API-218, error code `AUTHENTICATOR_APP_REQUIRED`, tables `platform.staff_invitation` (and, only if Q-10 is accepted,
`platform.staff_backup_code`; revision 3c: replaced by `identity.mfa_backup_code`, §12.8), audit actions `staff.invite`, `staff.setup_done`, `staff.app_enrolled`, `staff.app_reset`, `addon.grant`
(was `search_pack.grant`), BRD OQ-30, OQ-31. Changed: RULE-012, RULE-013, RULE-026, RULE-104, RULE-124, RULE-131, RULE-133 (notes),
FR-145, FR-147 (notes), US-126, US-128, TC-466, TC-468, TC-472, TC-473 (notes), API-117, API-180, API-181, API-198..API-201, API-203,
API-208..API-210, `account_search_pack` → `account_addon`. openapi.yaml stays 0.8.0 with **205** operations.

### 12.8 Owner answer to Q-10 of 2026-12-18, 22:29 UTC (revision 3c)

The owner answered Q-10 in chat on 2026-12-18 at 22:29 UTC; the answer is final. It is **wider than proposed**: backup codes apply to
**every login that uses the authenticator app**, on the customer host and on the admin host (customers, organization members, staff,
sub-admins and the platform owner). This revision applies it; it does not bump the gate revisions (03 and 04 stay at 16 for CR-020).

| # | Behaviour (owner, approved in chat) | Applied in |
|---|---|---|
| 1 | When the app is turned on (customer host API-119) or enrolled (admin host API-217), **10 one-time backup codes are shown once**, never retrievable again | RULE-136, FR-150, US-133; ADR-004 amendment §1; openapi `backupCodes` on API-119 and API-217; TC-486 |
| 2 | A backup code may be used **instead of the app code** at sign-in (customer second step, staff API-199) and re-authentication (API-007, API-201); each code once; the person sees how many are left | RULE-136; ADR-004 §2, §3; ADR-038 §3a; API-003, API-007, API-124, API-127, API-199, API-201 (`method: backup_code`), API-219, API-221; TC-487, TC-488 |
| 3 | A **new set** at any time after a fresh re-authentication; the old set stops working at once | API-220, API-222; ADR-004 §4; TC-489 |
| 4 | Every use sends an **alert e-mail**; for staff also the staff audit log the platform owner sees | ADR-004 §6, ADR-027 (`staff.backup_code_used`); TC-487 |
| 5 | Stored hashed, constant-time compare, rate-limited like codes, never logged, never returned after the first display; switching the app off (customer host, non-staff) or the platform owner's reset of a sub-admin (API-218) deletes the codes | data-model `identity.mfa_backup_code`; ADR-004 §3, §5, §7; API-117, API-218; TC-490, TC-491 |
| 6 | The platform owner's lost app: backup codes replace the migration-role runbook as the normal path (the runbook stays as last resort) | EC-244, US-134; ADR-038 §3a; API-216, API-217 (replacement); TC-492, TC-484 note |
| 7 | Kept: staff cannot switch the app off on the customer host (**revision 3d: withdrawn**, staff are separate identities, §12.9) | API-117 (unchanged), EC-242 |

Design details chosen by the architect, marked (P): codes of **10 characters** from the Crockford base-32 alphabet, shown `XXXXX-XXXXX` (about
50 bits each), input case-insensitive with spaces and hyphens ignored, never submitted automatically; **HMAC-SHA-256 with a keyring-derived key**
(no new secret) instead of a slow hash, compared in constant time with the login's unused hashes and consumed by a conditional update; **one
table for every login** (`identity.mfa_backup_code`: `user_id`, `set_id`, `code_hash`, `created_at`, `used_at`), because the app belongs to the
login; a backup code is accepted **wherever the app code is accepted** (also change password API-124 and the reset app step API-127, so a lost
phone can be recovered there), never to confirm a new app; a new set replaces the old one in one transaction with the login row locked;
**staff make a new set only on the admin host** (API-220 refuses a staff login with `403 AUTHENTICATOR_APP_REQUIRED`), because the customer
re-authentication also accepts the e-mailed code (D-R2); a staff member's use on **either** host writes `staff.backup_code_used`; the alert
e-mail is sent whatever the notification choices and suggests a new set at **2 or fewer** codes; making a set sends no e-mail; API-217 always
shows a new set (also when the login already had codes from the customer host); **every staff member can replace their own app** (API-216,
API-217 from a normal session with a fresh API-201 re-authentication; old factor kept until the new one is confirmed; `staff.app_replaced`,
alert e-mail); the EC-119 repair and the runbook also delete the codes; used rows stay until the next set; logins that turned the app on before
revision 3c have no codes until they make a set (the platform owner is asked to make one before anything else); Supabase Auth's own MFA
recovery codes (v2.197.0, off by default) are not used (ADR-004 amendment §8).

**Affected IDs (revision 3c).** New: RULE-136, FR-150, US-133, US-134, EC-245..EC-247, TC-486..TC-492, API-219..API-222, schemas
`BackupCodeSet`, `BackupCodeStatus`, table `identity.mfa_backup_code`, login activity events `mfa_backup_code_used`,
`mfa_backup_codes_created`, audit actions `staff.backup_code_used`, `staff.backup_codes_created`, `staff.app_replaced`. Changed: RULE-091,
RULE-134 (notes), FR-112, FR-148 (notes), US-131 (note), EC-244, OQ-30 (answered), TC-484 (note), API-003, API-007, API-117, API-119, API-124,
API-127, API-199, API-201, API-216..API-218, schemas `MfaVerifyRequest`, `ReauthRequest`, `ConfirmPasswordChangeRequest`,
`PasswordResetAppCodeRequest`, `StaffMfaVerifyRequest`, `StaffReauthRequest`, `AuthenticatorState`, `StaffSession`. No new error code.
openapi.yaml stays 0.8.0 with **209** operations. The phase 07 review of slice C3 checks this design (security-review §14.6 note).

### 12.9 Owner decisions of 2026-12-18, 22:44 UTC (revision 3d)

The owner decided in chat on 2026-12-18 at 22:44 UTC; the decisions are final. This revision applies them; it does not bump the gate
revisions (03 and 04 stay at 16 for CR-020).

| # | Decision (owner) | Applied in |
|---|---|---|
| 1 | **Staff and customer accounts are fully separate identities.** The same e-mail may be a customer login and a staff login; separate password, authenticator app (secret), backup codes, sessions and password reset; changing or resetting one never affects the other. Reverses the revision 3b "one login per e-mail" for staff, the "new password replaces the customer password" set-up rule and the API-117 staff refusal (removed) | ADR-042 (new), ADR-038 §3, §3a, §4, ADR-004, ADR-027, ADR-028, ADR-036, ADR-039 amendments; RULE-137, notes on RULE-100, RULE-133, RULE-134, RULE-136; FR-151; US-135; EC-242 (changed), EC-248, EC-249, EC-251; TC-483 (rewritten), TC-493, TC-494, TC-496, TC-497; data-model `platform.staff` (own id), `staff_credential`, `staff_totp_factor`, `staff_backup_code`, `staff_lockout`, `staff_password_reset`; openapi API-104, API-117, API-179, API-181..API-183, API-198..API-203, API-214..API-218, API-220..API-222, new API-223..API-225; architecture §13.1, §13.7, §13.8, §13.9, AR-18 |
| 2 | **Re-enabling the authenticator app always creates a new secret** (customers and staff): switching off deletes the secret and codes; switching on shows a new QR code and a new code set; the old entry stops working | Checked: the CR-016 / CR-017 design already does this for customers (API-118 removes every factor before enrolling a new one; API-117 removes every factor; revision 3c deletes the codes); recorded explicitly in the ADR-004 amendment revision 3d §2. For staff the revision 3b path "API-217 confirms an already verified app without a QR code" is **removed** (it existed only because staff shared the customer login); every staff enrolment is a new secret (ADR-042 §3). RULE-137, FR-112 note, EC-250, TC-495 |

**Key design question: where staff credentials live (ADR-042).** Supabase Auth keeps one user per e-mail per project (`email_exists`,
checked with Context7 on 2026-12-18), so a staff login for a customer's e-mail cannot be a second user in our project. Chosen: **a staff
credential store in our `platform` schema** (option B, US$0/month): Argon2id (64 MiB, 3 passes, parallelism 1) with a keyring-derived pepper
via Node's built-in `crypto.argon2` (Node 24 LTS from slice C3; built-in scrypt N = 2^17, r = 8, p = 1 as the fallback, re-hashed later);
RFC 6238 TOTP with a new 160-bit secret per enrolment, sealed with the existing envelope encryption, each code accepted once
(`last_used_step` by conditional update); staff backup codes in their own table with their own HMAC label; a staff lockout counter keyed by
the e-mail (RULE-066 numbers, also for unknown e-mails, separate from the customer counter); no Supabase call on the admin host. Rejected: a
second Supabase project (about US$10/month more in production, a second auth configuration; a free project pauses after a week), staff as
synthetic-e-mail users in the same project (not really separate), a hosted identity provider (cost, a new processor). The owner confirms
in Q-11 (§12.5).

Design details chosen by the architect, marked (P): staff change their own password with a fresh staff re-authentication (API-223; other
staff sessions end); a forgotten staff password is reset on the admin host with an e-mailed code **plus** the staff app code or a staff
backup code (API-224, API-225; the same answer for every e-mail; every staff session ends; no session is started), so a mailbox alone never
resets a staff password; a staff member without the app and codes asks the platform owner for API-218; API-215 is one database transaction
(no `202` save-pending answer any more); the platform owner's staff row is created by M5 without a password and he always gets a `reenrol`
link (ADR-036 amendment); staff security events go only to the staff audit log; the authenticator entry for staff uses the issuer
"<product> Admin" so it is distinguishable from the customer entry; the environment value becomes `PLATFORM_OWNER_STAFF_ID`.

**Affected IDs (revision 3d).** New: ADR-042, RULE-137, FR-151, US-135, EC-248..EC-251, TC-493..TC-497, API-223..API-225, schemas
`StaffPasswordChangeRequest`, `StaffPasswordResetRequest`, `StaffPasswordResetChallenge`, `StaffPasswordResetCompleteRequest`, tables
`platform.staff_credential`, `platform.staff_totp_factor`, `platform.staff_backup_code`, `platform.staff_lockout`,
`platform.staff_password_reset`, audit actions `staff.password_changed`, `staff.password_reset`, Q-11. Changed: RULE-100, RULE-133, RULE-134,
RULE-136 (notes), FR-112, FR-147, FR-148, FR-150 (notes), US-128, US-130 (notes), EC-236 (note), EC-242, TC-483, TC-490 (note), API-104,
API-117, API-118, API-179, API-181..API-183, API-198..API-203, API-214..API-218, API-220..API-222, schemas `StaffMember`, `StaffSession`
(`userId` → `staffId`), `StaffAppEnrolConfirmRequest` (`factorId` required), `StaffMfaVerifyRequest`, `StaffReauthRequest`;
`PLATFORM_OWNER_USER_ID` → `PLATFORM_OWNER_STAFF_ID`. No new error code. openapi.yaml stays 0.8.0 with **212** operations. The phase 07
review of slice C3 checks the staff credential store (security-review §14.6 note of 2026-12-18, revision 3d).

> **Note (2026-12-19):** the owner bought the parent domain **moaaztech.com**. Production hosts follow ADR-038, for example `squad.moaaztech.com` (customers) and `admin.squad.moaaztech.com` (staff). The domain stays configuration (`APP_HOST`, `ADMIN_HOST`). Staging keeps a separate registrable domain (SEC-081), for example the default `*.vercel.app` hosts.
