-- =====================================================================================================
-- CR-020 Wave C slice C1, step M2 `wave_c_account_model` (ADR-023, ADR-032, ADR-036 M2, ADR-037; ADR-022 §3, §4;
-- SEC-058, SEC-059, SEC-069). US-119, FR-137, RULE-100, RULE-106, RULE-110, RULE-118, RULE-119, RULE-128.
-- Design: data-model.md §2.12.1, §2.12.3, §2.12.4.
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. Apply after 20261219000000 (M1), as one transaction.
--
-- What it does to existing data (account 1, ADR-036):
--   * every existing account becomes `type = 'individual'`, `region = 'eu'`, `state = 'active'`
--     (`activated_at = created_at`); its name is kept;
--   * one `membership` row per existing `app_user` (role and account copied), then `app_user.account_id` and
--     `app_user.role` are dropped and the foreign key `app_user → auth.users` is removed (ADR-023 §4);
--   * one empty `account_limit` row per account (null = the plan value, plans arrive in C3).
-- STOP AND LIST: before anything is copied the migration checks the data and raises one error that lists every
-- conflict (account ids only, never an e-mail) instead of guessing: an account with no owner, with more than one
-- owner, or with more than one person (an individual account has exactly one user, RULE-106), and a person whose
-- account does not exist. Nothing is changed when it stops (one transaction).
--
-- Deviations recorded in progress.md §C1: the plan rows and the "Internal" subscription of ADR-036 amendment M2
-- need `account_subscription`, which data-model §2.12.4 places in C3 (question Q-C1-1 in the C1 PR), so
-- `app.account_writable()` checks the account state only and C3 adds the live subscription. The existing
-- per-category purge lock (`status = 'deleting'`, RULE-062 / RULE-093) stays in the `*_not_while_deleting`
-- triggers instead of `account_writable()`, because the owner may keep writing the categories he did not tick.
--
-- Rollback (only before the C1 code is deployed): re-add `app_user.account_id` / `role` from `membership`, then drop
-- `membership`, `account_limit`, the new `account` columns, policies and functions, and restore the M1 body of
-- `app.current_account()`. Prefer a forward fix.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 0. Stop and list conflicts (ADR-036)
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  conflicts text;
begin
  select string_agg(line, '; ' order by line) into conflicts
  from (
    select 'account ' || a.id || ': no owner' as line
    from public.account a
    where not exists (select 1 from public.app_user u where u.account_id = a.id and u.role = 'owner')
    union all
    select 'account ' || u.account_id || ': ' || count(*) || ' owners'
    from public.app_user u where u.role = 'owner' group by u.account_id having count(*) > 1
    union all
    select 'account ' || u.account_id || ': ' || count(*) || ' people (an individual account has one)'
    from public.app_user u group by u.account_id having count(*) > 1
    union all
    select 'person ' || u.id || ': account missing'
    from public.app_user u where not exists (select 1 from public.account a where a.id = u.account_id)
  ) c;
  if conflicts is not null then
    raise exception 'WAVE_C_M2_CONFLICTS: %', conflicts
      using hint = 'ADR-036: nothing was changed. Resolve each listed row with the owner, then apply again.';
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 1. Account columns (ADR-023 §1, ADR-032, ADR-037)
-- -----------------------------------------------------------------------------------------------------
alter table public.account
  add column type text not null default 'individual' check (type in ('individual', 'organization')),
  add column region text not null default 'eu' check (region in ('eu')),
  add column state text not null default 'read_only'
    check (state in ('read_only', 'active', 'deactivated', 'deleting')),
  add column state_changed_at timestamptz,
  add column activated_at timestamptz,
  add column delete_requested_at timestamptz,
  add column delete_after timestamptz,
  add column state_before_delete text check (state_before_delete in ('read_only', 'active', 'deactivated')),
  add column upgraded_at timestamptz;

-- Organization names: 2..80 characters after trimming (ADR-023 §1). Individual accounts keep any existing name
-- (shown as "My account"); new individual accounts may have none.
alter table public.account alter column name drop not null;
alter table public.account drop constraint account_name_check;
alter table public.account
  add constraint account_name_check check (name is null or char_length(name) between 1 and 200),
  add constraint account_organization_name_check
    check (type <> 'organization' or (name is not null and char_length(btrim(name)) between 2 and 80));

update public.account set state = 'active', activated_at = created_at, state_changed_at = now();

-- The region never changes (RULE-102).
create function app.account_region_immutable() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.region is distinct from old.region then
    raise exception 'ACCOUNT_REGION_IMMUTABLE' using errcode = 'P0001', hint = 'RULE-102';
  end if;
  return new;
