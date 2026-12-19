# Wave C plan: many users and organizations (draft, 2026-12-14)

Status: **plan for the owner's review, not approved.** It turns Wave C of
[pre-production-roadmap.md](pre-production-roadmap.md) into a chain of change requests (CRs) and build slices. No requirement
changes until a Wave C CR is merged (CLAUDE.md rule 2.7). Production (phase 09) stays on hold.

> **Historical plan.** The owner's decisions of 2026-12-18 (CR-020 revision 3) changed Q-7 (no Google or Microsoft sign-in at launch) and
> Q-11 (EU only, no region choice; Saudi region deferred). Where this plan differs, CR-020 §12 rules.

> **Summary for the owner**
>
> - Wave C turns the single-owner app into a platform: **sign-up, individual and organization accounts, members with their own
>   login, each user's own AI key, agents per account with sharing, an admin portal with sub-admins, and strict data isolation**.
>   Delete account and deactivate/activate (ENH-014) move here from Wave A, because they depend on members and organizations.
> - Proposed in **two CRs, then the build**: **CR-W1 requirements** (business-analyst, strongest model) and **CR-W2 design**
>   (solution-architect with a security threat model, strongest model). Then 7 build slices, then a full code review and
>   security review of Wave C, then QA. CR numbers are given when each CR is written (CR-016 is Wave A).
> - **Before the design is approved** we need the step-1 capacity numbers (Wave E, ENH-030) and your choice on where customer data
>   is stored (EU or Saudi Arabia, §4). The design must not block steps 2 and 3 (100,000 and 1,000,000 users).
> - **12 questions for you are in §6.** The most important: Q-1 (can one person belong to several accounts), Q-3 (AI key per
>   member or per organization), Q-6 (what sub-admins may see), Q-11 (data location).

## 1. What Wave C covers

| ID | Item | Notes |
|---|---|---|
| ENH-019 | Sign-up for new users | Replaces BR-020 / RULE-065 "exactly one owner account, no sign-up" |
| ENH-020 | Account type at sign-up: **individual** (can add members, seat limit per plan) or **organization** (admins, members, share agents with all or chosen users) | Owner answer 7: every member has an own login |
| ENH-021 | Per-user AI connection (own API key or OpenRouter) with onboarding guide AR/EN | FR-087, BR-036; owner rule 3: the owner's AI keys are never used for user requests |
| ENH-022 | Each user or organization adds its own agents; sharing of agents and knowledge | Built-in agents become a platform catalogue |
| ENH-023 | Admin portal with **sub-admins** and permissions (account manager, operations) | Platform staff, separate from customer roles |
| ENH-024 | Data isolation between users and organizations | Tenant isolation; security review again |
| ENH-014 | Delete own account; admin deactivates and activates users | Moved from Wave A (owner answer 5 edge cases) |
| (new) | **Read-only account state** | The mechanism behind 9.1 "expired means read-only". Built in C, switched on by plans in Wave D |

Not in Wave C: plans, prices, payments, landing page, demo (Wave D); WhatsApp and Teams (Wave C2); rate limits and load tests
(Wave E, but the design must leave room for them).

## 2. Starting point (what exists on `main`)

