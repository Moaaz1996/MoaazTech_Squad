# ADR-022 — Tenant isolation in the database: an RLS-bound connection and an account context in every transaction

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect (security-reviewer reviews it in the CR-020 PR and again in phase 07 of Wave C) |
| Related | wave-c-plan D-1; RULE-118, RULE-105, RULE-109, RULE-119, RULE-126; FR-137, FR-121; NFR-032; EC-184, EC-185, EC-207, EC-208; ADR-003, ADR-016 (amended), ADR-017, ADR-023, ADR-024, ADR-030, ADR-034; SEC-001 |

## Context

Today the server connects to Postgres as the **database owner**, so the row-level security (RLS) policies of ADR-016 protect only the
Data API and Realtime. For server requests, **the TypeScript repository functions are the only guard**: every query must remember
`where account_id = $1`. With one owner that was acceptable. With thousands of accounts (NFR-027) one forgotten filter shows one
customer's data to another (risk R-28). RULE-118 asks for isolation that holds "even if code forgets a filter", and NFR-032 asks for
two-account tests on 100 % of routes, channels and jobs with **0** cross-account results.

Forces:

- The app runs on serverless functions and reaches Postgres through **Supavisor in transaction mode** (port 6543) with
  postgres.js (`prepare: false`, `max_pipeline: 1`, ADR-003 amendment CR-008).
- **Checked in current Supabase docs (Context7, `/websites/supabase`, 2026-12-17):** in transaction mode "session-level state is lost
  between transactions" (`set`, `reset`, advisory locks, `listen`/`notify`); settings must be made with `set local` inside the
  transaction that needs them. `set_config(name, value, true)` is the function form of `set local` (Postgres manual). The
  `service_role` and any role with `BYPASSRLS` skip every policy; ordinary roles obey RLS; custom login roles can be created with
  `create role … with login password …` and are reached through the pooler with the user name `<role>.<project-ref>` (Supabase
  Prisma guide pattern `[DB-USER].[PROJECT-REF]`).
- The current database client already opens every transaction with
  `select set_config('statement_timeout', …, true), set_config('idle_in_transaction_session_timeout', …, true)` (`src/lib/db/client.ts`),
  so a per-transaction setting is a known, tested pattern.
- Some work is legitimately cross-account: the job tick claims jobs of all accounts, nightly retention walks all accounts, the purge of
  deleted accounts, the catalogue publish job and region housekeeping.

## Options considered

| Criterion (weight) | A. Code filters only + two-account tests | B. **RLS-bound login role + account context set per transaction** (wave-c-plan proposal) | C. Owner connection + `set local role` per transaction | D. One schema or database per account |
|---|---|---|---|---|
| Fit to RULE-118 / NFR-032 (×3) | 2: one forgotten filter leaks | 5: the database refuses other accounts' rows even when code forgets a filter | 4: same as B **only if** `set local role` is never forgotten | 5 |
| Fails safe when code is wrong (×3) | 1 | 5: forgetting the context returns **no rows** | 2: forgetting the role runs as owner and **bypasses** RLS | 5 |
| Fit to Supavisor transaction mode (×2) | 5 | 5: `set_config(…, true)` lives exactly one transaction (verified) | 5 | 1: thousands of schemas, migrations per tenant, pool per tenant |
| Performance (×2) | 5 | 4: one cached membership check per statement (`(select app.current_account())` init-plan) | 4 | 3 |
| Effort for C1 (×2) | 5 | 3: every data access goes through one helper; policies rewritten for the new role | 3 | 1 |
| Portability (Saudi cell, ADR-024) (×1) | 5 | 5: plain Postgres roles and policies | 5 | 2 |
| **Weighted score** (1–5 each, weighted average) | 3.4 | **4.5** | 3.6 | 3.2 |

## Decision

We will use **Option B**.

### 1. Database roles, chosen by connection string

