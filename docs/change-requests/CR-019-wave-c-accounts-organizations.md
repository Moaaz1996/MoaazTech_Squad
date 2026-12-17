# Change Request CR-019 — Wave C requirements: accounts, organizations and the admin portal

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz): go decision for Wave C of 2026-12-14 and answers Q-1..Q-20 of 2026-12-16 in chat. Written up by the business-analyst as step **CR-W1** of `docs/backlog/wave-c-plan.md` §7 |
| Raised in phase | Pre-production (after phase 08 UAT), while planning Wave C of `docs/backlog/pre-production-roadmap.md` |
| Date | 2026-12-16 |
| Affects approved phase(s) | 03 only (BRD, PRD, use cases, process diagrams, user stories, test cases, impact analysis, traceability matrix). **Phase 04 is not changed here**: the design is the next change request, CR-W2 (§8) |
| Priority | High (Wave C is the step from a personal app to a product for many customers; the design CR-W2 and every Wave C build slice wait for this CR) |
| Status | Proposed. **All owner questions are decided:** Q-1..Q-12, the capacity steps and the Logs page in §7.1; **Q-13..Q-20 and the smaller defaults in §7.2 and §7.3 (answered in chat on 2026-12-16)**. Merging this PR approves the CR with those decisions |

> **Summary for the owner**
>
> This CR turns your Wave C answers of 2026-12-16 into requirements: rules, edge cases, features, use cases, user stories and test
> cases. **It is requirements only.** It does not choose technology, does not design the database or the API, and changes no code.
> That is the next step, CR-W2 (§8).
>
> 1. **Accounts.** Anyone can sign up for free with e-mail and password, or with Google or Microsoft. One e-mail = one login. With
>    that login a person can have **one individual account** (always exactly one user) and be a member of **many organizations**
>    (once in each). The account menu switches between them; data of different accounts never mixes.
> 2. **Region.** Each new account chooses where its data is stored: **Saudi Arabia or the EU**. The screen says that this cannot be
>    changed later. Data is never moved between regions. Your lawyer still has to confirm this is enough for PDPL and GDPR; until then
>    it is a dependency and a risk (R-26), not a fact.
> 3. **Organizations.** One owner, admins and members. Invitations by e-mail (link valid 3 days). The owner must hand over ownership
>    or delete the organization before leaving; the last admin cannot leave. The authenticator app stays optional for everyone
>    (Q-14). An individual account can be **upgraded** to an organization: data is kept, the old subscription ends,
>    and an organization plan is needed.
> 4. **AI keys.** Every account uses its own AI key. In an organization one key serves everyone, unless the admin allows members to
>    use their own. **Your own AI keys are never used for any customer request** (RULE-113).
> 5. **Agents.** Only you and sub-admins you allow create agents, in a **catalogue**. Customers use catalogue agents with their own
>    knowledge. In an organization every enabled agent is available and the admin chooses "all members" or "chosen members" per agent (Q-15).
> 6. **Admin portal.** You add sub-admins with permissions. Staff, you included, see account details, members, usage numbers and
>    errors, **never content**; the one exception you decided is that you alone may open customers' knowledge items (logged, with a reason). Every staff action is logged. A new **Logs page** (ENH-038) lists errors so you can follow issues.
> 7. **Account life.** New accounts are **read-only until you activate them by hand** (closed pilot, until payments come in Wave D).
>    Deleting an account gives **30 days to undo**; invoices and legal records are kept.
> 8. **Size.** Step 1 = 10,000 registered users, about 1,000 online at once. The step-1 numbers are derived openly in PRD §6.1 and
>    confirmed by you as **planning targets** (Q-20): estimates, not measurements, to be proven by the Wave E load tests. They cover the
>    platform only: the AI runs on the customers' keys. An account can have up to **100 agents**.
> 9. **Your answers of 2026-12-16 to Q-13..Q-20 (§7.2):** no extra step after Google or Microsoft sign-in (the account is then only as safe
>    as that Google or Microsoft account, risk R-38); the authenticator app stays optional for everyone; the platform owner sees which
>    members use each agent (usage only); **the platform owner alone may open customers' knowledge items** (logged, with a reason,
>    disclosed in the terms; the lawyer must confirm, R-39, OQ-29); one channel link points to one account at a time.

## 1. What is wrong or missing