| Area | Today | What it means for Wave C |
|---|---|---|
| Data model | **ADR-016**: `account_id` on every business table; `app_user.role` has `owner`, with `admin`, `member` reserved; tables `organization`, `membership`, `plan`, `subscription`, `agent_pack` reserved, not built | Good base: Wave C adds tables, not a rewrite |
| Isolation | Repository functions filter by account; RLS policies exist **but the server connects as the database owner**, so RLS only protects the Data API and Realtime. Restrictive `require_aal2` policies on every table (CR-007) | Today the **code is the only guard** for server requests. With many customers one missed filter leaks data. Design decision D-1 (§5) |
| Sign-in | Supabase Auth, email sign-ups **off**, TOTP second factor required; `owner-setup.ts` refuses a second owner | Sign-up, e-mail verification, invitations, MFA policy (optional MFA comes from Wave A, CR-016) |
| AI keys | One connection per account, encrypted (ADR-014, RULE-050) | Per-user or per-account key (Q-3) |
| Agents | 8 built-ins seeded per account; custom agents per account; aliases unique per account | Catalogue + per-account copies or references (D-4) |
| Channels | Telegram link per user, external user unique globally (FR-088 ready) | Works for many accounts |
| v2 text already approved | BR-030..BR-040, FR-080..FR-094, US-090..US-092 at business level, "acceptance criteria to be written in the v2 analysis" | CR-W1 writes that analysis; several texts conflict with the owner's 2026-12-14 answers (§3) |
| Hosting | ADR-005: **Vercel Hobby (personal, non-commercial use only)** and Supabase Free, Frankfurt | Paying customers need paid plans; decision in CR-W2 with Wave E numbers |

## 3. Approved texts that conflict with the owner's answers of 2026-12-14 (CR-W1 must fix)

| Approved text | Conflict | Proposed fix |
|---|---|---|
| PRD release plan: "v2 after the owner's go decision after 1–3 months of v1 use" | The owner decided to build many users before production | Record the go decision (owner, 2026-12-14) and the new release order (roadmap §3) |
| BR-020, RULE-065, FR-063: one owner, no sign-up | ENH-019 | Rewrite for many accounts; the existing owner becomes the **platform owner** plus the owner of their own account |
| BR-030: individual or organization, with members only for organizations | Individuals can add members (seats), each with own login | Extend BR-030 |
| BR-031 / FR-082: plans "single agent, pack, full team, organization per pack per seat" | Roadmap: plans per account type with seats, storage quota and add-ons, all editable by the owner (9.3) | Mark for Wave D; Wave C only needs the **seat count** and **limits** as settings |
| BR-036 / FR-087 | Rule 3: no user request ever uses the owner's AI key; the demo uses recorded conversations | Add as a business rule with a test |
| BR-035, BR-040, FR-044, FR-090: WhatsApp = Coordinator only | Roadmap 9.5: users chat with the agents on WhatsApp | Wave C2 CR, after checking Meta's current WhatsApp Business policy on AI assistants (research, sources cited) |
| ADR-005: Vercel Hobby | Non-commercial use only | CR-W2 hosting ADR |

## 4. Before the design (CR-W2) is approved

1. **Capacity step 1 in numbers (Wave E, ENH-030).** From answer 1: step 1 up to 10,000 registered users, step 2 up to 100,000,
   step 3 up to 1,000,000. Needed: users online at once (assumption 5 to 10 %), requests per second at peak, AI calls per minute,
   storage per account. Proposed: the solution-architect writes these as NFRs in CR-W1 (marked P), the owner confirms them.
2. **Where customer data is stored.** Staging is in Frankfurt (EU). Saudi customers fall under PDPL, EU customers under GDPR.
   Options: (a) everything in the EU; (b) Saudi data in Saudi Arabia (ADR-005 names Azure Saudi Arabia East as the residency
   path); (c) EU first, a Saudi region later for organizations that require it. The legal position must come from a lawyer or
   official sources, not from us. This decides hosting and backups.
3. **Phase 02 refresh, light.** Sign-up and onboarding patterns and competitor account models for Arabic AI agent platforms
   (market-analyst, cheaper model). Prices wait for Wave D.

## 5. Design decisions CR-W2 must make (proposals, not decisions)

