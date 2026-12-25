-- CR-026, build 1 (RULE-157, RULE-114; ADR-040 §9, ADR-029 §3). The owner of a team divides the limits of its plan.
--   1. An organization plan has the totals of the team. The member plans of 20270103000000 go: `plan.member_plan_id`,
--      `account_place.member_plan_id`, the plans of the type `member` and their functions. No customer data is deleted.
--   2. Each place has a part of the searches and of the tasks: equal, or set by the owner. Together never above the total.
--   3. The checks of tasks: the part of the person and the total of the team.
--   4. Staff: plans without a member plan; the places are read only.
--   5. An agent for all members or for chosen members.

-- -----------------------------------------------------------------------------------------------------
-- 1. Totals of the team instead of member plans
-- -----------------------------------------------------------------------------------------------------
-- Nobody loses anything: the total of a plan is its member plan times its places. (The check comes back below, as it was: the
-- archived plan of the first day does not follow it.)
alter table platform.plan drop constraint plan_trial_personal;
update platform.plan p
  set active_task_limit = m.active_task_limit * p.seat_limit,
      platform_search_monthly_limit = m.platform_search_monthly_limit * p.seat_limit
  from platform.plan m where m.id = p.member_plan_id;
-- An organization that has more or better places than its plan keeps the sum of them as its own limit.
insert into public.account_limit as l (account_id, active_task_limit, platform_search_monthly_limit)
  select o.account_id, nullif(sum(m.active_task_limit)::int, p.active_task_limit),
         nullif(sum(m.platform_search_monthly_limit)::int, p.platform_search_monthly_limit)
  from public.account_place o
  join platform.plan m on m.id = o.member_plan_id
  cross join lateral app.account_subscription_now(o.account_id) s
  join platform.plan p on p.id = s.plan_id
  where o.closed_at is null
  group by o.account_id, p.id
  on conflict (account_id) do update
    set active_task_limit = excluded.active_task_limit,
        platform_search_monthly_limit = excluded.platform_search_monthly_limit;

drop trigger plan_check_member_plan on platform.plan;
drop trigger plan_places on platform.plan;
drop trigger account_limit_places on public.account_limit;
drop view staff_view.plan_list;
drop function platform.check_member_plan(), app.set_invitation_member_plan(uuid, uuid, timestamptz),
  app.set_place_token_limit(uuid, bigint), app.current_account_places(timestamptz), app.places_of(uuid, timestamptz),
  app.change_usual_member_plan(uuid, uuid, uuid), app.free_place(uuid, timestamptz, uuid), app.default_member_plan(uuid),
  staff_view.set_account_places(uuid, uuid, jsonb, text, uuid), staff_view.account_places(uuid, uuid);

alter table public.account_place
  drop column member_plan_id,
  add column search_part integer check (search_part >= 0),      -- null = an equal part
  add column task_part   integer check (task_part >= 0);
alter table platform.plan
  drop constraint plan_member_plan,
  drop constraint plan_member_kind,
  drop constraint plan_offered,
  drop constraint plan_account_type_check,
  drop column member_plan_id;
delete from platform.plan p where p.account_type = 'member';
alter table platform.plan
  add constraint plan_account_type_check check (account_type in ('individual', 'organization')),
  add constraint plan_offered check (not is_offered or (kind = 'paid' and archived_at is null)),
  add constraint plan_trial_personal check (kind <> 'trial' or account_type = 'individual') not valid;

-- The owner hears that the parts are equal again (EC-310); the step `part_resets` sends it and empties this.
alter table public.account add column parts_reset_at timestamptz;
create index account_parts_reset_idx on public.account (parts_reset_at) where parts_reset_at is not null;

