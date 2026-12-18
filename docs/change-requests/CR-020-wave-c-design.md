# Change Request CR-020 — Wave C design: tenancy, two regions and the admin portal

| Field | Value |
|---|---|
| Raised by | solution-architect, step **CR-W2** of `docs/backlog/wave-c-plan.md` §7, designing the requirements approved in CR-019 (merged to `main` on 2026-12-17) |
| Raised in phase | Pre-production (after phase 08 UAT), Wave C planning |
| Date | 2026-12-17 |
| Affects approved phase(s) | 04 only (ADRs, architecture, data model, OpenAPI, API documentation, sequence diagrams, technical options, project structure, traceability matrix). Phase 03 is not changed; no owner decision of CR-019 is reopened |
| Priority | High (every Wave C build slice C1..C7 waits for this CR) |
| Status | Proposed. Five owner questions in §7 (Q-1..Q-5), each with a proposed answer (P) |

> **Summary for the owner**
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

## 6. Decision (owner)

Merging this CR PR = approval of the design. Gate file `gates/04-design.approved` `revision:` bumped from 15 to **16**. The answers to
§7 can be given in the PR or in chat; the architect then updates the same PR (CLAUDE.md §2.6).

## 7. Questions for the owner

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