| # | Decision | Options | Proposal (P) |
|---|---|---|---|
| D-1 | How isolation is enforced | (a) code filters only, plus cross-account tests; (b) server sets the caller's account in each database transaction and connects with a role that **obeys RLS**, so the database refuses other accounts' rows even when code forgets a filter | **(b)** for all customer requests, the owner role only for migrations and named platform jobs; plus automated two-account tests on every API route. Check connection pooling behaviour in current Supabase docs |
| D-2 | Account model | One `account` table with `type` (individual, organization) and members through `membership` (account owner, admin, member) | One table with type; the account is the unit for limits, billing and data |
| D-3 | Platform staff | Same roles as customers, or separate | **Separate** `platform_role` (platform owner, account manager, operations) with permissions; staff see account **metadata** by default, never content (Q-6) |
| D-4 | Agents | Copy built-ins into each account (today) or reference a versioned platform catalogue | **Catalogue** (versioned, holds the expertise base of ENH-018) + account agents; sharing table for "all members" or "chosen members" |
| D-5 | Knowledge scopes | Today: per account, per agent | Add **private to a user**, **shared with chosen members**, **whole account**; organization admin controls sharing |
| D-6 | AI connection | Per account or per member | Depends on Q-3; encryption as ADR-014, one key never readable by another account |
| D-7 | Sign-up protection | E-mail verification, bot check, rate limits | All three; MFA required for platform staff; organizations may require MFA for members |
| D-8 | Current owner data | Keep as account 1 | Account 1 stays; the owner also gets the platform-owner role; a migration test on a copy of staging first |
| D-9 | Read-only and deactivated states | Flag checked in each action | One account state (`active`, `read_only`, `deactivated`, `deleting`) checked in one place before every write and every agent call; agents answer with the 9.1 message |
| D-10 | Audit | Today: activity log per account | Platform audit log for every staff action (who, what account, why), kept per legal rules |
| D-11 | Hosting step 1 | Vercel Pro + Supabase Pro, or Azure | Decide with §4 numbers and data location |
| D-12 | Background jobs | One queue for all | Per-account fairness so one account cannot delay others (links to ENH-031 rate limits) |

The security-reviewer joins CR-W2 for a **threat model of the multi-account design** (who can see what; staff access;
invitation and sign-up abuse; cross-account leaks through search, files, Realtime, channels and exports).

## 6. Questions for the owner (answers go into CR-W1)

| # | Question | Proposed answer (P) |
|---|---|---|
| Q-1 | Can one person (one e-mail) belong to several accounts, e.g. their own and their employer's organization? | Yes, one login, a switch between accounts; data never mixes |
| Q-2 | Can a member of an individual account see the account owner's chats and knowledge? | No. Each member's chats are private; the owner shares chosen agents and knowledge |
| Q-3 | Who brings the AI key in an organization: the organization (admin sets one key for all) or each member? | Organization key by default; the admin may allow members to use their own key |
| Q-4 | Who can create agents in an organization? | Admins; members only if the admin allows it |
| Q-5 | Can an individual account become an organization later (upgrade)? | Yes, with its data kept |
| Q-6 | What may sub-admins (account manager, operations) see? | Account details, members, usage numbers and errors; **never** chats, knowledge or files. Content access only with the customer's written consent, time-limited, logged |
| Q-7 | Sign-in methods at launch | E-mail and password; "Sign in with Google / Microsoft" later |
| Q-8 | Second factor for customers | Optional for individuals (CR-016 rule); an organization can make it required; required for platform staff |
| Q-9 | Delete account: grace period | 14 days to undo, then deleted; invoices and legal records kept as the law requires (the roadmap answer 5 list becomes edge cases) |
| Q-10 | Organization owner leaves | Must transfer ownership to another admin or delete the organization; the last admin cannot leave |
| Q-11 | Where customer data is stored (§4.2) | (c) EU first, a Saudi region later for organizations that require it, if the lawyer confirms PDPL allows it |
| Q-12 | Free sign-up before paying? | Sign-up is free; using agents needs a plan (9.1 prepaid). Until Wave D exists, new accounts start in read-only state and the owner can activate them by hand (useful for a closed pilot) |

## 7. Proposed CR chain and build

