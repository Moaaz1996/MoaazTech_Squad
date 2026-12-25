-- CR-021, teams (RULE-138, RULE-139; ADR-040 §8). Additive: two tables, four columns and functions; six functions, one view,
-- two checks of `platform.plan` and one of `activity_log` are replaced; no table, column or customer data is dropped.
--   1. Member plans: the limits of one person in an organization.
--   2. Places: every member has one, with an own plan, own limits and an own count of the month.
--   3. One team per person.
--   4. Staff: a plan for an account (API-207), member plans of places (API-232).

-- A person can own one team. If somebody owns more today, the owner of the platform decides first.
do $$
begin
  if exists (select 1 from public.membership m where m.role = 'owner' and m.account_type = 'organization' and m.state = 'active'
             group by m.user_id having count(*) > 1) then
    raise exception 'Somebody owns more than one organization. Decide about these first (ADR-040 §8).';
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 1. Member plans
-- -----------------------------------------------------------------------------------------------------
alter table platform.plan
  add column member_plan_id uuid references platform.plan (id),
  add column monthly_token_limit bigint check (monthly_token_limit > 0),
  add column is_offered boolean not null default false,
  drop constraint plan_account_type_check,
  drop constraint plan_seats;
alter table platform.plan
  add constraint plan_account_type_check check (account_type in ('individual', 'organization', 'member')),
  add constraint plan_seats check (case account_type when 'organization' then seat_limit >= 2 else seat_limit = 1 end);

-- The numbers of the first member plan are a proposal; the platform owner changes them on the page Plans.
insert into platform.plan (code, name_en, name_ar, kind, account_type, seat_limit, enabled_agent_limit, invitations_per_day,
                           storage_quota_bytes, active_task_limit, platform_search_monthly_limit)
  values ('member-basic', 'Basic', 'أساسية', 'paid', 'member', 1, 1, 0, 0, 5, 300);
update platform.plan p set member_plan_id = (select m.id from platform.plan m where m.code = 'member-basic')
  where p.account_type = 'organization';

alter table platform.plan
  add constraint plan_member_plan check ((account_type = 'organization') = (member_plan_id is not null)),
  add constraint plan_member_kind check (account_type <> 'member' or kind = 'paid'),
  add constraint plan_token_limit check (monthly_token_limit is null or account_type <> 'organization'),
  add constraint plan_offered check (not is_offered or (kind = 'paid' and account_type <> 'member' and archived_at is null)),
  -- RULE-138: an organization is always paid. Not valid: the archived plan of the first day stays as it was.
  add constraint plan_trial_personal check (kind <> 'trial' or account_type = 'individual') not valid;
create index plan_member_plan_idx on platform.plan (member_plan_id) where member_plan_id is not null;

create function platform.check_member_plan() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from platform.plan p where p.id = new.member_plan_id and p.account_type = 'member') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-139';
  end if;
  return new;
end
$$;
create trigger plan_check_member_plan before insert or update of member_plan_id on platform.plan
  for each row when (new.member_plan_id is not null) execute function platform.check_member_plan();

-- -----------------------------------------------------------------------------------------------------
-- 2. Places
-- -----------------------------------------------------------------------------------------------------
create table public.account_place (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.account (id) on delete cascade,
  member_plan_id  uuid not null references platform.plan (id),
  user_id         uuid,                                                    -- null = nobody works on this place
  invitation_id   uuid references public.invitation (id) on delete set null, -- kept for this invitation while it is open
  token_limit     bigint check (token_limit > 0),                          -- set by the owner, not above the plan
  created_at      timestamptz not null default now(),
  closed_at       timestamptz,
  foreign key (account_id, user_id) references public.membership (account_id, user_id) on delete set null (user_id),
  constraint account_place_one_use check (user_id is null or (invitation_id is null and closed_at is null))
);
create unique index account_place_member_uk on public.account_place (account_id, user_id) where closed_at is null;
create unique index account_place_invitation_uk on public.account_place (invitation_id) where closed_at is null;
create index account_place_account_idx on public.account_place (account_id, created_at);
create index account_place_plan_idx on public.account_place (member_plan_id);

