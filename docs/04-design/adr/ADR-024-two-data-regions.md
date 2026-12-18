# ADR-024 — Two data regions: regional cells for customer content, one global identity plane, routing by account

| Field | Value |
|---|---|
| Status | **Superseded by [ADR-037](ADR-037-eu-region-only-at-launch.md)** (CR-020 revision 3, 2026-12-18): owner decision 7 of 2026-12-18: EU only for now. The Saudi region, the regional cells, the global plane split, the signed calls API-193..API-197 and the account-directory projections are **deferred to a later CR** (needs Saudi hosting and the lawyer's check); this text is kept as the design for that CR, with the security fixes SEC-067 already in it. Was: **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged. **Legal dependency:** the owner's lawyer must confirm the residency model for PDPL and GDPR (R-26, AS-9, Q-19); this ADR does not assume the answer beyond what the owner decided |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | RULE-102, RULE-105, RULE-118, RULE-125, RULE-128; FR-138, FR-121; NFR-033, NFR-027..NFR-031; EC-174..EC-176; Q-11, Q-19; ADR-005 (amended), ADR-012, ADR-017, ADR-022, ADR-025, ADR-033, ADR-035 |

## Context

The owner decided (Q-11, Q-19): two data regions, **Saudi Arabia (`sa`)** and **EU (`eu`)**; the customer chooses at sign-up, it can
never change and nobody moves an account; **customer content never leaves its region**; a **minimal login record** (e-mail, sign-in
methods, which accounts the person belongs to) is kept in **one place chosen here**; the Logs page and the staff audit log hold no
customer content. One login can hold accounts in both regions (EC-175). Legal confirmation is pending.

Facts checked (Context7, 2026-12-17):

- **Supabase** lists 17 specific AWS regions (Americas, Europe incl. `eu-central-1` Frankfurt, Asia Pacific, São Paulo) and **no Middle
  East region** (`/websites/supabase`, platform/regions). Self-hosting Supabase is documented.
- **Vercel** lists 19 compute regions; **none in the Middle East** (`/websites/vercel`, regions). Hobby = one function region, Pro = up
  to 5, Enterprise = all.
- **Azure** lists **Saudi Arabia East (Dammam, `saudiarabiaeast`) as "coming soon / preview"** in its regions list
  (`/websites/learn_microsoft_en-us_azure`, reliability/regions-list); service availability there was **not** verified.
- Other providers with Saudi data centres exist (for example Google Cloud, Oracle, local providers); **not verified in this CR**.

Consequences of the facts: if the app code for a Saudi account ran on Vercel (Frankfurt) and only the database sat in Saudi Arabia,
every chat message, file and answer would **pass through EU servers**, which breaks "content never leaves its region" in a strict
reading. Processing must therefore run in the region too.

## Options considered

| Criterion (weight) | A. **Regional cells + global identity plane** | B. One EU app, a Saudi database only | C. Two fully separate products (two sign-ins) | D. Everything in the EU (no Saudi region) |
|---|---|---|---|---|
| Fit to Q-11 / Q-19 / NFR-033 (×3) | 5: content stored **and processed** in its region; only the login record is global | 2: content transits the EU on every request | 4: but breaks "one login" (Q-1, RULE-100) | 0: contradicts the owner's decision |
| One login, one switch (RULE-100, RULE-105) (×3) | 5 | 5 | 1 | 5 |
| Cost at step 1 (×2) | 3: one more stack (Saudi) | 4 | 2 | 5 |
| Operational effort (×2) | 3: two deployments, one build | 4 | 2 | 5 |
| Growth to steps 2–3 (NFR-031) (×1) | 5: cells scale and can be split further | 3 | 3 | 4 |
| **Weighted score** (D excluded: contradicts a decision) | **4.3** | 3.6 | 2.4 | — |

## Decision

We will use **Option A: one build, deployed as regional cells, plus one global identity plane.**

### 1. What lives where

| Plane | Where | Holds | Never holds |
|---|---|---|---|
| **Global identity plane** | **EU (Frankfurt)**, the existing Supabase project's Auth and a separate `identity` and `platform` schema; at step 1 served by the EU deployment on host `app.<domain>` | Supabase Auth users (e-mail, password hash, TOTP factors, Google/Microsoft identities); `identity.login` (e-mail, sign-in methods, state, last account used); `identity.membership_index` (account id, region, type, role, state); `identity.account_directory` (account id, region, type, state, dates, and **the account name: open question Q-1 of CR-020**); global sessions and region hand-off codes; sign-up pending rows; platform staff and permissions; the **staff audit log**; the **Logs page** entries; the agent **catalogue** (platform content, not customer content) | Any customer content: chats, messages, answers, knowledge, files, file names, notes, tasks, reminders, meetings, reports, memory, exports, AI keys, Telegram chat ids |
| **Regional cell `eu`** | EU (Vercel `fra1` + Supabase `eu-central-1` + EU object storage), host `eu.<domain>` | Everything of EU accounts: `account`, `membership`, member profiles (`app_user`), all content tables, AI keys, files, exports, jobs, Realtime, backups | Data of `sa` accounts |
| **Regional cell `sa`** | Saudi Arabia (hosting per [ADR-035](ADR-035-hosting-step-1.md)), host `sa.<domain>` | The same for Saudi accounts | Data of `eu` accounts |

**Why the global plane is in the EU:** Supabase Auth runs only where a Supabase project runs (no Saudi region, verified above); the
existing login and data are there (RULE-128); placing it in Saudi Arabia would move EU customers' e-mails out of the EU instead. The
lawyer confirms this choice (Q-19); if the lawyer refuses it, only the login record moves, not the design.

### 2. Routing: the browser goes to the region of the active account

- **`app.<domain>`** (global): sign-in, sign-up, Google/Microsoft callbacks, invitation pages, the account picker and switch, the admin
  portal shell (accounts list, staff, audit log, Logs page, catalogue).
- **`eu.<domain>`, `sa.<domain>`** (regional): the whole customer app (pages and `/api/v1`) for accounts of that region, Realtime of that
  region, signed file URLs of that region's storage, Telegram webhook of that region's bot, and the **regional staff pages** for
  account details and the platform owner's knowledge access (ADR-027, ADR-028), so staff screens about one account are served from
  its region.
- Same-origin pages and API on each host: no cross-origin API calls, no CORS with credentials. `__Host-` cookies per host: the global
  session cookie on `app.`, a regional session cookie on each regional host (ADR-025).
- Switching to an account in **the same region** is one API call (no page load). Switching to the **other region** is a full navigation
  through a one-time hand-off (ADR-025). At step 1 `app.` and `eu.` are served by the same Vercel project; the code enables routes by
  host (`CELL_ROLE`), so both regions use **the same code path** and the hand-off is tested in the EU too.

### 3. Region-to-global traffic carries ids and metadata only

| Direction | Call | Content |
|---|---|---|
| Region → global | API-193 redeem hand-off, API-194 session check and activity touch, API-195 events from the regional outbox (`membership.changed`, `account.changed`, `error.logged`), API-196 staff audit entries | ids, roles, states, timestamps, error codes, request ids; never text a customer wrote |
| Global → region | API-197 commands: `account.create`, `active_account.set`, `session.revoke`, `login.deactivated`, `login.activated`, `login.deleting`, `catalogue.published`, `staff.knowledge_grant`, `staff.grant_revoked`, `invitation.accept` | ids, settings chosen at sign-up (type, name, language), catalogue versions (platform content) |

Both directions are signed with HMAC-SHA-256 (a separate secret per direction and region, ±60 s skew), like the job tick (API-108).
The signed text is `timestamp.region.method.path.requestId.body` (SEC-067), so a captured message cannot be replayed to another
endpoint or under a new id; a request id (commands: the command id) seen again is refused by a **unique row in the receiving
database** (`ops.command_inbox` in the region, a replay table kept 10 minutes in the global plane), never by an in-memory cache,
because serverless instances share no memory. The global plane takes the region from the key that verified the signature, not from the
body, and accepts an event, audit entry or hand-off redemption only for accounts that the directory places in that region. Each message type has a **closed Zod schema**; a contract test fails
when a schema gains a free-text field. Regional writes to the global plane go through an **outbox** table in the regional database
(written in the same transaction as the change, shipped every 15 s by `region.outbox_ship` with retries), so a global outage never
loses an event and never blocks a customer action.

### 4. Source of truth

- **Regional database** is the source of truth for everything about an account (state, members, roles, content). Security decisions
  inside a region (ADR-022) use only regional data.
- **Global plane** is the source of truth for logins (e-mail, methods, login state), global sessions, platform staff, audit, Logs and the
  catalogue. Its membership index and account directory are **projections** used for the account menu, routing and the admin list;
  when they are stale the region still decides (a stale "member" entry just leads to `403 MEMBERSHIP_ENDED`).
- **Creating an account** (sign-up, "create organization", upgrade) is a small saga: global reserves the directory and index rows
  (`state = 'creating'`, enforcing one individual account per login), sends `account.create` to the region, the region creates the
  account and the owner membership in one transaction and answers; global marks the rows `ready`. A failure or time-out (30 s) marks
  them `failed` and the user sees "try again"; the region's `account.create` is idempotent by account id.

### 5. Region guarantees in code and configuration

- Each cell has its **own** secrets, database, object store, job tick, Realtime, Telegram bot and backups; its environment names its
  region (`REGION=eu|sa`); every regional request checks that the account's `region` column equals `REGION` (defence against a
  mis-routed request; refused with `404`).