end
$$;
create trigger account_region_immutable before update of region on public.account
  for each row execute function app.account_region_immutable();

-- -----------------------------------------------------------------------------------------------------
-- 2. Membership (ADR-023 §2, amendment rev 3)
-- -----------------------------------------------------------------------------------------------------
create table public.membership (
  account_id        uuid not null references public.account (id) on delete cascade,
  user_id           uuid not null references public.app_user (id) on delete cascade,
  role              text not null check (role in ('owner', 'admin', 'member')),
  account_type      text not null check (account_type in ('individual', 'organization')),
  state             text not null default 'active' check (state in ('active', 'left', 'removed')),
  joined_at         timestamptz not null default now(),
  ended_at          timestamptz,
  ended_by          uuid,
  private_purge_at  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (account_id, user_id),
  check ((state = 'active') = (ended_at is null))
);
-- Exactly one active owner per account (RULE-110).
create unique index membership_one_owner_uk on public.membership (account_id)
  where role = 'owner' and state = 'active';
-- One individual account per login (RULE-100, EC-171; replaces the global index, ADR-023 amendment).
create unique index membership_one_individual_uk on public.membership (user_id)
  where account_type = 'individual' and state = 'active';
create index membership_user_idx on public.membership (user_id) where state = 'active';
create trigger membership_set_updated_at before update on public.membership
  for each row execute function app.set_updated_at();
alter table public.membership enable row level security;
-- CR-007 rule kept for every public table: the Data API role needs AAL2 (it has no grant here anyway, SEC-075).
create policy membership_require_aal2 on public.membership as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- `account_type` is a copy of `account.type`, kept by triggers (one-individual index).
create function app.membership_copy_account_type() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select a.type into new.account_type from public.account a where a.id = new.account_id;
  return new;
end
$$;
create trigger membership_copy_account_type before insert or update of account_id, account_type
  on public.membership for each row execute function app.membership_copy_account_type();

create function app.account_type_to_membership() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.membership set account_type = new.type where account_id = new.id;
  return new;
end
$$;
create trigger account_type_to_membership after update of type on public.account
  for each row when (new.type is distinct from old.type)
  execute function app.account_type_to_membership();

-- An individual account has exactly one user, its owner (RULE-106).
create function app.membership_individual_single() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.account_type = 'individual' then
    if new.role <> 'owner' then
      raise exception 'INDIVIDUAL_ACCOUNT_SINGLE_USER' using errcode = 'P0001', hint = 'RULE-106';
    end if;
    if exists (select 1 from public.membership m
               where m.account_id = new.account_id and m.user_id <> new.user_id) then
      raise exception 'INDIVIDUAL_ACCOUNT_SINGLE_USER' using errcode = 'P0001', hint = 'RULE-106';
    end if;
  end if;
  return new;
end
$$;
create trigger membership_individual_single before insert or update on public.membership
  for each row execute function app.membership_individual_single();

-- Every live account keeps one active owner, checked at commit (RULE-110, EC-192): the owner can never be removed,
-- demoted or leave; a transfer swaps both rows in one transaction.
create function app.membership_owner_required() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := coalesce(new.account_id, old.account_id);
begin
  if exists (select 1 from public.account a where a.id = v_account)
     and not exists (select 1 from public.membership m
                     where m.account_id = v_account and m.role = 'owner' and m.state = 'active') then
    raise exception 'OWNER_PROTECTED' using errcode = 'P0001', hint = 'RULE-110: an account keeps one active owner';
  end if;
  return null;
end
$$;
create constraint trigger membership_owner_required after update or delete on public.membership
  deferrable initially deferred
  for each row execute function app.membership_owner_required();

insert into public.membership (account_id, user_id, role, account_type, state, joined_at, created_at)
select u.account_id, u.id, u.role, a.type, 'active', u.created_at, u.created_at
from public.app_user u
join public.account a on a.id = u.account_id;

-- -----------------------------------------------------------------------------------------------------
-- 3. Account limits (ADR-023 §10, amendment rev 3: nullable overrides of the plan; written only by C3 functions)
-- -----------------------------------------------------------------------------------------------------
create table public.account_limit (
  account_id                     uuid primary key references public.account (id) on delete cascade,
  seat_limit                     int check (seat_limit >= 1),
  storage_quota_bytes            bigint check (storage_quota_bytes >= 0),
  active_task_limit              int check (active_task_limit >= 0),
  enabled_agent_limit            int check (enabled_agent_limit between 1 and 100),
  invitations_per_day            int check (invitations_per_day between 0 and 50),
  platform_search_monthly_limit  int check (platform_search_monthly_limit between 0 and 100000),
  updated_at                     timestamptz not null default now()
);
alter table public.account_limit enable row level security;
-- CR-007 rule kept for every public table: the Data API role needs AAL2 (it has no grant here anyway, SEC-075).
create policy account_limit_require_aal2 on public.account_limit as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
insert into public.account_limit (account_id) select id from public.account;

