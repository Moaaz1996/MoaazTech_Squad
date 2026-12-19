-- =====================================================================================================
-- CR-020 Wave C slice C1, step M1 `wave_c_roles_and_context` (ADR-022, ADR-036 M1; security review §13/§14,
-- conditions W-C1a, SEC-057, SEC-058, SEC-069..SEC-071, SEC-075, SEC-085). US-119, FR-137, NFR-032, RULE-118.
-- Design: ADR-022 §1..§4, data-model.md §2.12.3, §2.12.4.
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. Apply M1..M4 in order, each as one transaction
-- (`supabase db push` does), right before the C1 code is deployed (SEC-025 deploy order). Never edit this file
-- after it has been applied anywhere; add a new migration instead.
--
-- What it does (additive; no data changes):
--   1. Database roles `msq_app` (tenant, RLS-bound, owns nothing), `msq_system` (BYPASSRLS, named platform steps
--      only), `msq_staff` (admin host; no grant yet, `staff_view` arrives in C3) and `msq_global` (identity and
--      platform schemas, M4). Created WITH LOGIN but WITHOUT a password: nobody can connect as them until the owner
--      sets a password in the Supabase dashboard (`alter role msq_app with password '…'` in the SQL editor; the
--      password is never in the repository). Idempotent: an existing role is kept.
--   2. The account context: `app.current_user_id()`, `app.current_actor()` read only transaction-local settings
--      (`set_config('app.…', …, true)` inside `withAccountContext()`, SEC-071). `app.current_account()` is replaced
--      in place (same name, ADR-022 §3): it now returns the account only when `app.account_id` and `app.user_id`
--      belong together. This interim body checks `public.app_user.account_id`; M2 replaces it with the membership
--      check. The old Data API policies for `authenticated` therefore match no rows any more (SEC-075, intended).
--   3. Grants: `msq_app` gets table privileges on the account tables of `public`, `secure.secret` and the tenant
--      `ops` tables, and a permissive policy `<table>_tenant` per table (`account_id = app.current_account()`);
--      `ops.job` is insert + select only (no update / delete, SEC-057). `msq_system` gets every privilege on
--      `public`, `ops`, `secure`. `anon` and `authenticated` lose every table grant in `public`, `secure`, `ops`
--      and the execute grants on `app` functions (SEC-075, closes TD-077).
--
-- Rollback (only before the C1 code is deployed; the C1 code needs this migration): `drop policy` every
-- `*_tenant` policy, `revoke all … from msq_app, msq_system`, `drop role msq_app, msq_system, msq_staff,
-- msq_global`, restore `app.current_account()` from 20261121000000_initial_schema.sql and re-grant the
-- `authenticated` table grants of that file. Prefer a forward fix.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Roles (ADR-022 §1). No password here; no role is a member of another (catalogue test).
-- -----------------------------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'msq_app') then
    create role msq_app with login noinherit nobypassrls nocreatedb nocreaterole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'msq_system') then
    create role msq_system with login noinherit bypassrls nocreatedb nocreaterole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'msq_staff') then
    create role msq_staff with login noinherit nobypassrls nocreatedb nocreaterole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'msq_global') then
    create role msq_global with login noinherit nobypassrls nocreatedb nocreaterole;
  end if;
end
$$;

-- A stray session-level value must never be read as a context (SEC-071): the functions below read the
-- setting with `missing_ok`, and the app sets it only with `set_config(…, true)`.

-- -----------------------------------------------------------------------------------------------------
-- 2. Context functions (ADR-022 §2, §3)
-- -----------------------------------------------------------------------------------------------------
create or replace function app.current_user_id() returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function app.current_actor() returns text
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('app.actor', true), '')
$$;

-- Interim body (M1): the user and the account must belong together through today's `app_user.account_id`.
-- M2 replaces this body with the membership and account-state check of ADR-022 §3.
create or replace function app.current_account() returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.account_id
  from public.app_user u
  where u.id = nullif(current_setting('app.user_id', true), '')::uuid
    and u.account_id = nullif(current_setting('app.account_id', true), '')::uuid
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. Revoke client grants (SEC-075, TD-077). The Data API stays off (checklist C-1).
-- -----------------------------------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all tables in schema secure from anon, authenticated;
revoke all on all tables in schema ops from anon, authenticated;
revoke execute on all functions in schema app from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema ops revoke all on tables from anon, authenticated;
alter default privileges in schema secure revoke all on tables from anon, authenticated;
alter default privileges in schema app revoke execute on functions from public;

-- -----------------------------------------------------------------------------------------------------
-- 4. Tenant role `msq_app` (RLS-bound; owns no table)
-- -----------------------------------------------------------------------------------------------------
grant usage on schema public, app, ops, secure to msq_app;
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    execute 'grant usage on schema extensions to msq_app, msq_system, msq_global';
  end if;
end
$$;

-- Every helper used by policies, triggers and repository SQL, except the Realtime topic check (msq_realtime's).
grant execute on all functions in schema app to msq_app;
revoke execute on function app.realtime_topic_allowed(text) from msq_app;

-- Public tables that hold account data. `unlinked_contact` and `inbound_event` (Telegram ingress before a link is
-- known, no account) are not granted: the system steps handle them.
do $$
declare
  r record;
begin
  for r in
    select c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname = 'public'
      and exists (select 1 from pg_attribute a
                  where a.attrelid = c.oid and a.attname = 'account_id' and not a.attisdropped)
  loop
    execute format('grant select, insert, update, delete on public.%I to msq_app', r.table_name);
    execute format(
      'create policy %I on public.%I for all to msq_app '
      || 'using (account_id = (select app.current_account())) '
      || 'with check (account_id = (select app.current_account()))',
      r.table_name || '_tenant', r.table_name);
  end loop;
end
$$;

-- RULE-047: instruction versions stay append-only for the tenant role too.
revoke update on public.agent_instruction_version from msq_app;
-- `account` is not granted here; M2 adds its policy and the narrow column grant (SEC-058).

-- RULE-113: another account's AI key is unreadable even through a bug.
grant select, insert, update, delete on secure.secret to msq_app;
create policy secret_tenant on secure.secret for all to msq_app
  using (account_id = (select app.current_account()))
  with check (account_id = (select app.current_account()));

-- Tenant `ops` tables. `ops.job`: insert and select only (SEC-057; M3 binds the insert to the caller).
grant select, insert on ops.job to msq_app;
create policy job_tenant_select on ops.job for select to msq_app
  using (account_id = (select app.current_account()));
create policy job_tenant_insert on ops.job for insert to msq_app
  with check (account_id = (select app.current_account()));

do $$
declare
  t text;
begin
  foreach t in array array['idempotency_key', 'model_price', 'model_list_cache', 'web_search_usage',
                           'channel_action', 'channel_inbound', 'oauth_pkce_state']
  loop
    execute format('grant select, insert, update, delete on ops.%I to msq_app', t);
    execute format(
      'create policy %I on ops.%I for all to msq_app '
      || 'using (account_id = (select app.current_account())) '
      || 'with check (account_id = (select app.current_account()))',
      t || '_tenant', t);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. System role `msq_system` (BYPASSRLS; only the lint-fenced named steps in src/jobs/system use it)
-- -----------------------------------------------------------------------------------------------------
grant usage on schema public, app, ops, secure to msq_system;
grant select, insert, update, delete on all tables in schema public, ops, secure to msq_system;
grant execute on all functions in schema app to msq_system;