| Role | Login | `BYPASSRLS` | Used by | Connection |
|---|---|---|---|---|
| `msq_app` (new) | yes | **no**; owns no table | **every customer request**, every per-account job handler, Telegram handling, exports | `DATABASE_URL` (pooler, transaction mode, user `msq_app.<project-ref>`) |
| `msq_system` (new) | yes | yes | only the **named platform steps** in `src/jobs/system/` (allow-list below) and the region side of global commands (ADR-024) | `SYSTEM_DATABASE_URL` |
| `msq_staff` (new, regional) | yes | **no** | regional staff pages only (ADR-027): `select` on the metadata views of schema `staff_view` and two definer functions; **no grant on any content table** | `STAFF_DATABASE_URL` |
| `msq_global` (new, global plane) | yes | no; owns no table | global endpoints: logins, sessions, directory, staff, audit (insert/select only), Logs, catalogue | `GLOBAL_DATABASE_URL` (same database as the EU cell at step 1, other schemas) |
| `postgres` (owner) | yes | yes | migrations only (CI, by hand on staging with the owner's approval) | `DIRECT_DATABASE_URL` (never on Vercel) |

The default connection of the app is the **RLS-bound** one. A developer who forgets everything gets `msq_app` and an empty context, so
the database answers **nothing** (fail closed), never everything. `msq_realtime` (ADR-017) stays as it is, with the topic check of §6.

**System allow-list (P):** job tick and claim (API-108), dispatch bookkeeping, `maintenance.nightly` / `maintenance.hourly` cross-account
sweeps, `account.purge_due` (ADR-032), `catalogue.publish` (ADR-029), `region.outbox_ship` and `region.command_apply` (ADR-024),
`error.ship` (ADR-033). The system connection is created only in `src/lib/db/system.ts`; an ESLint `no-restricted-imports` rule allows
that import only from `src/jobs/system/**` and `src/modules/region/**` (same pattern as the secrets lint rule, TD-012). Each system step,
as soon as it knows the account it works on, **switches to the tenant connection with that account's context** for the actual work
(for example the tick claims a job with `msq_system`, the handler runs it with `msq_app` and the job's own `account_id`).

**Look-ups before a context exists and purges (SEC-070).** A request must find its session before it knows the user and the account,
and Telegram must find the link from a chat id. These look-ups do **not** use `msq_system`: they call narrow `security definer`
functions granted to `msq_app` (`app.region_session_by_token(p_token_hash)`, `app.channel_link_by_chat(p_chat_hash)`), which take a hash,
return only the ids and flags of one row and never list. Two system steps cannot switch to a tenant context because the person they
work for is no longer an active member: `member.private_purge` (ADR-030 §3) and `account.purge_due` (ADR-032 §6). They stay on
`msq_system` with every statement bound to the account (and the departed member) taken from the due row, and a test proves they
touch no other account or member.

### 2. The account context: one helper, one transaction

Every tenant query runs inside `withAccountContext(ctx, fn)`, which opens one transaction and first runs

```sql
select set_config('app.user_id',    $1, true),   -- from the server-side session, never from the browser
       set_config('app.account_id', $2, true),   -- the active account (ADR-025), checked below
       set_config('app.actor',      $3, true),   -- 'member' | 'job' | 'channel'
       set_config('statement_timeout', '15000ms', true),
       set_config('idle_in_transaction_session_timeout', '10000ms', true);
```

The tenant `Db` port exposes **only** `withAccountContext()`; a plain `query()` outside it throws `TENANT_CONTEXT_MISSING` (a
programming error, `500`), and a lint rule forbids `getSql()` outside `src/lib/db`. Jobs set the context from the **job row**
(`ops.job.account_id`, `ops.job.user_id`), never from the payload. Telegram sets it from the active `channel_link`.

**Only transaction-local settings (SEC-071).** In Supavisor transaction mode session-level state is not kept for the client between
transactions (Supabase docs); the pooler does not promise to reset it either, so a session-level value may stay on the server
connection and be seen by the **next client** that gets it, and a tenant query outside the helper would then see another account's
context instead of an empty one.
So `app.*` is set **only** with `set_config(…, true)` inside `withAccountContext()`; a lint rule and a test refuse `set_config('app.…',
…, false)` and a plain `set app.…` anywhere, and a database test checks that a transaction without the helper sees an empty context.
Advisory locks follow the same rule: only `pg_advisory_xact_lock` (ADR-023 §5 and §6, ADR-030 §2), never session-level locks.

### 3. The context is verified by the database, not trusted

```sql
create function app.current_user_id() returns uuid language sql stable
  as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

create function app.current_account() returns uuid language sql stable security definer set search_path = ''
as $$
  select m.account_id
  from public.membership m
  join public.account a on a.id = m.account_id
  where m.account_id = nullif(current_setting('app.account_id', true), '')::uuid
    and m.user_id    = nullif(current_setting('app.user_id', true), '')::uuid
    and m.state      = 'active'
    and (a.state in ('active', 'read_only')               -- deactivated: nobody opens it (RULE-123)
         or (a.state = 'deleting' and m.role = 'owner'))   -- deleting: only the owner (restore, ready export; RULE-121)
$$;

create function app.current_member_role() returns text language sql stable security definer set search_path = ''
as $$ select m.role from public.membership m
      where m.account_id = (select app.current_account()) and m.user_id = (select app.current_user_id()) $$;
```

**What the database checks, and what it does not (SEC-071).** It checks that the user and the account in the context belong together
(active member, allowed state). It does not know who is signed in: the user id comes from the server's session. The wall therefore
stops a forgotten filter, a wrong identifier or a confused job, but not SQL injection running as `msq_app` (such SQL could set another
member's id); that stays prevented by parameterised queries only (no SQL built from strings), as today.

So a request whose `X-Account-Id` names an account the user is **not an active member of** gets `null` from `app.current_account()`
and therefore sees **no rows**: the database itself enforces "active member of the active account" (RULE-118), "removed member
refused at the next click" (RULE-109, EC-185), "deactivated account cannot be opened" (RULE-123) and "while deleting, only the
owner can reach it, to restore it or download a ready export" (RULE-121). Jobs run as the member they
belong to (`app.actor = 'job'`, user = the job's `user_id`); account-level jobs with no user use the account owner's id, set by the
system step that created them. `app.current_account()` is replaced in place (same name). The existing policies of ADR-016 for
`authenticated` then match **no rows** (the Data API never sets `app.account_id`), which is the intended end state: the app never gives
the browser a Supabase token, and if a provider sign-in (Google or Microsoft, deferred by ADR-039) is ever enabled, anyone with such an identity can obtain a Supabase session
directly from Supabase Auth. C1 therefore also revokes `authenticated` and `anon` table grants in `public`, `secure` and `ops` (closing
TD-077), and the Data API stays off (checklist C-1) (SEC-075). The role function is named `app.current_member_role()`, not
`current_role`: `current_role` is a SQL keyword that returns the **database** role (`msq_app`), so an unqualified call would silently
compare the wrong value (SEC-069).

**Who a job runs as is fixed by who queued it (SEC-057).** Because a job takes its context from `ops.job.user_id`, the `msq_app`
insert policy on `ops.job` is `with check (account_id = (select app.current_account()) and user_id = (select app.current_user_id()))`:
a request can queue work only **for itself in its own account**. Jobs for another member or for the account as a whole (`user_id`
null, run with the owner's id) are created only by system steps or by a `security definer` function that re-checks the caller's role;
`update` and `delete` on `ops.job` are not granted to `msq_app`. Account-level jobs that run with the owner's id must not write output
that other members can read; C1 lists these job kinds and the two-account harness covers each one.

### 4. Policies for `msq_app` on every table that holds account data

- **Account level** (settings, AI connections of the account, agents, account knowledge, limits): `account_id = (select app.current_account())`.
  `invitation` rows (e-mail addresses, token hashes) are readable only by owner and admins (SEC-059).
- **Private to a member** (threads and their messages, turns, citations, ratings, attachments, reminders, tasks, notes, meetings,
  tracking tasks, daily reports, notifications, channel links, own AI keys, own exports; ADR-030): additionally
  `owner_user_id = (select app.current_user_id())`. High-volume children (`message`, `chat_turn`, `message_citation`,
  `message_document`, `meeting_chunk`) carry a denormalised `owner_user_id` held correct by a composite foreign key
  `(thread_id, account_id, owner_user_id) → thread (id, account_id, owner_user_id)`, so the policy is a column comparison, not a join.
- **Knowledge with sharing scopes** (`kb_item`, `document` with `purpose = 'knowledge'`): the scope rule of ADR-030
  (`private` → owner only; `members` → owner, admins and listed members; `account` → every active member).
- **Role-gated writes**: admin-only tables (invitations, AI policy, agent availability, account knowledge) add
  `(select app.current_member_role()) in ('owner','admin')` to `with check`; owner-only actions (transfer, delete account) are checked in the
  domain layer **and** by a `security definer` function that re-reads the role.
- **State-gated writes** (RULE-119): a **restrictive** policy `<table>_account_writable` for `insert, update, delete` to `msq_app` on
  every content table: `with check (app.account_writable(account_id))`, where `account_writable` = `account.state = 'active' and
  account.status = 'active'` (the existing purge lock of RULE-062). Exempt by design (allowed in read-only and while deleting):
  `export_job`, `notification` read flags, `member_settings`, `membership` (leave), `deletion_request`, `account` (restore through a
  definer function). The domain-layer state check (ADR-032) stays the user-facing guard with the right message; this policy is the
  second wall.
- `secure.secret` gets a `select` policy for `msq_app` (`account_id = (select app.current_account())` and, for a member's own key,
  `owner_user_id = (select app.current_user_id())`): **another account's AI key is unreadable even by a bug** (RULE-113).
- The restrictive `<table>_require_aal2` policies of CR-007 stay; they target `authenticated` only and do not affect `msq_app`.
- **Account control columns are not writable by `msq_app` (SEC-058).** `account.state`, `status`, `region`, `type`, `activated_at`,
  `delete_requested_at`, `delete_after`, `state_before_delete`, `upgraded_at`, every column of `account_limit`, and `membership.role` / `state` change only through `security definer` functions that re-check who may make the change
  (staff `set_account_state` / `set_account_limits` called by `msq_staff`; the owner's delete, restore and upgrade; the membership
  functions). `msq_app` gets `select` on `account_limit` and column grants `update (name, member_keys_allowed)` on `account` only
  (owner or admin by policy), so a mass-assignment bug cannot activate a read-only account (RULE-120), raise its own limits (RULE-124)
  or cancel a deletion. A catalogue test fails when `msq_app` gains another column grant on these tables.
- **People (SEC-059).** `app_user` has no `account_id` (one profile per person per region), so it gets its own policy: `id = (select
  app.current_user_id())`, or the person has an active `membership` in `(select app.current_account())` (read only). No other person
  in the region is visible; writes only to the own row (`display_name`).
- `ops` tables keep RLS on; those the tenant role needs (`ops.job` inserts of its own account **and user**, `ops.idempotency_key`,
  `ops.rate_limit_bucket`, `ops.region_session`) get explicit `msq_app` policies; the rest have no grant to `msq_app`.

### 5. Identifiers and errors

- Every primary key stays a random UUID (no sequential ids). Every child row keeps the composite `(parent_id, account_id)` foreign key
  of ADR-016, so a row can never point into another account even through a bug in an insert.
- A query that finds nothing because of RLS answers `404 NOT_FOUND`, exactly like a missing row (RULE-118, EC-207). No error message,
  log line, Logs entry or count reveals whether a foreign identifier exists.
- `409 ACCOUNT_SWITCHED` (EC-184): the request's `X-Account-Id` differs from the session's active account (ADR-025);
  `403 MEMBERSHIP_ENDED` (EC-185): the session's account is no longer one the user belongs to (checked once per request before the
  transaction, so the user gets the right message instead of an empty page).

### 6. Live updates, files and search follow the same rule

- **Realtime** (ADR-017): topics become `thread:<accountId>:<threadId>` and `notifications:<accountId>:<userId>`; the API-044 token
  carries `account_id` and `user_id` claims signed by the regional cell; `app.realtime_topic_allowed()` checks the claims against
  `membership` (active) and `thread.owner_user_id`. A removed member's running turns in that account are stopped at removal and
  nothing new is published to their topics; an already open subscription ends at the latest with its 10-minute token (P).
- **Files**: object keys stay `<area>/<account_id>/<item>`; signed URLs are only issued after the row was read through `msq_app`
  (so through RLS). Storage credentials are server-only (ADR-006).
- **Search and retrieval** run as `msq_app`, so full-text, trigram and (later) vector search only see rows the policies allow.
- **Caches** (SEC-073): a server cache key starts with the account id **and**, for anything derived from private items or shared
  knowledge (lists, counts, search results, the resolved AI connection), the user id; nothing read under one context is served to
  another.

### 7. Proof (NFR-032)

- **Two-account test harness** (C1): two accounts with identical names, files, agents and knowledge, plus an organization with two
  members holding private items. A generated test calls **every route in `openapi.yaml`** as user A with B's identifiers and asserts
  `404`/empty, and every job kind and the Telegram path with B's data; it fails when a new route has no isolation case.
- **Database test**: for every table with an `account_id`, a SQL test as `msq_app` with context A asserts that B's rows are invisible
  and that inserts/updates naming B are refused; a catalogue check fails when a table has no `msq_app` policy or `msq_app` has
  `BYPASSRLS` or owns a table.
- **Lint**: no `getSql()` / system connection outside the allow-list.

## Consequences

- Positive: a forgotten filter, a wrong identifier or a confused job can no longer cross accounts; the database is the last wall for
  server requests too (not only for the Data API). Removal, deactivation and private items are enforced in one place. Works the same in
  the Saudi cell (plain Postgres).
- Negative / trade-offs: every repository function must run inside `withAccountContext()` (C1 touches almost every module); one
  membership lookup per statement (cached by the init-plan pattern, measured in the Wave E load test); two more secrets
  (`DATABASE_URL` for `msq_app`, `SYSTEM_DATABASE_URL`); some policies need a composite foreign key and a denormalised
  `owner_user_id`.
- Risks: a bug in a `security definer` function or in the system allow-list would bypass the wall → every definer function has
  `set search_path = ''`, takes no free-text SQL, and is listed in the phase 07 review scope; the system connection is lint-fenced.
- Follow-ups: C1 builds the roles, the helper, the policies and the harness **first**, before any other Wave C slice; **verify on
  staging** that the pooler accepts the `msq_app.<project-ref>` user in transaction mode and that `set_config(…, true)` does not
  leak between pooled transactions (a test opens two interleaved transactions with different contexts); phase 07 reviews all of Wave C.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**). EU only ([ADR-037](ADR-037-eu-region-only-at-launch.md)) and the separate admin host
([ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md)) change only the edges of this decision; the isolation core (roles,
`withAccountContext()`, `app.current_account()`, policies, SEC-057..SEC-075 fixes) stays exactly as written.

- **Roles.** `msq_app`, `msq_system`, `msq_staff` and `msq_global` stay. `msq_global` serves the `identity` and `platform` schemas in the
  same database (no other plane exists in Wave C); keeping it separate is what lets those schemas move to their own host later (ADR-037).
  `msq_staff` is used by the **admin host** (not a regional host) and keeps only `staff_view` and the definer functions.
- **Not built in Wave C:** the region side of global commands, `region.outbox_ship`, `region.command_apply`, `src/modules/region/**`,
  `ops.region_session` and `app.region_session_by_token()`. The session look-up uses `app.user_session_by_token(p_token_hash)` (customer
  host) and `platform.staff_session_by_token(p_token_hash)` (admin host, `msq_global`), each returning the ids of one row (SEC-070 pattern).
- **Second wall extended (ADR-040):** `app.account_writable(account_id)` also requires a **live subscription**, so an account whose trial
  ended cannot write content even if a route forgets the guard.
- **Test harness:** the two-account harness stays on every route, job and channel; the two-region harness is **not built** (deferred).
- **One database, separate grants (SEC-085, security review §14):** with the `identity` and `platform` schemas in the same database as
  account content, the catalogue test also checks the cross-schema grants: `msq_app` has no privilege on any table or view of `identity`,
  `platform` or `staff_view` (only `execute` on the named definer look-ups); `msq_staff` has only `select` on the `staff_view` views and
  `execute` on its definer functions; `msq_global` has no privilege on account content tables; `msq_system` has no `update` / `delete` on
  `platform.staff_audit` or `platform.knowledge_grant`; default privileges of the new schemas grant nothing to `anon`, `authenticated` or
  any app role. Recommended (architect, C3): the `msq_staff` connection string is set only where the admin host runs, so a flaw in a
  customer route cannot open a staff connection.
