-- =====================================================================================================
-- CR-022 `wave_c_platform_ai` (ADR-043 §2, §3; SEC-092, SEC-093). US-138, US-139; FR-155, FR-157; RULE-141, RULE-142,
-- RULE-113, RULE-116; EC-264..EC-266, EC-268, EC-271, EC-272. Design: data-model.md §2.12 and §4.
--
-- Staging: applied 2026-12-24 (staging-status.md); production in phase 09. One transaction (`supabase db push` does this).
--
-- What it does (additive: no table, column or function is dropped or replaced, no customer row changes):
--   1. `platform.ai_connection`: the platform's own AI connections, at most one main and one backup, with the sealed key.
--      No role has a grant on it; the staff role reaches it only through the functions below.
--   2. `staff_view`: list, save, remove, state and sealed key of these connections. The staff member is read again.
--   3. `staff_view.platform_totals()`: the numbers of the dashboard, one group per call, each with its own permission.
--   4. `staff_view.ai_connection_totals()`: customers' connections per provider, counts only.
--   5. A partial index for the answer counts.
--
-- The deployed code keeps working with it: it does not know the table or the functions.
-- Rollback: drop the eight functions, the index and the table (the platform's keys are lost and must be entered again).
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. The platform's own AI connections (RULE-142): chat only, tested before they are saved (RULE-051)
-- -----------------------------------------------------------------------------------------------------
create table platform.ai_connection (
  id                   uuid primary key,     -- chosen by the server: it is part of the seal (`platform_ai:<id>`)
  role                 text not null unique check (role in ('primary', 'backup')),
  provider             text not null check (provider in ('anthropic', 'openai', 'google', 'openrouter', 'groq',
                                                         'openai_compatible')),
  label                text not null default '' check (char_length(label) <= 60),
  key_last4            text not null check (char_length(key_last4) = 4),       -- RULE-050
  base_url             text check (base_url ~ '^https://' and char_length(base_url) <= 500),
  status               text not null default 'active' check (status in ('active', 'invalid', 'out_of_credit')),
  tested_at            timestamptz not null default now(),
  ciphertext           bytea not null,       -- ADR-014 envelope: AES-256-GCM, the data key wrapped with APP_KEK
  iv                   bytea not null check (octet_length(iv) = 12),
  wrapped_dek          bytea not null,
  kek_version          integer not null check (kek_version > 0),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  updated_by_staff_id  uuid,                 -- no foreign key, as in platform.setting
  constraint ai_connection_base_url check ((provider = 'openai_compatible') = (base_url is not null))
);
create trigger ai_connection_set_updated_at before update on platform.ai_connection
  for each row execute function app.set_updated_at();
alter table platform.ai_connection enable row level security;

comment on table platform.ai_connection is
  'CR-022 RULE-142: the platform''s own AI keys, sealed. Never for a customer, an account or its jobs (RULE-113): no grant to any app role.';

-- -----------------------------------------------------------------------------------------------------
-- 2. Its functions. Only the platform owner sees and changes it (EC-271); a change is in the audit log with provider and
--    role only. A call to the model (agent test) also needs the sealed key: "Manage catalogue agents" or the owner.
-- -----------------------------------------------------------------------------------------------------
create function platform.require_platform_owner(p_staff uuid) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'platform_ai.change');
begin
  if v_role <> 'platform_owner' then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  return v_role;
end
$$;