- Backups of a cell go to an encrypted destination **in the same region** (ADR-018 amendment).
- Processors per region (e-mail, error reporting, AI and speech providers chosen by the customer, web search) are listed per region in
  the processor list (API-013) and in the lawyer's review: e-mails and AI calls are transfers the customer is told about (RULE-012);
  error reports hold no content (ADR-033).
- **Telegram:** one bot **per region** (P), with its webhook on the regional host, so message text from Saudi accounts reaches the
  Saudi cell directly. A link code is created in the active account's region and used with that region's bot (Q-17 holds per bot).
- **Staging:** both cells exist with **synthetic data only**; the staging `sa` cell may run in the EU (P) because it never holds real
  customer data, so routing and hand-off are tested without paying for Saudi hosting during the build. A pre-production rehearsal runs
  on the real Saudi hosting (ADR-035).

### 6. Opening the Saudi region in production

NFR-033: "a residency check per region is recorded before customer data is stored there in production". Until the `sa` cell passes
that check (hosting in Saudi Arabia, backups in Saudi Arabia, processor list reviewed, lawyer's answer), the sign-up screen shows
Saudi Arabia as **"coming soon"** and refuses it with `409 REGION_NOT_AVAILABLE` (open question Q-2 of CR-020 asks the owner to
accept this order).

## Consequences

- Positive: content of a Saudi account is stored **and processed** in Saudi Arabia; one login and one switch across regions; cells are
  the unit for growth steps 2 and 3; the EU cell and the global plane share one deployment at step 1 (low cost).
- Negative / trade-offs: two deployments to run and monitor; a cross-region switch is a page load; staff screens about one account
  open on the regional host; Telegram needs one bot per region; the Saudi hosting choice is still open (ADR-035).
- Follow-ups: C1 adds `REGION`, `CELL_ROLE`, the host guard and the outbox; C2 the hand-off and the account-creation saga; the hosting
  spike of ADR-035 before the Saudi cell is built; lawyer's answer before paying customers (R-26).