create function app.account_limit_row() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.account_limit (account_id) values (new.id) on conflict do nothing;
  return new;
end
$$;
create trigger account_limit_row after insert on public.account
  for each row execute function app.account_limit_row();

-- -----------------------------------------------------------------------------------------------------
-- 4. The verified account context (ADR-022 §3, replaced in place) and the role and state helpers
-- -----------------------------------------------------------------------------------------------------
create or replace function app.current_account() returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.account_id
  from public.membership m
  join public.account a on a.id = m.account_id
  where m.account_id = nullif(current_setting('app.account_id', true), '')::uuid
    and m.user_id    = nullif(current_setting('app.user_id', true), '')::uuid
    and m.state      = 'active'
    and (a.state in ('active', 'read_only')                -- deactivated: nobody opens it (RULE-123)
         or (a.state = 'deleting' and m.role = 'owner'))    -- deleting: only the owner (RULE-121)
$$;

-- Named `current_member_role`, never `current_role` (a SQL keyword returning the database role, SEC-069).
create function app.current_member_role() returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.membership m
  where m.account_id = (select app.current_account())
    and m.user_id = nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- Second wall of the state guard (RULE-119, ADR-022 §4). C3 adds "and a live subscription" (ADR-040).
create function app.account_writable(p_account uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.account a where a.id = p_account and a.state = 'active')
$$;

-- Look-ups before an account context exists (SEC-070 pattern): one row's ids and flags, never a list of others.
-- `app.can_open_account`: the same rule as `app.current_account()` for a given user and account.
create function app.can_open_account(p_user uuid, p_account uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.membership m
    join public.account a on a.id = m.account_id
    where m.account_id = p_account and m.user_id = p_user and m.state = 'active'
      and (a.state in ('active', 'read_only') or (a.state = 'deleting' and m.role = 'owner')))
$$;

-- The account a sign-in opens when no other is chosen (ADR-038 §2): the individual account, else the oldest
-- active membership. M4 prefers `identity.login.last_account_id`.
create function app.default_account_for(p_user uuid) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.account_id
  from public.membership m
  join public.account a on a.id = m.account_id
  where m.user_id = p_user and m.state = 'active'
    and (a.state in ('active', 'read_only') or (a.state = 'deleting' and m.role = 'owner'))
  order by (m.account_type = 'individual') desc, m.joined_at, m.account_id
  limit 1
$$;

