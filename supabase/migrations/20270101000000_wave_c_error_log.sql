-- =====================================================================================================
-- CR-020 `wave_c_error_log` (ADR-033, ADR-027 §2). US-118, US-122; FR-135, FR-142; NFR-034; RULE-125, RULE-116, RULE-129,
-- RULE-094; EC-219..EC-221, EC-230. Design: data-model.md §2.12 and §4.
--
-- Staging and production: with the pull request that adds it. One transaction (`supabase db push` does this).
--
-- What it does (additive: no table or column is dropped, no customer row changes; one function is replaced):
--   1. `ops.error_event`: one row per error, ids and codes only. There is no column that could hold a text (EC-219).
--   2. `platform.error_log` and `platform.error_reference`: one row per group of the same error in 5 minutes with a count
--      (EC-220), and the reference ids that lead to it.
--   3. `platform.group_errors()` (every tick) and `platform.clean_up_error_log()` (hourly: 7 days, 90 days).
--   4. `staff_view`: the Logs page, its filters, and who uses which agent (counts and dates only).
--   5. `staff_view.record_view()`: two more kinds of audit entry.
--
-- The deployed code keeps working with it: it does not know the tables or the new functions.
-- Rollback: drop the new functions and the three tables; run section 5 of the function from `wave_c_catalogue` again.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Errors as they happen (written in an own short transaction, so they stay when the request rolls back)
-- -----------------------------------------------------------------------------------------------------
create table ops.error_event (
  id           uuid primary key default gen_random_uuid(),
  occurred_at  timestamptz not null,
  region       text not null default 'eu' check (region in ('eu')),
  account_id   uuid,      -- no foreign key: an entry outlives its account; null before sign-in (EC-221)
  user_id      uuid,
  action       text not null check (action ~ '^[A-Za-z][A-Za-z0-9 ./:_(){}\[\]-]{0,79}$'),   -- a route, page or job kind
  error_code   text not null check (error_code ~ '^[A-Z][A-Z0-9_]{1,59}$'),
  http_status  integer check (http_status between 400 and 599),
  reference    text not null check (reference ~ '^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$'),
  shipped_at   timestamptz                                                              -- set when it is in its group
);
create index error_event_open_idx on ops.error_event (occurred_at) where shipped_at is null;
create index error_event_shipped_idx on ops.error_event (shipped_at) where shipped_at is not null;
alter table ops.error_event enable row level security;
comment on table ops.error_event is
  'RULE-125, ADR-033: closed columns only. Never add a message, address, file name or e-mail column.';

-- -----------------------------------------------------------------------------------------------------
-- 2. Groups and references for the Logs page
-- -----------------------------------------------------------------------------------------------------
create table platform.error_log (
  id           uuid primary key default gen_random_uuid(),
  region       text not null check (region in ('eu')),
  account_id   uuid,
  user_id      uuid,
  action       text not null,
  error_code   text not null,
  bucket       timestamptz not null,      -- start of its 5 minutes
  http_status  integer,
  count        integer not null check (count > 0),
  first_at     timestamptz not null,
  last_at      timestamptz not null,
  constraint error_log_group_uk unique nulls not distinct (region, account_id, user_id, action, error_code, bucket)
);
create index error_log_newest_idx on platform.error_log (last_at desc, id desc);
create index error_log_account_idx on platform.error_log (account_id, last_at desc);
create index error_log_code_idx on platform.error_log (error_code, last_at desc);
alter table platform.error_log enable row level security;

create table platform.error_reference (
  reference     text primary key,
  error_log_id  uuid not null references platform.error_log (id) on delete cascade,
  occurred_at   timestamptz not null
);
create index error_reference_log_idx on platform.error_reference (error_log_id, occurred_at desc);
alter table platform.error_reference enable row level security;