create or replace function app.account_entitlements(p_account uuid)
returns table (seat_limit integer, enabled_agent_limit integer, invitations_per_day integer, storage_quota_bytes bigint,
               active_task_limit integer, platform_search_monthly_limit integer)
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then 1 else coalesce(l.seat_limit, p.seat_limit, 1) end,
         coalesce(l.enabled_agent_limit, p.enabled_agent_limit, 10),
         case when a.type = 'individual' then 0 else coalesce(l.invitations_per_day, p.invitations_per_day, 0) end,
         coalesce(l.storage_quota_bytes, p.storage_quota_bytes, 0),
         coalesce(l.active_task_limit, p.active_task_limit, 0),
         coalesce(l.platform_search_monthly_limit, p.platform_search_monthly_limit, 0)
  from public.account a
  left join public.account_limit l on l.account_id = a.id
  left join platform.plan p on p.id = coalesce(
    (select s.plan_id from app.account_subscription_now(a.id) s),
    (select d.id from platform.plan d where d.account_type = a.type and d.is_default_trial and d.archived_at is null))
  where a.id = p_account
$$;

-- -----------------------------------------------------------------------------------------------------
-- 2. Parts of the places
-- -----------------------------------------------------------------------------------------------------
-- The one place that works out the parts: the total minus the parts set by hand, divided by the other places. What does not
-- divide evenly goes to the oldest places, one each.
create function app.place_parts(p_account uuid) returns table (place_id uuid, search_part integer, task_part integer)
language sql stable security definer set search_path = ''
as $$
  with o as (
    select l.id, l.search_part, l.task_part,
           -- An uneven rest goes to people first, not to a free place.
           row_number() over (partition by l.search_part is null order by (l.user_id is null), l.created_at, l.id) as search_row,
           row_number() over (partition by l.task_part is null order by (l.user_id is null), l.created_at, l.id) as task_row
    from public.account_place l where l.account_id = p_account and l.closed_at is null
  ), rest as (
    select greatest(e.platform_search_monthly_limit - coalesce(sum(o.search_part), 0), 0) as searches,
           nullif(count(*) filter (where o.search_part is null), 0) as search_places,
           greatest(e.active_task_limit - coalesce(sum(o.task_part), 0), 0) as tasks,
           nullif(count(*) filter (where o.task_part is null), 0) as task_places
    from o cross join app.account_entitlements(p_account) e
    group by e.platform_search_monthly_limit, e.active_task_limit
  )
  select o.id,
         coalesce(o.search_part, r.searches / r.search_places + (o.search_row <= r.searches % r.search_places)::int)::int,
         coalesce(o.task_part, r.tasks / r.task_places + (o.task_row <= r.tasks % r.task_places)::int)::int
  from o cross join rest r
$$;

-- A place without a person and without an open invitation; first one that has something to use, then the one with the least use.
create function app.free_place(p_account uuid, p_now timestamptz) returns uuid
language sql stable security definer set search_path = ''
as $$
  select l.id from public.account_place l
  left join public.account_place_usage u on u.place_id = l.id and u.period_start = app.month_start(p_now)
  where l.account_id = p_account and l.closed_at is null and l.user_id is null
    and (l.invitation_id is null or not app.invitation_open(l.invitation_id, p_now))
  order by (coalesce(l.search_part, 1) = 0)::int + (coalesce(l.task_part, 1) = 0)::int, coalesce(u.tokens, 0), l.created_at, l.id
  limit 1
$$;

