# ADR-045 — Platform workspace: an account of its own type behind the staff session

| Field | Value |
|---|---|
| Status | **Proposed** (CR-028, 2026-12-26); accepted when CR-028 is merged. Amends [ADR-043](ADR-043-full-admin-portal.md) §5 and [ADR-038](ADR-038-login-session-and-two-factor-rules.md) §1 (addresses of the admin host) |
| Date | 2026-12-26 |
| Deciders | The owner (decisions of 2026-12-24, 23:58 UTC, and 2026-12-25, 22:38 UTC), solution-architect |
| Related | RULE-161, RULE-144, RULE-142, RULE-116, RULE-118, RULE-137; FR-159, FR-178; EC-271, EC-320..EC-323; US-141, US-158; API-249; R-49; ADR-022, ADR-027, ADR-031, ADR-038, ADR-042 |

## Context

The platform owner wants Chat, Knowledge and Coordinator inside the portal, starting empty and separate from the own customer login. All of these
work on tables that belong to an account and a person (`account_id`, `owner_user_id`), protected by row rules, and a staff identity is neither.

## Options

| Option | For | Against |
|---|---|---|
| **A. A real account of a new type `platform`, opened by the staff session** | The same code, row rules and tests as the user app; every later part of the user app can follow | Every list and number of customers must leave this type out |
| B. Own tables and services in `platform` | Nothing to leave out | Chat, search in files and the Coordinator are built and tested a second time |
| C. A hidden customer login for the platform owner | Little work | A second login with own password rules; mixes staff and customers, against RULE-137 and the owner's decision |

## Decision

**Option A.**

1. **Account:** `account.type` gets the value `platform`. `platform.workspace` (`staff_id` primary key, `account_id`, `user_id`, `created_at`) connects it to the
   platform owner. **API-249** `POST /admin/workspace` (platform owner only) makes it at the first opening: account, a person without a login
   (`app_user` with an address under `.invalid`, no row in `identity.login`, so nobody can sign in, be invited or reset a password with it) and the
   membership. A repeated or parallel request gives the same one.
2. **Session:** the host decides. On the admin host the guards of the listed addresses read only the staff cookie, check "platform owner" and the
   finished set-up again on every request, and set the account context of the workspace. The customer cookie counts only on the customer host.
   Times, sign-out and CSRF rules are those of the portal (ADR-038 §3).
3. **Addresses:** the host guard gets a closed list for the admin host: the endpoints of threads, messages, chat files, knowledge, agents (read only), agenda,
   notes, tasks, reminders, notifications, live updates and speech input. Everything else of the customer API stays `404` there. The pages are under
   `/admin/workspace/...` and show the components of the user app.
4. **AI:** for the type `platform` the connections come from `platform.ai_connection` through one database function that answers only for this account
   (`msq_app`, SEC-092 stays: no customer request can reach it). No connection or a refused key: EC-320. Use and cost are written like for every account.
5. **Rights:** `app.account_writable` and `app.account_entitlements` answer for this type without a subscription: writable while its staff member is the active
   platform owner; 5 GB, 300 platform searches a month (P), every published catalogue agent. No place, plan, trial, add-on, member or invitation.
6. **Left out:** `staff_view` and the system steps about customers (summary, totals, trials, reports, search usage, daily summary) read customers through one
   view, `app.customer_account`, that has no `platform` rows; a test compares every number before and after (TC-546). The knowledge access of ADR-027 cannot
   open it either.
7. **End:** when the staff member is no longer the platform owner, the workspace is closed at once and deleted after 30 days (P) by the step that deletes
   accounts.

## Consequences

- Positive: one code base; the row rules protect the workspace in the same way as customers; Daily report, Tracking and Meetings can be added to the list later.
- Negative / trade-offs: some customer addresses exist on both hosts now (R-49), so the list is closed and tested address by address; new reports about
  customers must use `app.customer_account`.
- Not built: Telegram, export, trash settings and own AI settings in the workspace.