The approved requirements describe **one owner** using one private account (BRD §1, BR-001). Multi-user and organizations exist only
as **v2 drafts** (BR-030, BR-036, BR-037, FR-080..FR-094, US-090..US-092) written before any owner decisions, with no rules, edge
cases or test cases. On 2026-12-14 the owner decided to go ahead with Wave C (accounts, organizations, platform roles and the admin
portal), and on 2026-12-16 he answered the twelve questions Q-1..Q-12 of `docs/backlog/wave-c-plan.md` §6. The documents do not yet
say:

- how sign-up works (free, e-mail and password, Google, Microsoft), how many accounts one e-mail may have, and how a person moves
  between them;
- where data is stored (two regions) and that the region never changes;
- the roles in an organization, invitations, removing a member, leaving, ownership transfer and upgrading an individual account;
- whose AI key is used in an organization, and that the platform owner's key is never used for customers;
- who creates agents (only platform staff) and how customers use them;
- what platform staff may and may not see, how sub-admins and permissions work, and what is logged;
- the account states (active, read-only, deactivated, deleting), activation by hand, deleting an account or a login with 30 days to
  undo;
- tenant isolation as a testable requirement (two-account tests, ENH-024);
- the roadmap's "answer 5" list (account deletion, member removal, export, deactivation) as edge cases;
- capacity targets for the growth steps, and a Logs page for errors (new owner request, ENH-038).

## 2. Why it matters (evidence)

- `docs/backlog/wave-c-plan.md` §7: the design (CR-W2) and every build slice C1..C7 start only after these requirements are approved.
- `docs/backlog/pre-production-roadmap.md`: ENH-020 (members in individual accounts), ENH-022 (customer-made agents), ENH-023
  (platform roles), ENH-024 (isolation) and the "answer 5" list are open and partly contradicted by the owner's answers (Q-2, Q-4).
- Owner chat 2026-12-16: answers Q-1..Q-12, capacity steps (10k / 100k / 1M registered users, 5–10% online at once), the rule that no
  user request ever uses the owner's AI key, and the request for a Logs page.
- Today's code connects to the database as its owner, so database row rules alone do not separate accounts (wave-c-plan §3). Without
  testable isolation requirements (RULE-118, NFR-032, TC-444..TC-446) a missed check could show one customer's data to another (R-28).
- CR-017 (RULE-089): "the password alone never signs in; a code is asked at every sign-in". Sign-in with Google or Microsoft was fitted to this rule
  by the owner's decision Q-13: no extra step after the provider (R-27, R-38).

## 3. Proposed change

### 3.1 Rules (summary; full text in BRD §6.19)