create or replace function app.open_place(p_account uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.account_place l
    set closed_at = null, token_limit = null, search_part = null, task_part = null, invitation_id = null
    where l.id = (select c.id from public.account_place c where c.account_id = p_account and c.closed_at is not null
                  order by c.closed_at desc, c.id limit 1)
    returning l.id into v_id;
  if v_id is null then
    insert into public.account_place (account_id) values (p_account) returning id into v_id;
  end if;
  return v_id;
end
$$;

-- EC-310: parts set by hand that are together more than a smaller total become equal again; the owner is told.
create function app.fit_parts(p_account uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_searches boolean;
  v_tasks boolean;
begin
  perform pg_advisory_xact_lock(hashtext('seats:' || p_account::text));
  if not app.subscription_live(p_account) then return; end if;
  select sum(l.search_part) > e.platform_search_monthly_limit, sum(l.task_part) > e.active_task_limit into v_searches, v_tasks
    from public.account_place l cross join app.account_entitlements(p_account) e
    where l.account_id = p_account and l.closed_at is null
    group by e.platform_search_monthly_limit, e.active_task_limit;
  if v_searches or v_tasks then
    update public.account_place l
      set search_part = case when v_searches then null else l.search_part end,
          task_part = case when v_tasks then null else l.task_part end
      where l.account_id = p_account and l.closed_at is null;
    update public.account a set parts_reset_at = clock_timestamp() where a.id = p_account;
  end if;
end
$$;

create or replace function app.membership_place() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if new.account_type <> 'organization' then return null; end if;
  if new.state = 'active' and (tg_op = 'INSERT' or old.state <> 'active' or old.account_type <> new.account_type) then
    perform pg_advisory_xact_lock(hashtext('seats:' || new.account_id::text));
    select l.id into v_id from public.account_place l join public.invitation i on i.id = l.invitation_id
      where l.account_id = new.account_id and l.closed_at is null and l.user_id is null and i.accepted_user_id = new.user_id
      order by i.accepted_at desc limit 1;
    v_id := coalesce(v_id, app.free_place(new.account_id, new.joined_at), app.open_place(new.account_id));
    update public.account_place l set user_id = new.user_id, invitation_id = null where l.id = v_id;
  elsif new.state <> 'active' and tg_op = 'UPDATE' and old.state = 'active' then
    perform pg_advisory_xact_lock(hashtext('seats:' || new.account_id::text));
    update public.account_place l set user_id = null
      where l.account_id = new.account_id and l.user_id = new.user_id and l.closed_at is null;
    delete from public.agent_member m where m.account_id = new.account_id and m.user_id = new.user_id;
    perform app.fit_places(new.account_id);
  end if;
  return null;
end
$$;

create or replace function app.subscription_places() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status not in ('trial', 'active') then return null; end if;
  perform app.fit_places(new.account_id);
  perform app.fit_parts(new.account_id);
  return null;
end
$$;

create or replace function app.account_limit_places() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.fit_places(new.account_id);
  perform app.fit_parts(new.account_id);
  return null;
end
$$;
create trigger account_limit_places
  after insert or update of seat_limit, active_task_limit, platform_search_monthly_limit on public.account_limit
  for each row execute function app.account_limit_places();

create or replace function app.plan_places() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid;
begin
  for v_account in select s.account_id from public.account_subscription s
      where s.plan_id = new.id and s.status in ('trial', 'active') order by s.account_id loop
    perform app.fit_places(v_account);
    perform app.fit_parts(v_account);
  end loop;
  return null;
end
$$;
create trigger plan_places after update of seat_limit, active_task_limit, platform_search_monthly_limit on platform.plan
  for each row when (new.account_type = 'organization'
                     and (old.seat_limit, old.active_task_limit, old.platform_search_monthly_limit)
                         is distinct from (new.seat_limit, new.active_task_limit, new.platform_search_monthly_limit))
  execute function app.plan_places();

-- The places of an organization with their parts and the use of this month. Numbers only.
create function app.places_of(p_account uuid, p_now timestamptz)
returns table (id uuid, state text, user_id uuid, invitation_id uuid, token_limit bigint, search_part integer, task_part integer,
               search_by_hand boolean, task_by_hand boolean, tokens bigint, platform_searches integer, active_tasks integer)
language sql stable security definer set search_path = ''
as $$
  select l.id, case when l.user_id is not null then 'member' when i.open then 'invited' else 'free' end,
         l.user_id, case when i.open then l.invitation_id end, l.token_limit, p.search_part, p.task_part,
         l.search_part is not null, l.task_part is not null, coalesce(u.tokens, 0), coalesce(u.platform_searches, 0),
         (select count(*)::int from public.scheduled_task t
            where t.account_id = l.account_id and t.owner_user_id = l.user_id and t.status = 'active')
  from public.account_place l
  join app.place_parts(p_account) p on p.place_id = l.id
  cross join lateral (select l.invitation_id is not null and app.invitation_open(l.invitation_id, p_now) as open) i
  left join public.account_place_usage u on u.place_id = l.id and u.period_start = app.month_start(p_now)
  where l.account_id = p_account and l.closed_at is null
  order by (l.user_id is null), (not i.open), l.created_at, l.id
$$;

-- What the team has, and what it has used together, also on places that are closed or were given to another person (EC-309).
create function app.team_totals(p_account uuid, p_now timestamptz)
returns table (search_limit integer, task_limit integer, searches integer, active_tasks integer)
language sql stable security definer set search_path = ''
as $$
  select e.platform_search_monthly_limit, e.active_task_limit,
         (select coalesce(sum(u.platform_searches), 0)::int from public.account_place_usage u
            where u.account_id = p_account and u.period_start = app.month_start(p_now)),
         (select count(*)::int from public.scheduled_task t where t.account_id = p_account and t.status = 'active')
  from app.account_entitlements(p_account) e
$$;

-- API-230: the owner and the admins see every place and the totals, a member only the own place.
create function app.current_account_places(p_now timestamptz)
returns table (id uuid, state text, user_id uuid, invitation_id uuid, token_limit bigint, search_part integer, task_part integer,
               search_by_hand boolean, task_by_hand boolean, tokens bigint, platform_searches integer, active_tasks integer)
language sql stable security definer set search_path = ''
as $$
  select l.* from app.places_of((select app.current_account()), p_now) l
  where (select app.current_member_role()) in ('owner', 'admin') or l.user_id = (select app.current_user_id())
$$;
create function app.current_team_totals(p_now timestamptz)
returns table (search_limit integer, task_limit integer, searches integer, active_tasks integer)
language sql stable security definer set search_path = ''
as $$
  select t.* from app.team_totals((select app.current_account()), p_now) t
  where (select app.current_member_role()) in ('owner', 'admin')
$$;

/**
 * API-231 (RULE-157): the owner sets parts and the token limit of one place; a key that is missing stays, null = an equal part
 * or no token limit. The lock of the places makes the second of two changes see the first. Answers null, or which part is too
 * big and how much is left for this place (EC-307); then nothing is changed.
 */
create function app.set_place_limits(p_place uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v record;
begin
  if (select app.current_member_role()) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('seats:' || v_account::text));
  if not exists (select 1 from public.account_place l where l.id = p_place and l.account_id = v_account and l.closed_at is null) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  select e.platform_search_monthly_limit - coalesce(sum(l.search_part), 0) as searches,
         e.active_task_limit - coalesce(sum(l.task_part), 0) as tasks into v
    from app.account_entitlements(v_account) e
    left join public.account_place l on l.account_id = v_account and l.closed_at is null and l.id <> p_place
    group by e.platform_search_monthly_limit, e.active_task_limit;
  if (p_values ->> 'searchPart')::int > v.searches then
    return jsonb_build_object('field', 'searchPart', 'left', v.searches);
  elsif (p_values ->> 'taskPart')::int > v.tasks then
    return jsonb_build_object('field', 'taskPart', 'left', v.tasks);
  end if;
  update public.account_place l
    set token_limit = case when p_values ? 'tokenLimit' then (p_values ->> 'tokenLimit')::bigint else l.token_limit end,
        search_part = case when p_values ? 'searchPart' then (p_values ->> 'searchPart')::int else l.search_part end,
        task_part = case when p_values ? 'taskPart' then (p_values ->> 'taskPart')::int else l.task_part end
    where l.id = p_place;
  return null;
exception when check_violation then
  raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-157';
end
$$;

-- In an organization AI tokens are limited only by its owner, for a member.
create or replace function app.current_token_use(p_now timestamptz) returns table (token_limit bigint, used bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
  v_type text;
  v_limit bigint;
begin
  select a.type into v_type from public.account a where a.id = v_account;
  if v_type = 'organization' then
    return query
      select l.token_limit, coalesce(u.tokens, 0) from public.account_place l
      left join public.account_place_usage u on u.place_id = l.id and u.period_start = app.month_start(p_now)
      where l.account_id = v_account and l.user_id = (select app.current_user_id()) and l.closed_at is null;
  elsif v_type = 'individual' then
    select p.monthly_token_limit into v_limit from app.account_subscription_now(v_account) s
      join platform.plan p on p.id = s.plan_id;
    return query select v_limit, case when v_limit is null then 0 else
      (select coalesce(sum(g.tokens_in::bigint + g.tokens_out), 0)::bigint from public.ai_usage g
        where g.account_id = v_account and g.created_at >= app.month_start(p_now)::timestamp at time zone 'UTC') end;
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. Tasks: the part of the person, and all together the total of the team (EC-309)
-- -----------------------------------------------------------------------------------------------------
create or replace function app.active_task_limit(p_account uuid, p_user uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then (select e.active_task_limit from app.account_entitlements(a.id) e)
    else coalesce((select p.task_part from public.account_place l join app.place_parts(a.id) p on p.place_id = l.id
                   where l.account_id = a.id and l.user_id = p_user and l.closed_at is null), 0) end
  from public.account a where a.id = p_account
$$;

-- For the answer to a person whose own part has room: the team has used all of its tasks. Numbers of nobody else.
create function app.current_team_tasks_used() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.account a cross join app.team_totals(a.id, now()) t
                 where a.id = (select app.current_account()) and a.type = 'organization' and t.active_tasks >= t.task_limit)
$$;

create or replace function app.check_active_task_limit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_team boolean := exists (select 1 from public.account a where a.id = new.account_id and a.type = 'organization');
begin
  -- One after the other, so two people cannot both take the last task of the team.
  perform pg_advisory_xact_lock(hashtext('tasks:' || new.account_id::text));
  if (select count(*) from public.scheduled_task t
        where t.account_id = new.account_id and t.status = 'active' and (not v_team or t.owner_user_id = new.owner_user_id))
     > app.active_task_limit(new.account_id, new.owner_user_id)
     or v_team and (select t.active_tasks > t.task_limit from app.team_totals(new.account_id, now()) t) then
    raise exception using errcode = 'check_violation', message = 'TASK_LIMIT_REACHED', hint = 'RULE-026';
  end if;
  return null;
end
$$;

-- The member plan of an invitation is gone: it takes any free place (API-153).
create or replace function app.create_invitation(p_email text, p_role text, p_token_hash text, p_now timestamptz,
                                                 p_replaces uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v_email text := lower(btrim(p_email));
  v_role text := p_role;
  v_seats integer;
  v_place uuid;
  v_id uuid;
begin
  if not app.account_writable(v_account) then
    raise exception 'ACCOUNT_READ_ONLY' using errcode = 'P0001';   -- RULE-132: no invitations before activation
  end if;
  -- EC-189: one invitation of an account at a time, until commit (transaction level, SEC-071).
  perform pg_advisory_xact_lock(hashtext('seats:' || v_account::text));

  if p_replaces is not null then
    update public.invitation i set superseded_at = p_now
      where i.id = p_replaces and i.account_id = v_account
        and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null
      returning i.email_norm, i.role into v_email, v_role;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    -- The same place, unless it was given away after the old link had expired.
    select l.id into v_place from public.account_place l where l.invitation_id = p_replaces and l.closed_at is null;
  else
    -- An expired invitation is not open any more: a new one takes its place.
    update public.invitation i set superseded_at = p_now
      where i.account_id = v_account and i.email_norm = v_email and i.expires_at <= p_now
        and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null;
    if exists (select 1 from public.invitation i where i.account_id = v_account and i.email_norm = v_email
                 and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null) then
      raise exception 'INVITATION_PENDING' using errcode = 'P0001';
    end if;
  end if;

  if exists (select 1 from public.membership m join identity.login l on l.user_id = m.user_id
             where m.account_id = v_account and m.state = 'active' and l.email_norm = v_email) then
    raise exception 'ALREADY_MEMBER' using errcode = 'P0001';
  end if;
  select s.members + s.open_invitations into v_seats from app.current_account_seats(p_now) s;
  if v_seats >= app.account_seat_limit(v_account) then
    raise exception 'SEAT_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  -- ADR-040 §1: per UTC day; every link sent counts, also one sent again (API-154).
  if (select count(*) from public.invitation i where i.account_id = v_account
        and i.created_at >= date_trunc('day', p_now at time zone 'UTC') at time zone 'UTC')
     >= app.account_daily_invitations(v_account) then
    raise exception 'INVITATION_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  insert into public.invitation (account_id, email_norm, role, token_hash, invited_by, created_at, expires_at)
  values (v_account, v_email, v_role, p_token_hash, (select app.current_user_id()), p_now,
          p_now + interval '72 hours')
  returning id into v_id;
  v_place := coalesce(v_place, app.free_place(v_account, p_now), app.open_place(v_account));
  update public.account_place l set invitation_id = v_id where l.id = v_place;
  return v_id;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. Staff
-- -----------------------------------------------------------------------------------------------------
create view staff_view.plan_list with (security_barrier = true) as
  select p.id, p.code, p.name_en, p.name_ar, p.kind, p.account_type, p.trial_days, p.is_default_trial, p.seat_limit,
         p.enabled_agent_limit, p.invitations_per_day, p.storage_quota_bytes, p.active_task_limit,
         p.platform_search_monthly_limit, p.archived_at, p.created_at, p.updated_at,
         (select count(*)::int from public.account_subscription s where s.plan_id = p.id
            and s.status in ('trial', 'active') and (s.ends_at is null or s.ends_at > now())) as account_count,
         p.all_agents,
         (select coalesce(array_agg(l.catalogue_agent_id order by l.position), '{}'::uuid[]) from platform.plan_agent l
            where l.plan_id = p.id) as agent_ids,
         p.monthly_token_limit, p.is_offered
  from platform.plan p;

create or replace function staff_view.save_plan(p_staff uuid, p_plan uuid, p_values jsonb, p_reason text, p_request uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text := platform.require_platform_owner(p_staff);
  v_before jsonb;
  v platform.plan;
  v_agents uuid[];
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('platform-plan'));
  if p_plan is null then
    if exists (select 1 from platform.plan p where p.code = p_values ->> 'code') then
      raise exception 'CONFLICT' using errcode = 'P0001';
    end if;
    v.id := gen_random_uuid();
    v.code := p_values ->> 'code';
    v.kind := p_values ->> 'kind';
    v.account_type := p_values ->> 'account_type';
    v.is_default_trial := false;
    v.all_agents := false;
    v.is_offered := false;
    v.created_at := now();
    v.updated_at := now();
  else
    select * into v from platform.plan p where p.id = p_plan for update;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    v_before := platform.plan_json(p_plan);
    -- An account type never loses its default trial by this: another plan takes over first.
    if v.is_default_trial and ((p_values ->> 'archived')::boolean or not (p_values ->> 'is_default_trial')::boolean) then
      raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-132';
    end if;
  end if;
  v.name_en := coalesce(p_values ->> 'name_en', v.name_en);
  v.name_ar := coalesce(p_values ->> 'name_ar', v.name_ar);
  v.trial_days := coalesce((p_values ->> 'trial_days')::int, v.trial_days);
  v.seat_limit := coalesce((p_values ->> 'seat_limit')::int, v.seat_limit);
  v.enabled_agent_limit := coalesce((p_values ->> 'enabled_agent_limit')::int, v.enabled_agent_limit);
  v.invitations_per_day := coalesce((p_values ->> 'invitations_per_day')::int, v.invitations_per_day);
  v.storage_quota_bytes := coalesce((p_values ->> 'storage_quota_bytes')::bigint, v.storage_quota_bytes);
  v.active_task_limit := coalesce((p_values ->> 'active_task_limit')::int, v.active_task_limit);
  v.platform_search_monthly_limit :=
    coalesce((p_values ->> 'platform_search_monthly_limit')::int, v.platform_search_monthly_limit);
  v.is_default_trial := coalesce((p_values ->> 'is_default_trial')::boolean, v.is_default_trial);
  v.all_agents := coalesce((p_values ->> 'all_agents')::boolean, v.all_agents);
  v.is_offered := coalesce((p_values ->> 'is_offered')::boolean, v.is_offered);
  if p_values ? 'monthly_token_limit' then v.monthly_token_limit := (p_values ->> 'monthly_token_limit')::bigint; end if;
  if (p_values ->> 'archived') is not null then
    v.archived_at := case when (p_values ->> 'archived')::boolean then coalesce(v.archived_at, now()) end;
  end if;
  if v.archived_at is not null then v.is_offered := false; end if;
  if v.is_default_trial and v.archived_at is null then
    update platform.plan p set is_default_trial = false
      where p.account_type = v.account_type and p.is_default_trial and p.archived_at is null and p.id <> v.id;
  end if;
  if p_plan is null then
    insert into platform.plan select v.*;
  else
    update platform.plan p
      set name_en = v.name_en, name_ar = v.name_ar, trial_days = v.trial_days, seat_limit = v.seat_limit,
          enabled_agent_limit = v.enabled_agent_limit, invitations_per_day = v.invitations_per_day,
          storage_quota_bytes = v.storage_quota_bytes, active_task_limit = v.active_task_limit,
          platform_search_monthly_limit = v.platform_search_monthly_limit, is_default_trial = v.is_default_trial,
          all_agents = v.all_agents, archived_at = v.archived_at, monthly_token_limit = v.monthly_token_limit,
          is_offered = v.is_offered
      where p.id = p_plan;
  end if;
  if p_values ? 'agent_ids' then
    v_agents := array(select x::uuid from jsonb_array_elements_text(p_values -> 'agent_ids') as x);
    delete from platform.plan_agent l where l.plan_id = v.id;
    insert into platform.plan_agent (plan_id, catalogue_agent_id, position)
      select v.id, a.id, a.i::int from unnest(v_agents) with ordinality as a(id, i);
  end if;
  if v.archived_at is null and not v.all_agents
     and not exists (select 1 from platform.plan_agent l where l.plan_id = v.id) then       -- EC-277
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-145';
  end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, item_ids, before, after, reason, request_id)
  values (p_staff, v_role, case when p_plan is null then 'plan.create' else 'plan.change' end, array[v.id], v_before,
          platform.plan_json(v.id), btrim(p_reason), p_request);
  return v.id;
exception when check_violation or not_null_violation or foreign_key_violation then
  raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
end
$$;

-- The places of one account for its page in the portal, read only (API-232 is withdrawn). The address only for staff who may
-- see members.
create function staff_view.account_places(p_staff uuid, p_account uuid)
returns table (id uuid, state text, user_id uuid, invitation_id uuid, token_limit bigint, search_part integer, task_part integer,
               search_by_hand boolean, task_by_hand boolean, tokens bigint, platform_searches integer, active_tasks integer,
               email text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform staff_view.require_staff(p_staff, 'accounts.limits');
  return query
    select l.*, case when exists (select 1 from platform.staff s where s.id = p_staff
                                    and (s.role = 'platform_owner' or 'members.view' = any (s.permissions)))
                     then (select u.email from public.app_user u where u.id = l.user_id) end
    from app.places_of(p_account, now()) l;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. An agent for all members or for chosen members (API-161, API-162; RULE-114, ADR-029 §3)
-- -----------------------------------------------------------------------------------------------------
alter table public.agent add column availability text not null default 'all' check (availability in ('all', 'chosen'));
create table public.agent_member (
  account_id  uuid not null,
  agent_id    uuid not null,
  user_id     uuid not null,
  created_at  timestamptz not null default now(),
  primary key (agent_id, user_id),
  foreign key (agent_id, account_id) references public.agent (id, account_id) on delete cascade,
  foreign key (account_id, user_id) references public.membership (account_id, user_id) on delete cascade
);
create index agent_member_user_idx on public.agent_member (account_id, user_id);

-- May the person of the request use this agent of the open account? Every answer and every list asks here.
create function app.agent_available(p_agent uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.agent g where g.id = p_agent and g.account_id = (select app.current_account())
      and (g.availability = 'all' or exists (select 1 from public.agent_member m
             where m.agent_id = g.id and m.user_id = (select app.current_user_id()))))
$$;

create function app.agent_availability(p_agent uuid) returns table (mode text, member_ids uuid[])
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
begin
  return query select g.availability, array(select m.user_id from public.agent_member m where m.agent_id = g.id order by m.user_id)
    from public.agent g where g.id = p_agent and g.account_id = v_account and g.chosen_at is not null;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
end
$$;

-- The tracking tasks of members who lose the agent pause, as when it is switched off (RULE-068). Nothing is deleted.
create function app.set_agent_availability(p_agent uuid, p_mode text, p_members uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v_tasks uuid[];
begin
  perform 1 from public.agent g where g.id = p_agent and g.account_id = v_account and g.chosen_at is not null for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_mode = 'chosen' and exists (select 1 from unnest(p_members) as x (id) where not exists (
       select 1 from public.membership m where m.account_id = v_account and m.user_id = x.id and m.state = 'active')) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-114';
  end if;
  update public.agent g set availability = p_mode where g.id = p_agent;
  delete from public.agent_member m where m.agent_id = p_agent;
  if p_mode = 'all' then return; end if;
  insert into public.agent_member (account_id, agent_id, user_id)
    select distinct v_account, p_agent, x.id from unnest(p_members) as x (id);

  with paused as (
    update public.scheduled_task t set status = 'paused', paused_reason = 'agent_disabled'
      where t.account_id = v_account and t.agent_id = p_agent and t.status = 'active' and t.owner_user_id <> all (p_members)
      returning t.id)
  select array_agg(x.id) into v_tasks from paused x;
  update ops.job j set status = 'cancelled'
    where j.account_id = v_account and j.status = 'queued' and j.kind = 'scheduled_task.run'
      and (j.payload ->> 'taskId')::uuid = any (v_tasks);
end
$$;

-- The second wall: no instructions and no training knowledge for a person who may not use the agent.
create or replace function app.current_agent_instructions(p_agent uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select v.instructions from public.agent g
  join platform.catalogue_agent c on c.id = g.catalogue_agent_id
  join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id and v.version = c.current_version
  where g.id = p_agent and g.account_id = (select app.current_account()) and g.enabled and app.agent_available(g.id)
$$;
create or replace function app.search_agent_expertise(p_agent uuid, p_query text, p_limit integer) returns table (content text)
language sql stable security definer set search_path = ''
as $$
  select e.content
  from public.agent g
  join platform.catalogue_agent c on c.id = g.catalogue_agent_id and c.enabled
  cross join lateral platform.search_version_expertise(c.id, c.current_version, p_query, p_limit) e
  where g.id = p_agent and g.account_id = (select app.current_account()) and g.enabled and app.agent_available(g.id)
$$;

-- -----------------------------------------------------------------------------------------------------
-- Rights
-- -----------------------------------------------------------------------------------------------------
alter table public.agent_member enable row level security;
revoke all on public.agent_member from public, anon, authenticated;
create policy agent_member_require_aal2 on public.agent_member as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');

revoke all on staff_view.plan_list from public, anon, authenticated;
grant select on staff_view.plan_list to msq_staff;
revoke execute on function app.place_parts(uuid), app.free_place(uuid, timestamptz), app.fit_parts(uuid),
  app.places_of(uuid, timestamptz), app.team_totals(uuid, timestamptz), app.current_account_places(timestamptz),
  app.current_team_totals(timestamptz), app.set_place_limits(uuid, jsonb), app.current_team_tasks_used(),
  app.agent_available(uuid), app.agent_availability(uuid), app.set_agent_availability(uuid, text, uuid[]),
  staff_view.account_places(uuid, uuid) from public, anon, authenticated;
grant execute on function app.current_account_places(timestamptz), app.current_team_totals(timestamptz),
  app.set_place_limits(uuid, jsonb), app.current_team_tasks_used(), app.agent_available(uuid), app.agent_availability(uuid),
  app.set_agent_availability(uuid, text, uuid[]) to msq_app;
grant execute on function staff_view.account_places(uuid, uuid) to msq_staff;