-- Counts of a calendar month (UTC). They belong to the place, so they stay when another person takes it (EC-258).
create table public.account_place_usage (
  place_id           uuid not null references public.account_place (id) on delete cascade,
  account_id         uuid not null references public.account (id) on delete cascade,
  period_start       date not null,
  tokens             bigint not null default 0 check (tokens >= 0),
  platform_searches  integer not null default 0 check (platform_searches >= 0),
  primary key (place_id, period_start)
);
create index account_place_usage_account_idx on public.account_place_usage (account_id);

-- The number of accounts on a plan; of a member plan the number of places.
create or replace view staff_view.plan_list with (security_barrier = true) as
  select p.id, p.code, p.name_en, p.name_ar, p.kind, p.account_type, p.trial_days, p.is_default_trial, p.seat_limit,
         p.enabled_agent_limit, p.invitations_per_day, p.storage_quota_bytes, p.active_task_limit,
         p.platform_search_monthly_limit, p.archived_at, p.created_at, p.updated_at,
         case when p.account_type = 'member'
              then (select count(*)::int from public.account_place l where l.member_plan_id = p.id and l.closed_at is null)
              else (select count(*)::int from public.account_subscription s where s.plan_id = p.id
                      and s.status in ('trial', 'active') and (s.ends_at is null or s.ends_at > now())) end as account_count,
         p.all_agents,
         (select coalesce(array_agg(l.catalogue_agent_id order by l.position), '{}'::uuid[]) from platform.plan_agent l
            where l.plan_id = p.id) as agent_ids,
         p.member_plan_id, p.monthly_token_limit, p.is_offered
  from platform.plan p;

create function app.month_start(p_now timestamptz) returns date
language sql immutable set search_path = ''
as $$ select date_trunc('month', p_now at time zone 'UTC')::date $$;

create function app.invitation_open(p_invitation uuid, p_now timestamptz) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.invitation i where i.id = p_invitation and i.expires_at > p_now
                   and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null)
$$;

-- The member plan that new places of an organization get.
create function app.default_member_plan(p_account uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select p.member_plan_id from app.account_subscription_now(p_account) s join platform.plan p on p.id = s.plan_id),
    (select p.id from platform.plan p where p.account_type = 'member' order by p.archived_at nulls first, p.created_at, p.id limit 1))
$$;