-- -----------------------------------------------------------------------------------------------------
-- 3. Grouping and clean-up (system steps)
-- -----------------------------------------------------------------------------------------------------
create function platform.group_errors(p_now timestamptz, p_limit integer) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select array_agg(e.id) into v_ids from (
    select id from ops.error_event where shipped_at is null order by occurred_at limit p_limit for update skip locked) e;
  if v_ids is null then return 0; end if;

  insert into platform.error_log as g (region, account_id, user_id, action, error_code, bucket, http_status, count, first_at,
                                       last_at)
  select e.region, e.account_id, e.user_id, e.action, e.error_code,
         date_bin('5 minutes', e.occurred_at, timestamptz '2000-01-01 00:00:00+00'), max(e.http_status), count(*),
         min(e.occurred_at), max(e.occurred_at)
  from ops.error_event e where e.id = any (v_ids)
  group by 1, 2, 3, 4, 5, 6
  on conflict on constraint error_log_group_uk do update
    set count = g.count + excluded.count, http_status = coalesce(excluded.http_status, g.http_status),
        first_at = least(g.first_at, excluded.first_at), last_at = greatest(g.last_at, excluded.last_at);

  -- The same broken page gives the same reference again: it then leads to the newest group.
  insert into platform.error_reference as r (reference, error_log_id, occurred_at)
  select distinct on (e.reference) e.reference, g.id, e.occurred_at
  from ops.error_event e
  join platform.error_log g
    on g.region = e.region and g.account_id is not distinct from e.account_id and g.user_id is not distinct from e.user_id
   and g.action = e.action and g.error_code = e.error_code
   and g.bucket = date_bin('5 minutes', e.occurred_at, timestamptz '2000-01-01 00:00:00+00')
  where e.id = any (v_ids)
  order by e.reference, e.occurred_at desc
  on conflict (reference) do update set error_log_id = excluded.error_log_id, occurred_at = excluded.occurred_at
    where excluded.occurred_at >= r.occurred_at;

  update ops.error_event set shipped_at = p_now where id = any (v_ids);
  return cardinality(v_ids);
end
$$;

create function platform.clean_up_error_log(p_now timestamptz) returns void
language sql volatile security definer set search_path = ''
as $$
  delete from ops.error_event where shipped_at < p_now - interval '7 days';
  delete from platform.error_log where last_at < p_now - interval '90 days';
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. What the staff see
-- -----------------------------------------------------------------------------------------------------
-- API-185. The address of the person is there only for staff who may see members (RULE-116).
create function staff_view.error_log(p_staff uuid, p_filter jsonb, p_after_at timestamptz, p_after_id uuid, p_limit integer)
returns table (id uuid, first_at timestamptz, last_at timestamptz, count integer, region text, account_id uuid, user_id uuid,
               user_email text, action text, error_code text, http_status integer, reference_ids text[], cursor_at text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'errors.view');
  v_people boolean := v_role = 'platform_owner' or exists (
    select 1 from platform.staff s where s.id = p_staff and 'members.view' = any (s.permissions));
  v_group uuid;
begin
  if p_filter ? 'reference' then
    select r.error_log_id into v_group from platform.error_reference r where r.reference = p_filter ->> 'reference';
    if not found then return; end if;
  end if;
  return query
    select g.id, g.first_at, g.last_at, g.count, g.region, g.account_id, g.user_id,
           case when v_people then u.email end, g.action, g.error_code, g.http_status,
           array(select r.reference from platform.error_reference r where r.error_log_id = g.id
                 order by r.occurred_at desc limit 20),
           g.last_at::text
    from platform.error_log g left join public.app_user u on u.id = g.user_id
    where (v_group is null or g.id = v_group)
      and (not p_filter ? 'accountId' or g.account_id = (p_filter ->> 'accountId')::uuid)
      and (not p_filter ? 'userId' or g.user_id = (p_filter ->> 'userId')::uuid)
      and (not p_filter ? 'action' or g.action = p_filter ->> 'action')
      and (not p_filter ? 'code' or g.error_code = p_filter ->> 'code')
      and (not p_filter ? 'from' or g.last_at >= (p_filter ->> 'from')::timestamptz)
      and (not p_filter ? 'to' or g.first_at < (p_filter ->> 'to')::timestamptz)
      and (p_after_at is null or (g.last_at, g.id) < (p_after_at, p_after_id))
    order by g.last_at desc, g.id desc
    limit p_limit;