-- The state of one account the caller can open (the domain-layer guard reads it for the right message).
create function app.account_state(p_account uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.state from public.account a where a.id = p_account and a.id = (select app.current_account())
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. `app_user` becomes the person profile (ADR-023 §4)
-- -----------------------------------------------------------------------------------------------------
-- Policies that name the columns being dropped (ADR-016 `authenticated` policies and the M1 tenant policy).
drop policy app_user_owner_select on public.app_user;
drop policy app_user_owner_insert on public.app_user;
drop policy app_user_owner_update on public.app_user;
drop policy app_user_owner_delete on public.app_user;
drop policy app_user_tenant on public.app_user;

alter table public.app_user drop constraint app_user_id_fkey;
alter table public.app_user drop column account_id;
alter table public.app_user drop column role;

-- SEC-059: the own row, or a person with an active membership in the active account (read only).
revoke all on public.app_user from msq_app;
grant select on public.app_user to msq_app;
grant update (display_name) on public.app_user to msq_app;
create policy app_user_tenant_select on public.app_user for select to msq_app
  using (id = (select app.current_user_id())
         or exists (select 1 from public.membership m
                    where m.user_id = app_user.id and m.state = 'active'
                      and m.account_id = (select app.current_account())));
create policy app_user_tenant_update on public.app_user for update to msq_app
  using (id = (select app.current_user_id()))
  with check (id = (select app.current_user_id()));

-- Realtime (ADR-017): the topic check reads the membership instead of `app_user.account_id`. M3 adds the thread
-- owner. Topics are unchanged in C1 (`thread:<id>`, `notifications:<accountId>`).
create or replace function app.realtime_topic_allowed(p_topic text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_topic like 'thread:%' then exists (
      select 1 from public.thread t
      join public.membership m on m.account_id = t.account_id
      where 'thread:' || t.id::text = p_topic
        and t.trashed_at is null
        and m.user_id = (select auth.uid()) and m.state = 'active')
    when p_topic like 'notifications:%' then exists (
      select 1 from public.membership m
      where p_topic = 'notifications:' || m.account_id::text
        and m.user_id = (select auth.uid()) and m.state = 'active')
    else false
  end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Tenant grants and policies for the new tables and `account` (SEC-058)
-- -----------------------------------------------------------------------------------------------------
grant select on public.account to msq_app;
grant update (name) on public.account to msq_app;
create policy account_tenant_select on public.account for select to msq_app
  using (id = (select app.current_account()));
create policy account_tenant_update on public.account for update to msq_app
  using (id = (select app.current_account()) and (select app.current_member_role()) in ('owner', 'admin'))
  with check (id = (select app.current_account()));

-- Members read the rows of the active account; writes only through definer functions (C2).
grant select on public.membership to msq_app;
create policy membership_tenant_select on public.membership for select to msq_app
  using (account_id = (select app.current_account()));

grant select on public.account_limit to msq_app;
create policy account_limit_tenant_select on public.account_limit for select to msq_app
  using (account_id = (select app.current_account()));

grant select, insert, update, delete on public.membership, public.account_limit to msq_system;
-- Future tables in these schemas: the system steps may use them; the tenant role gets nothing by default (each
-- new table needs its own grant and policy; a catalogue test fails otherwise).
alter default privileges in schema public grant select, insert, update, delete on tables to msq_system;
alter default privileges in schema ops grant select, insert, update, delete on tables to msq_system;
alter default privileges in schema secure grant select, insert, update, delete on tables to msq_system;

revoke execute on function app.can_open_account(uuid, uuid), app.default_account_for(uuid) from msq_app;

-- -----------------------------------------------------------------------------------------------------
-- 7. Restrictive state wall on content tables (RULE-119, ADR-022 §4)
-- -----------------------------------------------------------------------------------------------------
-- Exempt by design (allowed while read-only or deleting): export_job, deletion_request, membership, account,
-- account_limit, the read flags of notification (update), and activity_log (security events are recorded in every
-- state, P). member_settings arrives with C2.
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
      and c.relname not in ('export_job', 'deletion_request', 'membership', 'account_limit', 'activity_log')
  loop
    execute format(
      'create policy %I on public.%I as restrictive for insert to msq_app with check (app.account_writable(account_id))',
      r.table_name || '_account_writable_insert', r.table_name);
    if r.table_name <> 'notification' then
      execute format(
        'create policy %I on public.%I as restrictive for update to msq_app '
        || 'using (app.account_writable(account_id)) with check (app.account_writable(account_id))',
        r.table_name || '_account_writable_update', r.table_name);
    end if;
    execute format(
      'create policy %I on public.%I as restrictive for delete to msq_app using (app.account_writable(account_id))',
      r.table_name || '_account_writable_delete', r.table_name);
  end loop;
end
$$;

-- The deletion lock of "Delete everything" (RULE-062, RULE-093: `account.status`). `msq_app` cannot write the
-- account row (SEC-058), so the owner's request and the deletion job switch it here, for the context's account
-- only. Off: active again, unless another deletion of the account is still open (`p_finished` names the one
-- that just finished; null switches it off at once, after storage kept failing).
create function app.set_deletion_lock(p_on boolean, p_now timestamptz, p_finished uuid default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
begin
  if v_account is null or (select app.current_member_role()) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_on then
    update public.account set status = 'deleting', updated_at = p_now where id = v_account;
  elsif p_finished is null then
    update public.account set status = 'active', updated_at = p_now where id = v_account;
  else
    update public.account set status = 'active', updated_at = p_now where id = v_account
      and not exists (select 1 from public.deletion_request d where d.account_id = v_account and d.completed_at is null
                      and exists (select 1 from ops.job j where j.account_id = v_account
                                  and j.kind = 'privacy.delete_everything' and j.status in ('queued', 'running')
                                  and j.payload ->> 'deletionId' = d.id::text and d.id <> p_finished));
  end if;
end
$$;

grant execute on all functions in schema app to msq_system;
grant execute on function app.current_member_role(), app.account_writable(uuid), app.account_state(uuid),
  app.set_deletion_lock(boolean, timestamptz, uuid)
  to msq_app;