-- A place without a person and without an open invitation; first the usual plan, then the one with the least use.
create function app.free_place(p_account uuid, p_now timestamptz, p_plan uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select l.id from public.account_place l
  left join public.account_place_usage u on u.place_id = l.id and u.period_start = app.month_start(p_now)
  where l.account_id = p_account and l.closed_at is null and l.user_id is null
    and (l.invitation_id is null or not app.invitation_open(l.invitation_id, p_now))
    and (p_plan is null or l.member_plan_id = p_plan)
  order by (l.member_plan_id = app.default_member_plan(p_account)) desc, coalesce(u.tokens, 0), l.created_at, l.id
  limit 1
$$;

-- One more place. A closed one comes back first, with its count, so a smaller and a bigger plan never empty the count.
create function app.open_place(p_account uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan uuid := app.default_member_plan(p_account);
  v_id uuid;
begin
  update public.account_place l set closed_at = null, member_plan_id = v_plan, token_limit = null, invitation_id = null
    where l.id = (select c.id from public.account_place c where c.account_id = p_account and c.closed_at is not null
                  order by c.closed_at desc, c.id limit 1)
    returning l.id into v_id;
  if v_id is null then
    insert into public.account_place (account_id, member_plan_id) values (p_account, v_plan) returning id into v_id;
  end if;
  return v_id;
end
$$;

-- As many places as the plan has. Members and open invitations keep theirs when the plan becomes smaller (EC-217).
create function app.fit_places(p_account uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_limit integer;
  v_open integer;
begin
  perform pg_advisory_xact_lock(hashtext('seats:' || p_account::text));
  if not app.subscription_live(p_account)
     or not exists (select 1 from public.account a where a.id = p_account and a.type = 'organization') then
    return;                                               -- an ended plan closes nothing; the account is read-only
  end if;
  v_limit := app.account_seat_limit(p_account);
  select count(*) into v_open from public.account_place l where l.account_id = p_account and l.closed_at is null;
  for i in v_open + 1 .. v_limit loop
    perform app.open_place(p_account);
  end loop;
  update public.account_place l set closed_at = now(), invitation_id = null
    where l.id in (select f.id from public.account_place f
                   where f.account_id = p_account and f.closed_at is null and f.user_id is null
                     and (f.invitation_id is null or not app.invitation_open(f.invitation_id, now()))
                   order by f.created_at desc, f.id limit greatest(v_open - v_limit, 0));
end
$$;

-- Places on the usual plan of the old plan go to the usual plan of the new one; a better place stays as it is.
create function app.change_usual_member_plan(p_account uuid, p_from uuid, p_to uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.account_place l
    set member_plan_id = p.id, token_limit = case when l.token_limit <= p.monthly_token_limit or p.monthly_token_limit is null
                                                  then l.token_limit end
  from platform.plan p
  where p.id = p_to and p_from is distinct from p_to and l.account_id = p_account and l.closed_at is null
    and l.member_plan_id = p_from
$$;

-- Everybody who becomes a member gets a place; who leaves gives it back. No path around it (RULE-139).
create function app.membership_place() returns trigger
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
    v_id := coalesce(v_id, app.free_place(new.account_id, new.joined_at, null), app.open_place(new.account_id));
    update public.account_place l set user_id = new.user_id, invitation_id = null where l.id = v_id;
  elsif new.state <> 'active' and tg_op = 'UPDATE' and old.state = 'active' then
    perform pg_advisory_xact_lock(hashtext('seats:' || new.account_id::text));
    update public.account_place l set user_id = null
      where l.account_id = new.account_id and l.user_id = new.user_id and l.closed_at is null;
    perform app.fit_places(new.account_id);
  end if;
  return null;
end
$$;
create trigger membership_place after insert or update of state, account_type on public.membership
  for each row execute function app.membership_place();

create function app.subscription_places() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_before uuid;
begin
  if new.status not in ('trial', 'active') then return null; end if;
  if tg_op = 'UPDATE' then
    v_before := old.plan_id;
  else
    select s.plan_id into v_before from public.account_subscription s
      where s.account_id = new.account_id and s.id <> new.id order by s.created_at desc, s.starts_at desc limit 1;
  end if;
  perform app.change_usual_member_plan(new.account_id,
    (select p.member_plan_id from platform.plan p where p.id = v_before),
    (select p.member_plan_id from platform.plan p where p.id = new.plan_id));
  perform app.fit_places(new.account_id);
  return null;
end
$$;
create trigger account_subscription_places after insert or update of plan_id, status, ends_at on public.account_subscription
  for each row execute function app.subscription_places();

create function app.account_limit_places() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.fit_places(new.account_id);
  return null;
end
$$;
create trigger account_limit_places after insert or update of seat_limit on public.account_limit
  for each row execute function app.account_limit_places();

create function app.plan_places() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid;
begin
  for v_account in select s.account_id from public.account_subscription s
      where s.plan_id = new.id and s.status in ('trial', 'active') order by s.account_id loop
    perform app.change_usual_member_plan(v_account, old.member_plan_id, new.member_plan_id);
    perform app.fit_places(v_account);
  end loop;
  return null;
end
$$;
create trigger plan_places after update of seat_limit, member_plan_id on platform.plan
  for each row when (new.account_type = 'organization'
                     and (old.seat_limit <> new.seat_limit or old.member_plan_id is distinct from new.member_plan_id))
  execute function app.plan_places();

-- The people who are members today, their open invitations, then the free places.
insert into public.account_place (account_id, member_plan_id, user_id)
  select m.account_id, app.default_member_plan(m.account_id), m.user_id from public.membership m
  where m.account_type = 'organization' and m.state = 'active';
insert into public.account_place (account_id, member_plan_id, invitation_id)
  select i.account_id, app.default_member_plan(i.account_id), i.id from public.invitation i
  where app.invitation_open(i.id, now());
do $$
declare
  v_account uuid;
begin
  for v_account in select a.id from public.account a where a.type = 'organization' order by a.id loop
    perform app.fit_places(v_account);
  end loop;
end
$$;

-- The places of an organization with their limits and the use of this month. Numbers only.
create function app.places_of(p_account uuid, p_now timestamptz)
returns table (id uuid, member_plan_id uuid, plan_name_en text, plan_name_ar text, state text, user_id uuid, invitation_id uuid,
               token_limit bigint, plan_token_limit bigint, platform_search_monthly_limit integer, active_task_limit integer,
               tokens bigint, platform_searches integer, active_tasks integer)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.member_plan_id, p.name_en, p.name_ar,
         case when l.user_id is not null then 'member' when i.open then 'invited' else 'free' end,
         l.user_id, case when i.open then l.invitation_id end, l.token_limit, p.monthly_token_limit,
         p.platform_search_monthly_limit, p.active_task_limit, coalesce(u.tokens, 0), coalesce(u.platform_searches, 0),
         (select count(*)::int from public.scheduled_task t
            where t.account_id = l.account_id and t.owner_user_id = l.user_id and t.status = 'active')
  from public.account_place l
  join platform.plan p on p.id = l.member_plan_id
  cross join lateral (select l.invitation_id is not null and app.invitation_open(l.invitation_id, p_now) as open) i
  left join public.account_place_usage u on u.place_id = l.id and u.period_start = app.month_start(p_now)
  where l.account_id = p_account and l.closed_at is null
  order by (l.user_id is null), (not i.open), l.created_at, l.id
$$;

-- API-230: the owner and the admins see every place, a member only the own one.
create function app.current_account_places(p_now timestamptz)
returns table (id uuid, member_plan_id uuid, plan_name_en text, plan_name_ar text, state text, user_id uuid, invitation_id uuid,
               token_limit bigint, plan_token_limit bigint, platform_search_monthly_limit integer, active_task_limit integer,
               tokens bigint, platform_searches integer, active_tasks integer)
language sql stable security definer set search_path = ''
as $$
  select l.* from app.places_of((select app.current_account()), p_now) l
  where (select app.current_member_role()) in ('owner', 'admin') or l.user_id = (select app.current_user_id())
$$;

-- API-231: a lower limit for one place; null = the limit of its plan.
create function app.set_place_token_limit(p_place uuid, p_limit bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v_plan_limit bigint;
begin
  if (select app.current_member_role()) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select p.monthly_token_limit into v_plan_limit from public.account_place l join platform.plan p on p.id = l.member_plan_id
    where l.id = p_place and l.account_id = v_account and l.closed_at is null for update of l;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_limit < 1 or p_limit > v_plan_limit then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-139';
  end if;
  update public.account_place l set token_limit = p_limit where l.id = p_place;
end
$$;

-- What the person of the request may use this month and has used. No row: nobody asks (a job without a person).
create function app.current_token_use(p_now timestamptz) returns table (token_limit bigint, used bigint)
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
      select coalesce(least(l.token_limit, p.monthly_token_limit), p.monthly_token_limit), coalesce(u.tokens, 0)
      from public.account_place l join platform.plan p on p.id = l.member_plan_id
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

-- After an answer: counts on the place of the person of the request. A personal account counts from `ai_usage`.
create function app.count_place_tokens(p_tokens bigint, p_now timestamptz) returns void
language sql security definer set search_path = ''
as $$
  insert into public.account_place_usage as u (place_id, account_id, period_start, tokens)
    select l.id, l.account_id, app.month_start(p_now), p_tokens from public.account_place l
    where l.account_id = (select app.current_account()) and l.user_id = (select app.current_user_id()) and l.closed_at is null
      and p_tokens > 0
  on conflict (place_id, period_start) do update set tokens = u.tokens + excluded.tokens
$$;

-- RULE-026, RULE-139: how many active tasks a person may have. Without a place: none.
create function app.active_task_limit(p_account uuid, p_user uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then (select e.active_task_limit from app.account_entitlements(a.id) e)
    else coalesce((select p.active_task_limit from public.account_place l join platform.plan p on p.id = l.member_plan_id
                   where l.account_id = a.id and l.user_id = p_user and l.closed_at is null), 0) end
  from public.account a where a.id = p_account
$$;
create function app.current_active_task_limit() returns integer
language sql stable security definer set search_path = ''
as $$ select app.active_task_limit((select app.current_account()), (select app.current_user_id())) $$;

create or replace function app.check_active_task_limit() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.scheduled_task t join public.account a on a.id = t.account_id
        where t.account_id = new.account_id and t.status = 'active'
          and (a.type = 'individual' or t.owner_user_id = new.owner_user_id))
     > app.active_task_limit(new.account_id, new.owner_user_id) then
    raise exception using errcode = 'check_violation', message = 'TASK_LIMIT_REACHED', hint = 'RULE-026';
  end if;
  return null;
end
$$;

-- Tasks and searches of an organization are the sum of its places.
create or replace function app.account_entitlements(p_account uuid)
returns table (seat_limit integer, enabled_agent_limit integer, invitations_per_day integer, storage_quota_bytes bigint,
               active_task_limit integer, platform_search_monthly_limit integer)
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then 1 else coalesce(l.seat_limit, p.seat_limit, 1) end,
         coalesce(l.enabled_agent_limit, p.enabled_agent_limit, 10),
         case when a.type = 'individual' then 0 else coalesce(l.invitations_per_day, p.invitations_per_day, 0) end,
         coalesce(l.storage_quota_bytes, p.storage_quota_bytes, 0),
         case when a.type = 'individual' then coalesce(l.active_task_limit, p.active_task_limit, 0) else places.tasks end,
         case when a.type = 'individual' then coalesce(l.platform_search_monthly_limit, p.platform_search_monthly_limit, 0)
              else places.searches end
  from public.account a
  left join public.account_limit l on l.account_id = a.id
  left join platform.plan p on p.id = coalesce(
    (select s.plan_id from app.account_subscription_now(a.id) s),
    (select d.id from platform.plan d where d.account_type = a.type and d.is_default_trial and d.archived_at is null))
  cross join lateral (
    select coalesce(sum(m.active_task_limit), 0)::int as tasks, coalesce(sum(m.platform_search_monthly_limit), 0)::int as searches
    from public.account_place o join platform.plan m on m.id = o.member_plan_id
    where o.account_id = a.id and o.closed_at is null) places
  where a.id = p_account
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. Invitations keep a place; one team per person
-- -----------------------------------------------------------------------------------------------------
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
    -- The same place with the same plan, unless it was given away after the old link had expired.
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
  v_place := coalesce(v_place, app.free_place(v_account, p_now, null), app.open_place(v_account));
  update public.account_place l set invitation_id = v_id where l.id = v_place;
  return v_id;
end
$$;

-- API-153 with a member plan: the invitation moves to a free place of that plan (EC-257).
create function app.set_invitation_member_plan(p_invitation uuid, p_plan uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v_place uuid;
begin
  perform pg_advisory_xact_lock(hashtext('seats:' || v_account::text));
  if exists (select 1 from public.account_place l where l.invitation_id = p_invitation and l.account_id = v_account
               and l.member_plan_id = p_plan and l.closed_at is null) then
    return;
  end if;
  if not exists (select 1 from public.invitation i where i.id = p_invitation and i.account_id = v_account) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_place := app.free_place(v_account, p_now, p_plan);
  if v_place is null then raise exception 'SEAT_LIMIT_REACHED' using errcode = 'P0001'; end if;
  update public.account_place l set invitation_id = null where l.invitation_id = p_invitation;
  update public.account_place l set invitation_id = p_invitation where l.id = v_place;
end
$$;

create unique index membership_one_team_uk on public.membership (user_id)
  where role = 'owner' and account_type = 'organization' and state = 'active';

create or replace function app.accept_ownership(p_now timestamptz) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v record;
begin
  perform app.lock_members(v_account);
  select t.* into v from public.ownership_transfer t
    where t.account_id = v_account and t.to_user_id = (select app.current_user_id())
    order by t.created_at desc limit 1 for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v.accepted_at is not null or v.cancelled_at is not null or v.expires_at <= p_now then
    raise exception 'GONE' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.membership m where m.user_id = v.to_user_id and m.role = 'owner' and m.state = 'active'
               and m.account_type = 'organization') then
    raise exception 'TEAM_ALREADY_OWNED' using errcode = 'P0001';   -- EC-263; the offer stays open
  end if;
  update public.ownership_transfer t set accepted_at = p_now where t.id = v.id;
  update public.membership m set role = 'admin' where m.account_id = v_account and m.user_id = v.from_user_id;
  update public.membership m set role = 'owner' where m.account_id = v_account and m.user_id = v.to_user_id;
  return v.from_user_id;
exception when unique_violation then
  raise exception 'TEAM_ALREADY_OWNED' using errcode = 'P0001';
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. Staff
-- -----------------------------------------------------------------------------------------------------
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
    -- Nor does an organization plan lose the member plan of its places.
    if (p_values ->> 'archived')::boolean and exists (select 1 from platform.plan p
         where p.member_plan_id = p_plan and p.archived_at is null) then
      raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-139';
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
  if (p_values ->> 'member_plan_id')::uuid is distinct from v.member_plan_id and p_values ? 'member_plan_id' then
    v.member_plan_id := (p_values ->> 'member_plan_id')::uuid;
    if exists (select 1 from platform.plan p where p.id = v.member_plan_id and p.archived_at is not null) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-139';
    end if;
  end if;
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
          all_agents = v.all_agents, archived_at = v.archived_at, member_plan_id = v.member_plan_id,
          monthly_token_limit = v.monthly_token_limit, is_offered = v.is_offered
      where p.id = p_plan;
  end if;
  if p_values ? 'agent_ids' then
    v_agents := array(select x::uuid from jsonb_array_elements_text(p_values -> 'agent_ids') as x);
    delete from platform.plan_agent l where l.plan_id = v.id;
    insert into platform.plan_agent (plan_id, catalogue_agent_id, position)
      select v.id, a.id, a.i::int from unnest(v_agents) with ordinality as a(id, i);
  end if;
  if v.account_type = 'member' then       -- the agents belong to the plan of the organization
    if v.all_agents or exists (select 1 from platform.plan_agent l where l.plan_id = v.id) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-139';
    end if;
  elsif v.archived_at is null and not v.all_agents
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

/**
 * API-207 (RULE-120, RULE-132, SEC-079): the plan of an active account from now on; the same plan with another end is an
 * extension. The agents and the places follow the plan by their own triggers.
 */
create function staff_view.set_account_subscription(p_staff uuid, p_account uuid, p_plan uuid, p_ends_at timestamptz,
                                                    p_reason text, p_request uuid)
returns table (owner_user_id uuid, plan_name_en text, plan_name_ar text, ends_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.limits');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account public.account;
  v_plan platform.plan;
  v_ends timestamptz := p_ends_at;
  v_before jsonb;
begin
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_account from public.account a where a.id = p_account for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_account.state <> 'active' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  select * into v_plan from platform.plan p where p.id = p_plan and p.archived_at is null and p.account_type = v_account.type;
  if not found then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  if v_plan.kind = 'trial' then v_ends := coalesce(v_ends, now() + make_interval(days => v_plan.trial_days)); end if;
  if v_ends <= now() then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  if v_role <> 'platform_owner' and (v_plan.kind <> 'paid' or v_ends is null or v_ends > now() + interval '12 months') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select jsonb_build_object('plan', p.code, 'status', s.status, 'endsAt', s.ends_at) into v_before
    from app.account_subscription_now(p_account) s join platform.plan p on p.id = s.plan_id;
  update public.account_subscription s
    set status = case when s.ends_at <= now() then 'expired' else 'cancelled' end
    where s.account_id = p_account and s.status in ('trial', 'active');
  insert into public.account_subscription (account_id, plan_id, status, starts_at, ends_at, set_by_staff_id, reason, created_at)
  values (p_account, v_plan.id, case v_plan.kind when 'trial' then 'trial' else 'active' end, now(), v_ends, p_staff, v_reason,
          clock_timestamp());
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, before, after, reason,
                                    request_id)
  values (p_staff, v_role, 'subscription.change', v_account.region, p_account, v_before,
          jsonb_build_object('plan', v_plan.code, 'endsAt', v_ends), v_reason, p_request);
  return query select (select m.user_id from public.membership m
                       where m.account_id = p_account and m.role = 'owner' and m.state = 'active'),
                      v_plan.name_en, v_plan.name_ar, v_ends;
end
$$;

-- The places of one account for its page in the portal. The address only for staff who may see members.
create function staff_view.account_places(p_staff uuid, p_account uuid)
returns table (id uuid, member_plan_id uuid, plan_name_en text, plan_name_ar text, state text, user_id uuid, invitation_id uuid,
               token_limit bigint, plan_token_limit bigint, platform_search_monthly_limit integer, active_task_limit integer,
               tokens bigint, platform_searches integer, active_tasks integer, email text)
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

-- API-232: another member plan for places. The use of the month stays (EC-260).
create function staff_view.set_account_places(p_staff uuid, p_account uuid, p_places jsonb, p_reason text, p_request uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.limits');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account public.account;
  v_before jsonb;
  v_changed integer;
begin
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_account from public.account a where a.id = p_account and a.type = 'organization';
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_account.state = 'deleting' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('seats:' || p_account::text));
  select jsonb_agg(jsonb_build_object('placeId', l.id, 'plan', p.code) order by l.id) into v_before
    from public.account_place l join platform.plan p on p.id = l.member_plan_id
    join jsonb_to_recordset(p_places) as x ("placeId" uuid) on x."placeId" = l.id
    where l.account_id = p_account and l.closed_at is null;
  update public.account_place l
    set member_plan_id = p.id, token_limit = case when l.token_limit <= p.monthly_token_limit or p.monthly_token_limit is null
                                                  then l.token_limit end
  from jsonb_to_recordset(p_places) as x ("placeId" uuid, "memberPlanId" uuid)
  join platform.plan p on p.id = x."memberPlanId" and p.account_type = 'member' and p.archived_at is null
  where l.id = x."placeId" and l.account_id = p_account and l.closed_at is null;
  get diagnostics v_changed = row_count;
  if v_changed <> jsonb_array_length(p_places) then       -- an unknown place, a plan that is not for members, or twice the same
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, before, after, reason,
                                    request_id)
  values (p_staff, v_role, 'place.change', v_account.region, p_account, v_before,
          (select jsonb_agg(jsonb_build_object('placeId', l.id, 'plan', p.code) order by l.id)
             from public.account_place l join platform.plan p on p.id = l.member_plan_id
             join jsonb_to_recordset(p_places) as x ("placeId" uuid) on x."placeId" = l.id), v_reason, p_request);
end
$$;

-- A member plan has no agents of its own, so the dashboard does not ask for them (RULE-141). Otherwise as in wave_c_catalogue.
create or replace function staff_view.platform_totals(p_staff uuid, p_group text, p_time_zone text) returns jsonb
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
    -- Agents of the catalogue that are open to all; one for chosen accounts only counts as "other" (EC-266).
    with answers as (
      select m.agent_id, count(*) as n, count(*) filter (where m.created_at >= v_from) as today
      from public.message m
      where m.author_type = 'agent' and m.status in ('complete', 'incomplete', 'stopped')
        and m.created_at > least(v_from, now() - interval '30 days')
      group by m.agent_id
    ), by_agent as (
      select c.id, c.slug, c.name_en, c.name_ar, sum(x.n) as n, sum(x.today) as today
      from answers x left join public.agent a on a.id = x.agent_id
      left join platform.catalogue_agent c
        on c.id = a.catalogue_agent_id and c.visibility = 'all' and c.deleted_at is null
      group by c.id
    )
    select jsonb_build_object(
      'today', coalesce((select sum(b.today) from by_agent b), 0),
      'last30Days', coalesce((select sum(b.n) from by_agent b), 0),
      'agents', coalesce((select jsonb_agg(jsonb_build_object('catalogueAgentId', b.id,
                            'nameEn', b.name_en, 'nameAr', b.name_ar, 'count', b.n) order by b.n desc, b.slug)
                          from by_agent b where b.id is not null), '[]'::jsonb))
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
          where p.account_type = 'individual' and p.is_default_trial and p.archived_at is null) then 1 else 0 end,
      'draftsWaiting', case when v_role = 'platform_owner'
        then (select count(*) from platform.catalogue_agent_version v join platform.catalogue_agent c on c.id = v.catalogue_agent_id
              where v.state = 'pending_approval' and c.deleted_at is null) else 0 end,
      'plansWithoutAgents', case when v_role = 'platform_owner'
        then (select count(*) from platform.plan p where p.archived_at is null and not p.all_agents and p.account_type <> 'member'
              and not exists (select 1 from platform.plan_agent l where l.plan_id = p.id)) else 0 end)
    into v_result;
  end if;
  return v_result || jsonb_build_object('timeZone', v_zone);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- Rights
-- -----------------------------------------------------------------------------------------------------
alter table public.account_place enable row level security;
alter table public.account_place_usage enable row level security;
revoke all on public.account_place, public.account_place_usage from public, anon, authenticated;
create policy account_place_require_aal2 on public.account_place as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy account_place_usage_require_aal2 on public.account_place_usage as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');

revoke execute on function app.invitation_open(uuid, timestamptz), app.default_member_plan(uuid),
  app.free_place(uuid, timestamptz, uuid), app.open_place(uuid), app.fit_places(uuid),
  app.change_usual_member_plan(uuid, uuid, uuid), app.membership_place(), app.subscription_places(), app.account_limit_places(),
  app.plan_places(), app.places_of(uuid, timestamptz), app.current_account_places(timestamptz),
  app.set_place_token_limit(uuid, bigint), app.current_token_use(timestamptz), app.count_place_tokens(bigint, timestamptz),
  app.active_task_limit(uuid, uuid), app.current_active_task_limit(), app.month_start(timestamptz),
  app.set_invitation_member_plan(uuid, uuid, timestamptz), platform.check_member_plan(),
  staff_view.set_account_subscription(uuid, uuid, uuid, timestamptz, text, uuid), staff_view.account_places(uuid, uuid),
  staff_view.set_account_places(uuid, uuid, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function app.current_account_places(timestamptz), app.set_place_token_limit(uuid, bigint),
  app.current_token_use(timestamptz), app.count_place_tokens(bigint, timestamptz), app.current_active_task_limit(),
  app.set_invitation_member_plan(uuid, uuid, timestamptz) to msq_app;
grant execute on function staff_view.set_account_subscription(uuid, uuid, uuid, timestamptz, text, uuid),
  staff_view.account_places(uuid, uuid), staff_view.set_account_places(uuid, uuid, jsonb, text, uuid) to msq_staff;

-- A new token limit of a place is in the organization's activity log (NFR-008: ids and numbers only).
alter table public.activity_log
  drop constraint activity_log_event_check,
  add constraint activity_log_event_check check (event in (
    'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
    'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded',
    'delete_everything', 'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled',
    'password_changed', 'password_reset',
    'member_invited', 'invitation_cancelled', 'member_joined', 'member_role_changed', 'member_removed',
    'member_left', 'ownership_offered', 'ownership_offer_ended', 'ownership_transferred', 'place_changed'));