```mermaid
flowchart LR
  A[CR-016 Wave A merged] --> W1
  E1[Wave E step-1 numbers] --> W2
  L[Data location decision] --> W2
  W1[CR-W1 Wave C requirements<br/>business-analyst] --> W2[CR-W2 Wave C design<br/>architect + threat model]
  W2 --> C1[C1 tenancy core + isolation]
  C1 --> C2[C2 sign-up, invitations, MFA policy]
  C1 --> C3[C3 platform roles + admin portal]
  C2 --> C4[C4 per-user AI connection + guide]
  C2 --> C5[C5 agents catalogue + sharing]
  C5 --> C6[C6 knowledge scopes + sharing]
  C3 --> C7[C7 account states, delete account, deactivate]
  C4 & C6 & C7 --> R[Code review + security review of Wave C]
  R --> Q[QA regression + two-account tests]
```

| Step | Content | Who, model and effort (CLAUDE.md §6) |
|---|---|---|
| CR-W1 | **Written as CR-019** (`docs/change-requests/CR-019-wave-c-accounts-organizations.md`, 2026-12-16). Requirements: BRD rules and edge cases (roadmap answer 5 list included), PRD FRs/NFRs replacing FR-080, FR-081, FR-086, FR-087, FR-091, FR-092, FR-094 drafts, use cases, user stories with acceptance criteria (US-090..US-092 completed, new ones), test cases, traceability | business-analyst, strongest model, high |
| CR-W2 | **Written as CR-020** (`docs/change-requests/CR-020-wave-c-design.md`, 2026-12-17; ADR-022..ADR-036, API-130..API-197). ADRs (D-1..D-12), data model and migration plan, OpenAPI for new endpoints, sequence diagrams (sign-up, invitation, account switch, staff access), threat model, hosting step 1 | solution-architect + security-reviewer, strongest model, high |
| C1 | Tenancy core: account types, memberships, account context per request, RLS-obeying connection, two-account test harness | developer, strongest model (migration and security) |
| C2 | Sign-up, e-mail verification, invitations, seat limit as a setting, MFA policy | developer, strongest model (auth) |
| C3 | Platform roles, admin portal, staff audit log | developer, strongest model (permissions) |
| C4 | Per-user AI connection, onboarding guide AR/EN | developer, cheaper model, medium |
| C5 | Agent catalogue, account agents, sharing | developer, cheaper model, medium (migration part strongest) |
| C6 | Knowledge scopes and sharing | developer, strongest model (isolation in search) |
| C7 | Account states, read-only, delete account with grace period, deactivate/activate | developer, strongest model (data deletion) |
| Review | Code review and security review of all Wave C | code-reviewer, security-reviewer, strongest model, high |
| QA | Regression, two-account isolation tests, UAT with a second test account | qa-engineer, cheaper model, medium |

Each build slice is its own PR, references story IDs, and needs the owner's approval for any staging database migration.

## 8. Links to other waves

- **Wave B (agents):** ENH-016 skills and ENH-017 bilingual tests can run any time. **ENH-018 knowledge layers** needs D-4/D-5:
  the expertise base belongs to the catalogue, learned memory is private per user. Proposal: design ENH-018 inside CR-W2, build
  it after C6.
- **Wave D (commercial):** plans switch accounts between `active` and `read_only` (D-9) and set the seat and storage limits that
  C2 and C6 read as settings.
- **Wave E (scale):** step-1 numbers are an input (§4); rate limits per account and per plan (ENH-031) use the account context of
  C1 and the job fairness of D-12.
- **Wave C2 (channels):** WhatsApp and Teams link to users and accounts from C1 and C2.

## 9. Next steps

1. Owner reviews CR-016 (Wave A) and this plan; answers §6 (proposed answers stand where unchanged).
2. Start a **fresh session on the strongest model** (`/model`, owner only) for CR-W1.
3. Wave A build runs on the cheaper model once CR-016 is merged; CR-W1 can be written in parallel only if the owner asks
   (one helper at a time).