end
$$;

-- The actions and codes of the log, for its filters.
create function staff_view.error_log_filters(p_staff uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'errors.view');
  return jsonb_build_object(
    'actions', (select coalesce(jsonb_agg(distinct g.action), '[]') from platform.error_log g),
    'codes', (select coalesce(jsonb_agg(distinct g.error_code), '[]') from platform.error_log g));
end
$$;

-- API-171 (RULE-129): which member used which agent, how often and when last. No text, no title, no file name (EC-230).
create function staff_view.agent_usage(p_staff uuid, p_account uuid, p_from timestamptz, p_to timestamptz, p_after jsonb,
                                       p_limit integer)
returns table (user_id uuid, agent_id uuid, name_en text, name_ar text, messages integer, ai_tokens bigint,
               last_used_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'usage.view');
  return query
    with used as (
      select m.owner_user_id as person, m.agent_id as agent, count(*)::integer as n,
             sum(coalesce(m.tokens_in, 0)::bigint + coalesce(m.tokens_out, 0))::bigint as tokens, max(m.created_at) as last_at
      from public.message m
      where m.account_id = p_account and m.author_type = 'agent' and m.agent_id is not null
        and m.status in ('complete', 'incomplete', 'stopped') and m.created_at >= p_from and m.created_at < p_to
      group by 1, 2)
    select u.person, u.agent, g.name_en, g.name_ar, u.n, u.tokens, u.last_at
    from used u join public.agent g on g.id = u.agent
    where p_after is null
       or (-u.n, u.person, u.agent) > (-(p_after ->> 'n')::integer, (p_after ->> 'u')::uuid, (p_after ->> 'a')::uuid)
    order by u.n desc, u.person, u.agent
    limit p_limit;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. Audit before data (ADR-027 §2): opening the usage of an account, and the log of one account
-- -----------------------------------------------------------------------------------------------------
create or replace function staff_view.record_view(p_staff uuid, p_action text, p_account uuid, p_request uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, case p_action when 'account.view' then 'accounts.view'
                                                                 when 'members.view' then 'members.view'
                                                                 when 'account.agents_view' then 'accounts.agents'
                                                                 when 'agent_usage.view' then 'usage.view'
                                                                 when 'errors.view' then 'errors.view' end);
  v_region text;
begin
  select a.region into v_region from public.account a where a.id = p_account;
  if not found then return false; end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, request_id)
  values (p_staff, v_role, p_action, v_region, p_account, p_request);
  return true;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Grants: PostgreSQL lets everybody execute a new function, so take that away first
-- -----------------------------------------------------------------------------------------------------
revoke all on ops.error_event, platform.error_log, platform.error_reference from public, anon, authenticated;
revoke execute on function platform.group_errors(timestamptz, integer), platform.clean_up_error_log(timestamptz),
  staff_view.error_log(uuid, jsonb, timestamptz, uuid, integer), staff_view.error_log_filters(uuid),
  staff_view.agent_usage(uuid, uuid, timestamptz, timestamptz, jsonb, integer) from public, anon, authenticated;
grant insert (occurred_at, account_id, user_id, action, error_code, http_status, reference) on ops.error_event to msq_global;
create policy error_event_global_insert on ops.error_event for insert to msq_global with check (true);
grant execute on function platform.group_errors(timestamptz, integer), platform.clean_up_error_log(timestamptz) to msq_system;
grant execute on function staff_view.error_log(uuid, jsonb, timestamptz, uuid, integer), staff_view.error_log_filters(uuid),
  staff_view.agent_usage(uuid, uuid, timestamptz, timestamptz, jsonb, integer) to msq_staff;