create function staff_view.platform_ai_connections(p_staff uuid)
returns table (role text, provider text, label text, key_last4 text, status text, base_url text, tested_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform platform.require_platform_owner(p_staff);
  return query
    select c.role, c.provider, c.label, c.key_last4, c.status, c.base_url, c.tested_at
    from platform.ai_connection c order by c.role desc;
end
$$;

create function staff_view.save_platform_ai_connection(
  p_staff uuid, p_id uuid, p_role text, p_provider text, p_label text, p_key_last4 text, p_base_url text,
  p_ciphertext bytea, p_iv bytea, p_wrapped_dek bytea, p_kek_version integer, p_request uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := platform.require_platform_owner(p_staff);
  v_old text;
begin
  -- Two saves at the same time: one after the other, the last one stays.
  perform pg_advisory_xact_lock(hashtext('platform-ai:' || p_role));
  delete from platform.ai_connection c where c.role = p_role returning c.provider into v_old;
  insert into platform.ai_connection (id, role, provider, label, key_last4, base_url, ciphertext, iv, wrapped_dek,
                                      kek_version, updated_by_staff_id)
  values (p_id, p_role, p_provider, p_label, p_key_last4, p_base_url, p_ciphertext, p_iv, p_wrapped_dek, p_kek_version,
          p_staff);
  insert into platform.staff_audit (actor_staff_id, actor_role, action, before, after, request_id)
  values (p_staff, v_role, 'platform_ai.change',
          case when v_old is not null then jsonb_build_object('role', p_role, 'provider', v_old) end,
          jsonb_build_object('role', p_role, 'provider', p_provider), p_request);
end
$$;

-- False: there was none.
create function staff_view.remove_platform_ai_connection(p_staff uuid, p_role text, p_request uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := platform.require_platform_owner(p_staff);
  v_old text;
begin
  delete from platform.ai_connection c where c.role = p_role returning c.provider into v_old;
  if v_old is null then return false; end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, before, request_id)
  values (p_staff, v_role, 'platform_ai.change', jsonb_build_object('role', p_role, 'provider', v_old), p_request);
  return true;
end
$$;

create function staff_view.platform_ai_secret(p_staff uuid, p_role text)
returns table (id uuid, provider text, base_url text, ciphertext bytea, iv bytea, wrapped_dek bytea, kek_version integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  return query
    select c.id, c.provider, c.base_url, c.ciphertext, c.iv, c.wrapped_dek, c.kek_version
    from platform.ai_connection c where c.role = p_role;
end
$$;

-- The result of a call or a test. By id: a key that was replaced meanwhile keeps its own state.
create function staff_view.set_platform_ai_status(p_staff uuid, p_id uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  update platform.ai_connection c
    set status = p_status, tested_at = case when p_status = 'active' then now() else c.tested_at end
    where c.id = p_id;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. The dashboard (RULE-141). Counts only. One group per call, so that each has its own time limit and one that fails
--    does not take the others with it (EC-265); the permission of the group is checked here again (EC-264).
--    An unknown time zone means UTC; the answer says which one was used.
-- -----------------------------------------------------------------------------------------------------
create index message_agent_created_idx on public.message (created_at) where author_type = 'agent';

create function staff_view.platform_totals(p_staff uuid, p_group text, p_time_zone text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, case p_group when 'accounts' then 'accounts.view'
                                                                when 'answers' then 'usage.view'
                                                                when 'failures' then 'errors.view'
                                                                when 'attention' then 'accounts.view'
                                                                else 'unknown' end);
  v_zone text := p_time_zone;
  v_today date;
  v_from timestamptz;      -- start of today in the time zone
  v_result jsonb;
begin
  begin
    v_today := (now() at time zone v_zone)::date;
  exception when invalid_parameter_value then
    v_zone := 'UTC';
    v_today := (now() at time zone v_zone)::date;
  end;
  v_from := v_today::timestamp at time zone v_zone;

  if p_group = 'accounts' then
    select jsonb_build_object(
      'users', (select count(*) from identity.login l where l.state = 'active'),
      'newUsersToday', (select count(*) from identity.login l where l.state = 'active' and l.created_at >= v_from),
      'activePersonal', (select count(*) from public.account a where a.state = 'active' and a.type = 'individual'),
      'activeTeams', (select count(*) from public.account a where a.state = 'active' and a.type = 'organization'),
      'runningTrials', t.running,
      'trialsEndingSoon', t.ending,
      'newUsersByDay', (
        select jsonb_agg(jsonb_build_object('day', v_today - d.back, 'count', coalesce(n.users, 0)) order by d.back desc)
        from generate_series(0, 13) as d(back)
        left join (
          select (l.created_at at time zone v_zone)::date as day, count(*) as users from identity.login l
          where l.state = 'active' and l.created_at >= (v_today - 13)::timestamp at time zone v_zone
          group by 1) n on n.day = v_today - d.back))
    into v_result
    from (select count(*) as running, count(*) filter (where s.ends_at <= now() + interval '7 days') as ending
          from public.account_subscription s join public.account a on a.id = s.account_id
          where a.state = 'active' and s.status = 'trial' and s.ends_at > now()) t;

  elsif p_group = 'answers' then
    -- Only the built-in agents have a name here, as their code (the server knows the names): an agent of a customer is
    -- the customer's content (EC-266). The catalogue takes their place with the Agents page.
    with answers as (
      select m.agent_id, count(*) as n, count(*) filter (where m.created_at >= v_from) as today
      from public.message m
      where m.author_type = 'agent' and m.status in ('complete', 'incomplete', 'stopped')
        and m.created_at > least(v_from, now() - interval '30 days')
      group by m.agent_id
    ), by_agent as (
      select case when a.is_builtin then a.slug end as slug, sum(x.n) as n, sum(x.today) as today
      from answers x left join public.agent a on a.id = x.agent_id
      group by 1
    )
    select jsonb_build_object(
      'today', coalesce((select sum(b.today) from by_agent b), 0),
      'last30Days', coalesce((select sum(b.n) from by_agent b), 0),
      'agents', coalesce((select jsonb_agg(jsonb_build_object('slug', b.slug, 'count', b.n) order by b.n desc, b.slug)
                          from by_agent b where b.slug is not null), '[]'::jsonb))
    into v_result;

  elsif p_group = 'failures' then
    select jsonb_build_object('failedAnswers24h', count(*)) into v_result
    from public.message m
    where m.author_type = 'agent' and m.status = 'failed' and m.created_at > now() - interval '24 hours';

  else
    -- What needs somebody, only for those who can do something about it.
    select jsonb_build_object(
      'accountsWaiting', case when v_role = 'platform_owner' or exists (
          select 1 from platform.staff s where s.id = p_staff and 'accounts.state' = any (s.permissions))
        then (select count(*) from public.account a where a.state = 'read_only' and a.activated_at is null) else 0 end,
      'trialsEnding', (
        select count(*) from public.account_subscription s join public.account a on a.id = s.account_id
        where a.state = 'active' and s.status = 'trial' and s.ends_at > now() and s.ends_at <= now() + interval '7 days'),
      'platformAiNotWorking', case when v_role = 'platform_owner'
        then (select count(*) from platform.ai_connection c where c.status <> 'active') else 0 end,
      'noDefaultTrialPlan', case when v_role = 'platform_owner' and not exists (
          select 1 from platform.plan p
          where p.account_type = 'individual' and p.is_default_trial and p.archived_at is null) then 1 else 0 end)
    into v_result;
  end if;
  return v_result || jsonb_build_object('timeZone', v_zone);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. How customers' connections are doing (RULE-142, RULE-116): no account, no key, no last 4 characters. An account counts
--    once per provider: working when one of its connections with that provider works.
-- -----------------------------------------------------------------------------------------------------
create function staff_view.ai_connection_totals(p_staff uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'accounts.view');
  return (
    with per_account as (
      select c.provider, c.account_id, bool_or(c.status = 'active') as works,
             bool_or(c.status = 'out_of_credit') as no_credit
      from public.ai_connection c join public.account a on a.id = c.account_id
      where a.state <> 'deleting'
      group by c.provider, c.account_id
    ), per_provider as (
      select p.provider, count(*) as accounts, count(*) filter (where p.works) as working,
             count(*) filter (where not p.works and p.no_credit) as out_of_credit,
             count(*) filter (where not p.works and not p.no_credit) as invalid
      from per_account p group by p.provider
    )
    select jsonb_build_object(
      'accountsWithoutConnection', (
        select count(*) from public.account a
        where a.state <> 'deleting' and not exists (select 1 from public.ai_connection c where c.account_id = a.id)),
      'providers', coalesce((
        select jsonb_agg(jsonb_build_object('provider', p.provider, 'accounts', p.accounts, 'working', p.working,
                                            'invalid', p.invalid, 'outOfCredit', p.out_of_credit)
                         order by p.accounts desc, p.provider)
        from per_provider p), '[]'::jsonb)));
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. Grants: PostgreSQL lets everybody execute a new function, so take that away first
-- -----------------------------------------------------------------------------------------------------
revoke all on platform.ai_connection from public, anon, authenticated;
revoke execute on function platform.require_platform_owner(uuid),
  staff_view.platform_ai_connections(uuid),
  staff_view.save_platform_ai_connection(uuid, uuid, text, text, text, text, text, bytea, bytea, bytea, integer, uuid),
  staff_view.remove_platform_ai_connection(uuid, text, uuid), staff_view.platform_ai_secret(uuid, text),
  staff_view.set_platform_ai_status(uuid, uuid, text), staff_view.platform_totals(uuid, text, text),
  staff_view.ai_connection_totals(uuid) from public, anon, authenticated;
grant execute on function staff_view.platform_ai_connections(uuid),
  staff_view.save_platform_ai_connection(uuid, uuid, text, text, text, text, text, bytea, bytea, bytea, integer, uuid),
  staff_view.remove_platform_ai_connection(uuid, text, uuid), staff_view.platform_ai_secret(uuid, text),
  staff_view.set_platform_ai_status(uuid, uuid, text), staff_view.platform_totals(uuid, text, text),
  staff_view.ai_connection_totals(uuid) to msq_staff;