| Rule | In short |
|---|---|
| RULE-100 | One login per e-mail; at most one individual account; member of many organizations, once in each (Q-1) |
| RULE-101 | Free sign-up on the web with e-mail and password (RULE-097, RULE-098) or Google / Microsoft; e-mail confirmed by a code before anything is created; rate limit and bot check (P) |
| RULE-102 | Two data regions, Saudi Arabia and EU; chosen once per account with the hint that it cannot be changed; never moved (Q-11) |
| RULE-103 | Sign in with Google or Microsoft: only verified e-mails; linking to an existing login after a password sign-in; **no extra step after the provider** (Q-7, Q-13) |
| RULE-104 | Authenticator app **optional for everyone**: individuals, organization members and platform staff; no organization can require it (Q-14; replaces the Q-8 organization policy) |
| RULE-105 | One active account at a time; account menu; switching never mixes data; last used account opens; one channel link points to one account membership at a time (Q-1, Q-17) |
| RULE-106 | An individual account has exactly one user, no members (Q-2; supersedes ENH-020's members) |
| RULE-107 | Organization roles: one owner, admins, members; what each may do (Q-1, Q-3, Q-10) |
| RULE-108 | Invitations: by e-mail with a role, link valid **3 days** (owner), single use, 50 a day per org |
| RULE-109 | Removing a member or leaving: access ends at once; shared items stay; private items deleted after 30 days, export offered first (Q-16) |
| RULE-110 | Exactly one owner; transfer or delete before leaving; the last admin cannot leave (Q-10) |
| RULE-111 | Upgrade an individual account to an organization: data kept, old subscription cancelled, org plan needed, read-only until activated, cannot be undone (P) (Q-5) |
| RULE-112 | One AI connection per account; org key for everyone by default; admin may allow members' own keys (Q-3) |
| RULE-113 | The platform owner's AI keys are never used for any user request, job, check, demo or support action |
| RULE-114 | Agents are created only by the platform owner and permitted sub-admins, in a catalogue; customers use them with their own knowledge; admin chooses "all members" or "chosen members" per agent (Q-4, Q-15) |
| RULE-115 | Platform roles: one platform owner (not removable), sub-admins with permissions; default roles (P) (ENH-023) |
| RULE-116 | Staff see account details, members, usage numbers and errors, never content, also the platform owner, **except** RULE-130 (Q-6, Q-16) |
| RULE-117 | Staff audit log: who, when, which account, before and after, reason (P); read-only; kept 2 years (P, lawyer to confirm) |
| RULE-118 | Tenant isolation: a user reads or changes only data of the active account in which they are an active member (ENH-024) |
| RULE-119 | Account states: active, read-only, deactivated, deleting; what each allows |
| RULE-120 | Closed pilot: new and upgraded accounts are read-only until staff activate them by hand (Q-12) |
| RULE-121 | Delete an account: re-authentication and a phrase; 30 days to undo; invoices and legal records kept (Q-9) |
| RULE-122 | Delete my login: refused while the user owns an organization (an org in "deleting" still counts until deleted for good, P); 30 days to undo |
| RULE-123 | Staff deactivate and activate an account with a reason; data kept; owner informed (P) |
| RULE-124 | Limits are settings: seats, storage, scheduled tasks, enabled agents (**100 per account**, Q-20); pilot defaults; no prices or payments (Wave D) |
| RULE-125 | Logs page: errors with time, account, user id, area, message and reference; never content; kept 90 days (P) (ENH-038) |
| RULE-126 | Knowledge sharing scopes in an organization: private, chosen members, whole organization (Q-16) |
| RULE-127 | An export covers one account; members export their own content; the owner's export never includes members' private items; "Delete everything" in an organization is owner-only and never touches members' private items (Q-16) |
| RULE-128 | Today's data becomes individual account 1 in the EU region; the owner also gets the platform-owner role (Q-18) |
| RULE-129 | The platform owner sees which members use each agent: usage metadata only (Q-15) |
| RULE-130 | **Exception to Q-6:** only the platform owner may open customers' knowledge items (not chats, attached files, meetings or other content), with a reason, every access in the staff audit log, disclosed in the terms and privacy policy; cannot be granted to any other role (Q-16) |

### 3.2 Changes per document

| Document | Section | Current | Proposed |
|---|---|---|---|
| `docs/03-analysis/BRD.md` | Version 0.13, §1, §3, §4 | One owner; v2 ideas only | Wave C go decision (2026-12-14) noted; 5 new stakeholders (individual user, org owner, org admin, org member, sub-admin); "In scope (Wave C, CR-019)" paragraph |
| BRD | §5 | BR-030 (multi-user, v2), BR-036, BR-037 (drafts) | BR-030 rewritten for Wave C (old text struck through); **BR-036, BR-037 superseded by CR-019**; **BR-043..BR-053** added; CR-019 notes on BR-002, BR-014, BR-015, BR-020, BR-031..BR-035, BR-038..BR-040 |
| BRD | §6 | Rules for one owner | Notes on RULE-012, RULE-042, RULE-062, RULE-063, RULE-065, RULE-067 ("per account"); new **§6.19** with RULE-100..RULE-130 |
| BRD | §7, assumptions, constraints, dependencies, glossary, open questions | — | **EC-170..EC-231** (the roadmap's "answer 5" list included; EC-182, EC-183 superseded); AS-7..AS-10; legal, privacy and hosting constraints; dependencies (lawyer, Google, Microsoft, CR-W2, Waves D and E); 13 glossary terms; OQ-28 (decided), OQ-29 (lawyer) |
| `docs/03-analysis/PRD.md` | Version 0.14, §1, §3, §4 | One owner role; F-17 v2 draft | Roles: user, individual account, org owner, admin, member, platform owner, sub-admin; features **F-18** (accounts and organizations) and **F-19** (admin portal); notes on FR-002, FR-003, FR-063 |
| PRD | §5 | FR-080..FR-094 v2 drafts | **Superseded:** FR-080, FR-081, FR-086, FR-087, FR-091, FR-092, FR-094. **Moved to Wave D:** FR-082..FR-085, FR-093. **Moved to Wave C2:** FR-088..FR-090. New **§5.3 FR-119..FR-144** (FR-129 meaning replaced by Q-14) |
| PRD | §6 | NFR-001..NFR-026 | **NFR-027..NFR-039** (capacity step 1, growth steps, isolation, residency, Logs page, staff audit, fairness, abuse, accessibility and localisation); new **§6.1** shows how the step-1 numbers are derived (assumptions A1..A11, planning targets confirmed by the owner, Q-20) |
| PRD | UX, data, integrations, release plan, open questions | — | Screens 11–15; data entities in words (no data model); Google and Microsoft sign-in as integrations; release rows Wave C, Wave C2, Wave D; PQ-6 (decided), PQ-7 (lawyer) |
| `docs/03-analysis/use-cases.md` | Actors, §2a, §3 | One owner | 5 actors; Wave C use-case diagram (Mermaid); **UC-028..UC-043** (UC-041 superseded by Q-14); CR-019 notes on UC-001, UC-002, UC-003, UC-021 |
| `docs/03-analysis/process-diagrams.md` | Index, new diagrams | P-01..P-18 | **P-19** sign-up with region, **P-20** invitation, **P-21** account switch, **P-22** delete with 30 days to undo, **P-23** ownership transfer, **P-24** platform owner opens a knowledge item (Mermaid, swimlanes) |
| `docs/03-analysis/user-stories.md` | Epics | E-90 v2 drafts | Epic **E-15** with **US-103..US-124** (Gherkin, priority, size, links; US-106 partly superseded by Q-14); US-090 moved to Wave D; **US-091 superseded by US-106..US-108**; **US-092 superseded by US-111 and US-110**; note on US-008 |
| `docs/03-analysis/test-cases.md` | New §14d | — | **TC-380..TC-463**, all "Not run" (positive, negative, boundary; two-account isolation tests TC-444..TC-446) |
| `docs/03-analysis/impact-analysis.md` | Impacts, risks, open questions | — | 8 impact rows (users, operations, data, integrations, legal, cost, support, security); **R-26..R-39**; IQ-4 (decided), IQ-5 (lawyer) |
| `docs/traceability-matrix.md` | §1, §2, §3, new §19 | — | Rows for every new ID; API and ADR columns "(CR-W2)"; §19 coverage check and counts |
| `gates/03-analysis.approved` | `revision:` | 14 | **15** (CR-019 added to the list) |

### 3.3 Test cases (summary)

84 new test cases **TC-380..TC-463** in test-cases.md §14d (TC-394..TC-396 superseded by Q-14). Each new RULE, EC, FR, NFR and US has at least one. Groups:
sign-up, logins and region TC-380..TC-393; organizations, invitations, members, ownership and upgrade
TC-401..TC-415; authenticator app optional for everyone TC-457 (TC-394..TC-396 superseded); account switch and channel links TC-397..TC-400 and TC-455; AI keys TC-416..TC-420; catalogue
TC-421..TC-423; states and deletion TC-424..TC-434; admin portal, audit and limits TC-431..TC-438; Logs page TC-439..TC-443;
isolation TC-444..TC-446; knowledge scopes and export TC-446..TC-448 and TC-463; usage per member TC-458; platform owner's knowledge access TC-459..TC-462; capacity, fairness and accessibility TC-449..TC-454; account 1
TC-456. The isolation tests always use **two test accounts** and check every path (lists, search, file links, exports, Telegram,
background jobs).

### 3.4 Roadmap items

| Item | Change |
|---|---|
| ENH-020 | **Marked by Q-2:** individual accounts have exactly one user; the "individuals can add members" part is dropped. Members exist only in organizations |
| ENH-022 | **Changed by Q-4:** customers do not create agents; only the platform owner and permitted sub-admins do, in the catalogue. Sharing inside an organization is decided in Q-15 / Q-16 |
| ENH-023, ENH-024 | Covered by RULE-115..RULE-118, FR-132..FR-134, FR-137, NFR-032 |
| **ENH-038 (new)** | Logs page in the admin portal (RULE-125, FR-135, FR-136, NFR-034, US-118, TC-439..TC-443). Release: Wave C |
| **ENH-039 (new)** | Wave D: free periods, lifetime plans and free plans, granted to an account more than once (Q-12). Not in this CR's requirements |

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | New: BR-043..BR-053, RULE-100..RULE-130, EC-170..EC-231, FR-119..FR-144, NFR-027..NFR-039, UC-028..UC-043, P-19..P-24, US-103..US-124 (epic E-15), TC-380..TC-463. Superseded or moved: see §5. Counts after CR-019: business requirements 53, business rules 127, edge cases 228, FRs 116, NFRs 39, use cases 43, user stories 101, TCs 463 (7 superseded) |
| Design / API / data model | **None in this CR.** CR-W2 designs it: ADRs for wave-c-plan D-1..D-12, data model and migration plan, OpenAPI, sequence diagrams, threat model, hosting step 1. Gate 04 is not touched |
| Code already written | None changed. Wave C touches almost every part of the app (every data access gets an account), so the build is split into slices C1..C7 (§8) |
| Legal / compliance | Data residency in two regions and erasure rules depend on the owner's lawyer (PDPL, GDPR): **dependency and risk R-26, not a fact**. Q-19 (decided): only a minimal login record may be kept outside an account's region. The platform owner's access to knowledge items (Q-16) needs the lawyer too (R-39, OQ-29) |
| Security | Isolation (R-28), staff access without content (R-29), sign-up and invitation abuse (R-31), wrong active account (R-35); no extra step after Google / Microsoft sign-in, so such an account is only as safe as the provider account (R-27, R-38, Q-13); the platform owner's access to knowledge items (R-39, Q-16) |
| Operations / cost | Hosting must change before paying customers (R-32: today's free tiers are personal and non-commercial, one EU region). Manual activation during the pilot (R-33). AI cost stays with customers (RULE-113) |
| Owner effort | Get the lawyer's view on residency (R-26) and on the platform owner's access to knowledge items (R-39, OQ-29); activate pilot accounts by hand; approve every staging database change during the build |
| Schedule | CR-W2 next, then seven build slices with reviews and QA (§8). Production of Wave C waits for all of them |

## 5. Affected IDs

**New:** BR-043..BR-053; RULE-100..RULE-130; EC-170..EC-231; FR-119..FR-144; NFR-027..NFR-039; UC-028..UC-043; P-19..P-24;
US-103..US-124 (epic E-15); TC-380..TC-463; R-26..R-39; OQ-28, OQ-29, PQ-6, PQ-7, IQ-4, IQ-5; AS-7..AS-10; ENH-038, ENH-039.
Added by the answers of 2026-12-16: BR-053, RULE-129, RULE-130, EC-226..EC-231, FR-142..FR-144, NFR-039, UC-042, UC-043, P-24, US-122..US-124, TC-457..TC-463, R-38, R-39, OQ-29, PQ-7, IQ-5.

**Changed:** BR-030 (rewritten for Wave C); RULE-103, RULE-104, RULE-105, RULE-108, RULE-124 and FR-129 (text changed by Q-13, Q-14, Q-17, the 3-day invitation and the 100-agent limit).

**Superseded by owner decision Q-14 (2026-12-16):** EC-182, EC-183, UC-041, TC-394, TC-395, TC-396, the "authenticator policy" part of US-106 and the old meaning of FR-129 and RULE-104 (organization policy, app required for staff).

**Superseded by CR-019:** BR-036, BR-037, FR-080, FR-081, FR-086, FR-087, FR-091, FR-092, FR-094, US-091, US-092.

**Moved:** FR-082..FR-085, FR-093, US-090 to Wave D (plans and payments); FR-088..FR-090 to Wave C2 (WhatsApp and Teams).

**Noted, meaning unchanged ("per account" from Wave C):** BR-002, BR-014, BR-015, BR-020, BR-031..BR-035, BR-038..BR-040, RULE-012,
RULE-042, RULE-062, RULE-063, RULE-065, RULE-067, FR-002, FR-003, FR-063, US-008, UC-001, UC-002, UC-003, UC-021.

**Linked, unchanged:** RULE-049..RULE-052 (AI connection), RULE-089, RULE-091 (sign-in security, CR-017), RULE-097, RULE-098 (password
rules, CR-018).

## 6. Out of scope

- Prices, plans, payments, invoices and free periods (Wave D, ENH-039). Limits exist here only as settings (RULE-124).
- WhatsApp and Microsoft Teams channels (Wave C2).
- Rate limits per plan (ENH-031) beyond the sign-up and invitation limits of RULE-101 and RULE-108.
- Any design: technology, database tables, API, hosting choice, migration scripts (CR-W2).
- Moving an account between regions (never allowed, RULE-102).
- Customer-made agents (excluded by Q-4).

## 7. Owner decisions

### 7.1 Owner decisions (2026-12-16, in chat)

| # | Topic | Owner decision 2026-12-16 | Where |
|---|---|---|---|
| Go | Wave C | **Go** for Wave C (decision of 2026-12-14) | BRD §1 |
| Q-1 | Accounts per e-mail | **One e-mail = only one individual account.** The same e-mail can be in many organizations, at most once in each. It can have an individual account and organization memberships at the same time: **one login, a switch between accounts, data never mixes** | RULE-100, RULE-105, RULE-118 |
| Q-2 | Users in an individual account | **Exactly one user.** Replaces the roadmap's "individuals can add members" (**ENH-020 marked**) | RULE-106 |
| Q-3 | AI key in an organization | **One organization AI key serves everyone by default.** The admin may allow members to use their own keys | RULE-112 |
| Q-4 | Who creates agents | **Only the platform admin and permitted sub-admins.** Customers use catalogue agents. How agents are made available inside an organization: decided in Q-15. **Changes ENH-022** | RULE-114 |
| Q-5 | Upgrade | **An individual account can be upgraded to an organization.** Data is kept, the old subscription is cancelled, and the customer must buy an organization plan | RULE-111 |
| Q-6 | What staff see | **Staff, the platform owner included, see only account details, members, usage numbers and errors. Never content.** Staff actions are logged. **One exception, decided later the same day (Q-16):** the platform owner alone may open customers' knowledge items (RULE-130); usage per member and agent is visible to the platform owner too (Q-15, RULE-129) | RULE-116, RULE-117, RULE-129, RULE-130 |
| Q-7 | Sign-in methods | **E-mail and password** (CR-017 and CR-018 rules) **plus Google and Microsoft** | RULE-101, RULE-103 |
| Q-8 | Authenticator app | **Optional for individuals.** ~~The organization admin decides optional or required. Platform staff: proposed required.~~ **Replaced by Q-14 (2026-12-16): optional for every user, organization members and platform staff included; no organization can require it** | RULE-104 |
| Q-9 | Deleting an account | **30 days to undo.** Invoices and legal records are kept | RULE-121, RULE-122 |
| Q-10 | Leaving an organization | **The owner must transfer ownership or delete the organization before leaving. The last admin cannot leave** | RULE-110 |
| Q-11 | Data location | **Two regions: Saudi Arabia and the EU.** Chosen at sign-up with a hint that it cannot be changed; **never moved**. The legal check (PDPL, GDPR) is **pending with the owner's lawyer** (recorded as dependency and risk R-26) | RULE-102, NFR-033 |
| Q-12 | Free sign-up | **Sign-up is free; agents need a plan.** Until Wave D, new accounts are **read-only and the owner activates them by hand**. Wave D: free periods, lifetime plans and free plans, granted repeatedly (**ENH-039**) | RULE-120 |
| Cap | Capacity | **Step 1 = 10,000 registered users, step 2 = 100,000, step 3 = 1,000,000; 5–10% online at once.** Capacity covers the platform only: the AI runs on the customer's key and **no user request ever uses the owner's key** | NFR-027..NFR-031, RULE-113, PRD §6.1 |
| Logs | Logs page | **A Logs page in the admin portal** to track issues (**ENH-038**) | RULE-125, FR-135 |

### 7.2 Decisions on Q-13..Q-20 (2026-12-16, in chat)

These questions were open in the first version of this CR, each with a proposed answer (P). The owner answered them in chat on
2026-12-16. Status of each: **decided**.

| # | Topic | Owner decision 2026-12-16 | Where |
|---|---|---|---|
| Q-13 | Second step after Google or Microsoft | **No extra step.** After "Sign in with Google / Microsoft" the app asks for no e-mailed code and no app code; it trusts the provider's own sign-in. The CR-017 rule (RULE-089: the password alone never signs in, an e-mailed code at every sign-in) **stays for e-mail and password sign-in**. A person's account is then only as safe as their Google or Microsoft account (risk **R-38**, accepted by the owner). The earlier proposal (a second step after the provider) is dropped | RULE-103, FR-120, R-27, R-38 |
| Q-14 | Authenticator app in organizations and for staff | **Optional for every user**, organization members and platform staff included. **No organization can force it; there is no "organization requires the app" setting.** Reason given by the owner: the e-mailed code is mandatory for every e-mail and password sign-in anyway. This **replaces** the Q-8 note that an organization admin decides optional or required. **Superseded:** EC-182, EC-183, UC-041, TC-394..TC-396, the policy part of US-106, the old FR-129 and RULE-104; "staff must use the app" is dropped | RULE-104, FR-129, TC-457 |
| Q-15 | Catalogue agents in an organization | **Agreed as proposed:** every enabled catalogue agent is available to every account; the organization admin picks "all members" (default) or "chosen members" per agent; customers' corrections stay in their own account. **Plus:** the platform owner can see which members use each agent (usage metadata only: which member, which agent, counts and dates; no content) | RULE-114, RULE-129, FR-128, FR-142, TC-458 |
| Q-16 | Privacy inside an organization | **Agreed as proposed:** chats are private to each member and admins see usage only; knowledge scopes private, chosen members, whole organization; a leaving member's shared items stay and private items are deleted after 30 days with an export offered first; the owner's export excludes members' private items; "Delete everything" in an organization is owner-only and never touches members' private items. **Plus an owner exception to Q-6:** the **platform owner only** (never sub-admins or staff, never another role) can access customers' **knowledge items** (knowledge only: not chats, not files attached to chats, not meetings, not other content). Safeguards written as requirements: every access is in the staff audit log (who, when, which account, which items, reason field); the possibility is disclosed to customers in the terms of service and the privacy policy (transparency under GDPR and PDPL); the permission cannot be granted to any other platform role. **Risk R-39 (legal and trust; the lawyer must confirm; the owner accepted the business decision) and open legal item OQ-29 / IQ-5** **Follow-up (decision card, 2026-12-16 23:35 UTC):** the access log is visible only to the platform owner, customers get no per-access notice, and the terms and privacy policy carry one general sentence (RULE-130). A hidden access with no log and no disclosure was asked for and not recorded (legal and trust reasons, R-39). | RULE-126, RULE-127, RULE-130, FR-140, FR-141, FR-143, FR-144, NFR-039, BR-053 |
| Q-17 | Channel link with several accounts | **Agreed:** one channel link points to one account membership at a time; switching account on the web does not move it; the person links again to move it. This holds for Telegram, WhatsApp, Microsoft Teams and any future channel | RULE-105, RULE-042, EC-231, TC-455 |
| Q-18 | Today's data at release | **Agreed as proposed:** it becomes individual account 1 in the EU region; the owner's login also gets the platform-owner role; his custom agents become catalogue agents limited to account 1; rehearse on a copy of staging first | RULE-128, TC-456 |
| Q-19 | What may be stored outside an account's region | **Agreed as proposed:** a minimal login record (e-mail, sign-in methods, which accounts the person belongs to) is kept in one place chosen in CR-W2; the Logs page and the staff audit log hold no customer content; customer content never leaves its region; the lawyer confirms | RULE-102, NFR-033, R-26 |
| Q-20 | Step-1 numbers and agents per account | **The step-1 numbers are confirmed as planning targets** (not measured; to be proven by the Wave E load tests and replaced by pilot measurements): 1,000 users online at once, 200 requests per second, 100 sign-ins per minute, 1,500 AI replies per minute, about 400 replies streaming at once, 2.5 TB of files, 0.5 TB of database growth per year. **An account can have up to 100 agents** (replaces the proposed pilot limit of 20; a plan setting) | NFR-027..NFR-030, PRD §6.1, RULE-124, FR-139 |

### 7.3 Smaller defaults (decided 2026-12-16)

The owner accepted all of these as proposed, with **one change: invitation links last 3 days (not 7)**, and **100 enabled agents**
instead of 20. Where the documents still show "(P)", it means "analyst default, accepted by the owner on 2026-12-16".

| Detail | Value (decided) | Where |
|---|---|---|
| Organization name | 2 to 80 characters, need not be unique, shown in its own text direction | RULE-100, RULE-107 |
| Unconfirmed sign-up | Removed after 24 hours; nothing usable is created before the e-mail is confirmed | RULE-101 |
| Sign-up abuse | At most 5 sign-ups per network address per hour, plus a bot check | RULE-101, NFR-037 |
| Linking Google / Microsoft to an existing login | Only after one sign-in with password and code, confirmed in Settings → Security; a later e-mail change at Google or Microsoft does not change the login's e-mail | RULE-103 |
| After sign-in | The account used last opens | RULE-105 |
| Invitations | **Link valid 3 days (changed by the owner from 7)**, single use; at most 50 invitations per organization per day | RULE-108 |
| Leaving member | Private chats and private knowledge deleted 30 days after leaving or removal | RULE-109 |
| Ownership transfer | Takes effect when the new owner (an admin) accepts; cancelled if they leave, are removed or do not accept within 7 days | RULE-110 |
| Upgrade | Cannot be undone | RULE-111 |
| Member's own AI key | Used only for that member's own requests in that organization; if it fails, the organization key is used; when the admin switches the option off, own keys stop being used at once and stay stored until deleted | RULE-112 |
| Staff permissions and default roles | Permission list and default roles as in RULE-115 | RULE-115 |
| Staff audit log | Reason required for every change; opening an account's details or member list is logged; kept 2 years (lawyer to confirm) | RULE-117 |
| Read-only and activation | Reminders and scheduled tasks pause and resume on activation; the account owner gets an e-mail and an in-app notice | RULE-119, RULE-120 |
| Deletion | A pending export is cancelled, a ready one stays downloadable by the owner; reminder e-mails 7 days and 1 day before the end; an account never activated and holding no content is deleted at once | RULE-121 |
| Delete my login | An organization in "deleting" still counts as owned until it is deleted for good; on undo, organization memberships are not restored | RULE-122 |
| Deactivation | The account owner is e-mailed | RULE-123 |
| Pilot limits | Organization 5 seats; storage 5 GB per account; 20 active scheduled tasks; **100 enabled agents**. Lowering a limit below use keeps everything but allows nothing new | RULE-124 |
| Logs page | Pages of 50; entries kept 90 days; optional alert e-mail to the platform owner, for example 50 errors in 5 minutes | RULE-125, FR-136 |
| Step-1 assumptions | A1..A11 in PRD §6.1 (planning targets, Q-20) | NFR-027..NFR-030 |

**Still open (not an owner question):** the lawyer's confirmation of the two regions (R-26, AS-9) and of the platform owner's access to
knowledge items (R-39, OQ-29, IQ-5).

## 8. Build order (after this CR is merged)

Models and effort follow CLAUDE.md §6; the main session states the choice in one line. Each slice is its own PR, references story
IDs, and needs the owner's approval for any staging database change.

| Step | Content | Who, model and effort |
|---|---|---|
| **CR-W2 (next)** | Design change request: ADRs for wave-c-plan D-1..D-12 (isolation, account model, platform staff, catalogue, knowledge scopes, AI connection, sign-up protection, account 1, states, audit, hosting step 1, job fairness), data model and migration plan, OpenAPI for new endpoints, sequence diagrams (sign-up, invitation, account switch, staff access), threat model, and the owner's answers to Q-13..Q-20 built in. Bumps gate 04 | solution-architect + security-reviewer, strongest model, high effort |
| C1 | Tenancy core and isolation, two-account test harness | developer, strongest model |
| C2 | Sign-up, region, Google and Microsoft, invitations | developer, strongest model |
| C3 | Platform roles, admin portal, staff audit log, Logs page, usage per member and agent, the platform owner's knowledge access | developer, strongest model |
| C4 | AI connection per account and the step-by-step guide | developer, cheaper model, medium |
| C5 | Agent catalogue and availability | developer, cheaper model, medium (migration part strongest) |
| C6 | Knowledge scopes and sharing, export per account | developer, strongest model |
| C7 | Account states, activation by hand, delete with 30 days to undo, deactivate | developer, strongest model |
| Review, QA | Code and security review of Wave C; regression and two-account tests (TC-380..TC-456) | code-reviewer, security-reviewer strongest high; qa-engineer cheaper medium |

**Before paying customers:** the lawyer's residency answer (R-26, Q-19) and the hosting change (R-32).

## 9. Decision (owner)

Merging this CR PR approves the changes, the owner decisions of §7.1 and §7.2 (all decided on 2026-12-16) and the accepted defaults of §7.3. Gate file(s) `revision:` bumped: `03-analysis` 14 → **15**. `04-design` is **not** changed (CR-W2 will bump it).

## 10. Version history

| Version | Date | Author | Change |
|---|---|---|---|
| 1 | 2026-12-16 | business-analyst | First version: requirements for Wave C from the owner's answers Q-1..Q-12, capacity steps and Logs page; eight new questions Q-13..Q-20 with proposed answers |
| 2 | 2026-12-16 | business-analyst | Owner answers to Q-13..Q-20 and the smaller defaults recorded in §7.2 and §7.3: no extra step after Google or Microsoft (R-38); authenticator app optional for everyone (Q-14 replaces Q-8; EC-182, EC-183, UC-041, TC-394..TC-396 superseded); usage per member and agent for the platform owner (RULE-129); the platform owner alone may open knowledge items (RULE-130, an exception to Q-6; R-39, OQ-29); one channel link per account membership; planning targets for step 1 and 100 agents per account; invitation links 3 days. New IDs: BR-053, RULE-129, RULE-130, EC-226..EC-231, FR-142..FR-144, NFR-039, UC-042, UC-043, P-24, US-122..US-124, TC-457..TC-463, R-38, R-39, OQ-29, PQ-7, IQ-5 |
