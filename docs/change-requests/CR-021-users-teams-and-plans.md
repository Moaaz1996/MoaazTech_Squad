# Change Request CR-021 — Sign up as a user, automatic trial, paid teams, an own plan for every member

| Field | Value |
|---|---|
| Raised by | Owner (Moaaz), decisions of 2026-12-24 (12:22, 13:14, 13:29, 13:52, 14:08 and 14:12 UTC); written up by the business-analyst and solution-architect |
| Raised in phase | 05 (Wave C, slice C3) |
| Date | 2026-12-24 |
| Affects approved phase(s) | 03, 04 (and the security review of CR-020) |
| Priority | High (the next C3 build waits for it) |
| Status | Proposed; approved when this PR is merged |

> **Summary for the owner**
>
> 1. People sign up **as a user only**. Nobody is asked "individual or organization".
> 2. A new person gets **one trial** for the personal account. It starts by itself. A switch in the admin portal brings back your approval.
>    Invited people get no trial.
> 3. **"Create a team"** in the dashboard: name, description, plan, payment. **The confirmed payment creates the team by itself. You approve
>    nothing.** Without payment no team exists. One person can create **one team**, and can be a member of others. So "Create a team" opens
>    for customers together with online payment.
> 4. A plan has **places**, for example 5, and the owner uses one. **Every member has an own plan** with own limits for tokens, web
>    searches and tasks. Limits are never shared.
> 5. When a member leaves, what was used that month **stays used** for the next person in the place.
> 6. Only the owner buys the main plans. Add-ons can be bought by the owner or a member (Wave D). A member who leaves loses the own add-ons.

## 1. What is wrong or missing
RULE-120 lets no account work before staff activate it by hand. RULE-101 asks every new person to choose an account type, RULE-132 gives
organizations a free trial, and RULE-124 shares one limit among all members of an organization. The owner wants a simpler sign-up, no
waiting for new people, organizations that always pay, and members who cannot use up each other's limits.

## 2. Why it matters (evidence)
- A new customer waits for a person, at any hour; R-33 already named the effort for the owner.
- One free trial for each person instead of one for each account closes most of the misuse found in the review (SEC-090).
- With shared limits one member can stop the work of a whole team.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | RULE-100, 101, 108, 109, 110, 111, 115, 120, 124, 131, 132, 135; BR-044, BR-049; EC-173, 196, 197 | Type chosen at sign-up, activation by hand, trials for both types, shared limits | New RULE-138 (team), RULE-139 (places), RULE-140 (payment, Wave D); EC-252..EC-263; the upgrade of RULE-111 is withdrawn |
| PRD | FR-119, 122, 123, 125, 130, 139, 145, 146, 149 | As above | New FR-152, FR-153, FR-154 (Wave D); FR-125 withdrawn |
| User stories, use cases | US-103, 106, 109, 114, 127; UC-028, 033, 038 | As above | New US-136, US-137; US-109 and UC-033 withdrawn |
| Test cases | TC-414, 415, 425, 469 | As above | New TC-498..TC-505 |
| Impact analysis | R-33 | Every account by hand | Partly closed; new R-40, R-41 |
| ADR-040, ADR-032, architecture, data model | §7, §8 (new) | Staff start every plan, account limits | Automatic trial, plan order that creates the team when paid, places and their use |
| API documentation, OpenAPI, sequence diagrams | API-130, 131, 136, 153, 157, 159, 172, 207 | As above | New API-226..API-232; API-159 withdrawn |
| Security review | SEC-090, SEC-091 (new) | None | Misuse of trials; misuse of places and payment confirmations |

## 4. Impact
| Area | Impact |
|---|---|
| New proposed values **(P)** | 50 automatic trials a day; description up to 500 characters; a team in deletion counts as the person's one team until it is gone; months in UTC; use with a member's own AI key is not counted; members may buy add-ons unless the owner switches it off; no refund for a lost add-on |
| Stays shared in an organization (P) | Storage, enabled agents, invitations per day |
| Values the owner sets in plan settings | Number of places, tokens per month (empty = no limit), searches, tasks, storage. **Before the first team is sold the owner names the first organization plan and its member plan** |
| Code already built (C2) | The sign-up page loses the account type; "Create organization" is removed until online payment works and then becomes "Create a team"; the invitation asks for the member plan |
| Code of C3 part 1 (PR 110) | Stays as it is; its day-1 plan "Trial – organization" is archived by the next migration |
| Existing data | Personal accounts do not change. An organization that already has a trial keeps it until its end |
| Schedule | In C3: sign-up, automatic trial, switch; places and limits per member. "Create a team" and "Buy a plan" need **online payment** (provider, prices, invoices), which gets its own change request. **Order (owner, 14:14 UTC): sign-up and trial first, then online payment, then teams and places, then the rest of the portal**; payment is moved forward from Wave D. **Until then no customer can create a team, and after a trial only a plan given by hand continues the account** |

## 5. Affected IDs
BR-044, BR-049 · FR-119, 122, 123, 125, 130, 139, 145, 146, 149, FR-152..FR-154 · RULE-100, 101, 108, 109, 110, 111, 115, 120, 124, 131, 132, 135,
RULE-138..RULE-140 · EC-173, 196, 197, EC-252..EC-263 · US-103, 106, 109, 114, 127, 136, 137 · UC-028, 033, 038 · TC-414, 415, 425, 469,
TC-498..TC-505 · API-130, 131, 136, 153, 157, 159, 172, 207, API-226..API-232 · ADR-032, ADR-040 · R-33, R-40, R-41 · SEC-079, SEC-090, SEC-091

## 6. Decision (owner)
- 12:22 UTC, on a card: new accounts start **"Automatic, with an on/off switch"**.
- 13:14 UTC: sign-up only as a user; the trial is for the personal account; a team is created from the dashboard with a name, a description and a
  plan and is always paid; each user has a separate plan bought by the owner; add-ons by the member or the owner.
- 13:29 UTC: activation by hand until payments exist (replaced at 14:12); no member without a plan, tokens not shared; a leaving member loses the own add-ons, not the
  organization's; the trial is only for people who are new to the platform.
- 13:52 UTC: a confirmed payment activates the plan automatically; no paid personal plan is needed to create a team; the owner takes one place;
  used limits stay with the place; a monthly token limit for each member.
- 14:08 UTC: a user can create only one team, and the team is created only when the plan is paid.
- 14:12 UTC: no request and no approval by the platform owner: the customer enters the team, pays, and the successful payment creates it.
- 14:14 UTC, on a card: online payment is built right after sign-up and trial, before the rest of the portal.
- Merging this CR PR = approval, including the proposed values of §4 and the withdrawal of the upgrade (RULE-111). Gate files `revision:`
  bumped: `gates/03-analysis.approved` and `gates/04-design.approved` to 17.
