-- CR-020 C3 and C8, last parts (US-132, US-126; RULE-131, RULE-135, RULE-157; ADR-040 §5a, ADR-041 §3; API-208). Add-ons:
-- extra web searches or extra active tasks, given by staff with a size and a price, until the end of the plan period.
--   1. `account_addon`. Without a place it belongs to the whole account and raises its total, which a team divides as before.
--      With a place it belongs to that place, on top of its part, and does not count in the total of the team.
--   2. An extra search is used only when the plan has none left. The reservation remembers where the search came from, so a
--      failed one goes back there, never to an add-on that has ended.
--   3. A new plan ends the add-ons of the old one; more time for a trial moves them to the new end.
-- Additive. Rollback: put back the functions of 20270104000000 and 20270107000000, then drop the new functions, the trigger,
-- the two new columns and the table.

-- -----------------------------------------------------------------------------------------------------
-- 1. The table
-- -----------------------------------------------------------------------------------------------------
create table public.account_addon (
  id                  uuid primary key,            -- the Idempotency-Key of the request: the same request twice gives one add-on
  account_id          uuid not null references public.account (id) on delete cascade,
  subscription_id     uuid not null references public.account_subscription (id) on delete cascade,
  place_id            uuid references public.account_place (id) on delete cascade,       -- null: the whole account
  kind                text not null check (kind in ('searches', 'tasks')),
  quantity            integer not null check (quantity between 1 and case kind when 'searches' then 100000 else 1000 end),
  remaining           integer,                     -- searches that are left; tasks have none
  price_amount_minor  bigint not null check (price_amount_minor >= 0),
  price_currency      text not null check (price_currency ~ '^[A-Z]{3}$'),
  granted_by          uuid not null,               -- no foreign key: a staff identity never blocks or joins customer rows
  granted_at          timestamptz not null default now(),
  expires_at          timestamptz not null,
  reason              text not null check (char_length(reason) between 1 and 500),
  constraint account_addon_remaining
    check (case kind when 'searches' then coalesce(remaining between 0 and quantity, false) else remaining is null end)
);
create index account_addon_account_idx on public.account_addon (account_id, kind, expires_at);
create index account_addon_place_idx on public.account_addon (place_id);
create index account_addon_subscription_idx on public.account_addon (subscription_id);

-- Searches of the month that came from add-ons of the whole account; they are part of `platform_used`.
alter table public.account_search_usage add column addon_used integer not null default 0
  check (addon_used >= 0 and addon_used <= platform_used);
alter table ops.search_reservation add column addon_id uuid references public.account_addon (id) on delete cascade; -- null: plan
create index search_reservation_addon_idx on ops.search_reservation (addon_id);

-- What the live add-ons of the whole account (`p_place` null) or of one place still give.
create function app.addon_rest(p_account uuid, p_place uuid, p_kind text) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(case d.kind when 'searches' then d.remaining else d.quantity end), 0)::int
  from public.account_addon d
  where d.account_id = p_account and d.place_id is not distinct from p_place and d.kind = p_kind and d.expires_at > now()
$$;

-- An add-on of the whole account raises its totals. For searches: what the add-ons gave this month and what they still have,
-- so the total does not change when an extra search is used.
create or replace function app.account_entitlements(p_account uuid)
returns table (seat_limit integer, enabled_agent_limit integer, invitations_per_day integer, storage_quota_bytes bigint,
               active_task_limit integer, platform_search_monthly_limit integer)
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then 1 else coalesce(l.seat_limit, p.seat_limit, 1) end,
         coalesce(l.enabled_agent_limit, p.enabled_agent_limit, 10),
         case when a.type = 'individual' then 0 else coalesce(l.invitations_per_day, p.invitations_per_day, 0) end,
         coalesce(l.storage_quota_bytes, p.storage_quota_bytes, 0),
         coalesce(l.active_task_limit, p.active_task_limit, 0) + app.addon_rest(a.id, null, 'tasks'),
         coalesce(l.platform_search_monthly_limit, p.platform_search_monthly_limit, 0) + app.addon_rest(a.id, null, 'searches')
           + coalesce((select u.addon_used from public.account_search_usage u
                         where u.account_id = a.id and u.period_start = app.month_start(now())), 0)
  from public.account a
  left join public.account_limit l on l.account_id = a.id
  left join platform.plan p on p.id = coalesce(
    (select s.plan_id from app.account_subscription_now(a.id) s),
    (select d.id from platform.plan d where d.account_type = a.type and d.is_default_trial and d.archived_at is null))
  where a.id = p_account
$$;

-- -----------------------------------------------------------------------------------------------------
-- 2. Tasks (RULE-026): the extra tasks of a place come on top of its part, and are not taken from the total of the team
-- -----------------------------------------------------------------------------------------------------
create or replace function app.active_task_limit(p_account uuid, p_user uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then (select e.active_task_limit from app.account_entitlements(a.id) e)
    else coalesce((select p.task_part + app.addon_rest(a.id, l.id, 'tasks')
                   from public.account_place l join app.place_parts(a.id) p on p.place_id = l.id
                   where l.account_id = a.id and l.user_id = p_user and l.closed_at is null), 0) end
  from public.account a where a.id = p_account
$$;

create or replace function app.team_totals(p_account uuid, p_now timestamptz)
returns table (search_limit integer, task_limit integer, searches integer, active_tasks integer)
language sql stable security definer set search_path = ''
as $$
  select e.platform_search_monthly_limit, e.active_task_limit,
         (select coalesce(sum(u.platform_searches), 0)::int from public.account_place_usage u
            where u.account_id = p_account and u.period_start = app.month_start(p_now)),
         (select coalesce(sum(greatest(m.tasks - coalesce(app.addon_rest(p_account, l.id, 'tasks'), 0), 0)), 0)::int
            from (select t.owner_user_id, count(*) as tasks from public.scheduled_task t
                    where t.account_id = p_account and t.status = 'active' group by t.owner_user_id) m
            left join public.account_place l
              on l.account_id = p_account and l.user_id = m.owner_user_id and l.closed_at is null)
  from app.account_entitlements(p_account) e
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. Searches: the plan first, then the oldest add-on (ADR-041 §3)
-- -----------------------------------------------------------------------------------------------------
-- One search from the oldest live add-on of the account or of the place; null when there is none.
create function app.take_addon_search(p_account uuid, p_place uuid) returns uuid
language sql volatile security definer set search_path = ''
as $$
  update public.account_addon d set remaining = d.remaining - 1
  where d.id = (select o.id from public.account_addon o
                where o.account_id = p_account and o.place_id is not distinct from p_place and o.kind = 'searches'
                  and o.remaining > 0 and o.expires_at > now()
                order by o.granted_at, o.id limit 1 for update)
  returning d.id
$$;

create or replace function app.reserve_platform_search(p_now timestamptz) returns table (reservation_id uuid, refused text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
  v_period date := app.month_start(p_now);
  v_team boolean;
  v_limit integer;
  v_used integer;
  v_place uuid;
  v_part integer;
  v_addon uuid;
  v_refused text;
begin
  if v_account is null or not app.account_writable(v_account) then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  -- First the account, then its month, then an add-on: the order of a change by the staff, so the two never wait in a circle.
  perform 1 from public.account a where a.id = v_account for key share;
  insert into public.account_search_usage (account_id, period_start) values (v_account, v_period) on conflict do nothing;
  select u.platform_used into v_used from public.account_search_usage u
    where u.account_id = v_account and u.period_start = v_period for update;

  select a.type = 'organization', e.platform_search_monthly_limit into v_team, v_limit
    from public.account a cross join app.account_entitlements(a.id) e where a.id = v_account;
  if v_team then
    select l.id, p.search_part - coalesce(u.platform_searches, 0) into v_place, v_part
      from public.account_place l
      join app.place_parts(v_account) p on p.place_id = l.id
      left join public.account_place_usage u on u.place_id = l.id and u.period_start = v_period
      where l.account_id = v_account and l.user_id = (select app.current_user_id()) and l.closed_at is null;
  end if;
  -- The total first: when the team has none left, a bigger part would not help.
  if v_used >= v_limit then
    v_refused := case when v_team then 'team' else 'own' end;
    update public.account_search_usage u set limit_reached_at = coalesce(u.limit_reached_at, p_now)
      where u.account_id = v_account and u.period_start = v_period;
  elsif v_team and coalesce(v_part, 0) <= 0 then
    v_refused := 'own';
  end if;

  if v_refused is not null then
    -- The extra searches of the person's own place: they count neither in the part nor in the total.
    if v_place is not null then v_addon := app.take_addon_search(v_account, v_place); end if;
    if v_addon is null then
      return query select null::uuid, v_refused;
      return;
    end if;
  else
    -- `v_limit` holds what the add-ons of the account still have: the last searches of the total are theirs.
    if v_used >= v_limit - app.addon_rest(v_account, null, 'searches') then
      v_addon := app.take_addon_search(v_account, null);
    end if;
    update public.account_search_usage u
      set platform_used = u.platform_used + 1, addon_used = u.addon_used + (v_addon is not null)::int
      where u.account_id = v_account and u.period_start = v_period;
    if v_team then
      insert into public.account_place_usage as u (place_id, account_id, period_start, platform_searches)
        values (v_place, v_account, v_period, 1)
        on conflict (place_id, period_start) do update set platform_searches = u.platform_searches + 1;
    end if;
  end if;
  delete from ops.search_reservation r where r.account_id = v_account and r.created_at < p_now - interval '90 days';
  return query
    insert into ops.search_reservation as r (account_id, place_id, period_start, addon_id, created_at)
      values (v_account, v_place, v_period, v_addon, p_now) returning r.id, null::text;
end
$$;

create or replace function app.release_platform_search(p_reservation uuid, p_now timestamptz) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v record;
  v_own boolean := false;       -- from an add-on of the place itself
begin
  update ops.search_reservation r set released_at = p_now
    where r.id = p_reservation and r.account_id = (select app.current_account()) and r.released_at is null
    returning r.account_id, r.place_id, r.period_start, r.addon_id into v;
  if not found then return false; end if;
  -- The same lock order as a new search: the month of the account, then the add-on.
  perform 1 from public.account_search_usage u where u.account_id = v.account_id and u.period_start = v.period_start for update;
  if v.addon_id is not null then
    update public.account_addon d set remaining = least(d.remaining + 1, d.quantity)
      where d.id = v.addon_id and d.expires_at > now();
    select d.place_id is not null into v_own from public.account_addon d where d.id = v.addon_id;
  end if;
  if v_own then return true; end if;
  update public.account_search_usage u
    set platform_used = greatest(u.platform_used - 1, 0), limit_reached_at = null,
        addon_used = greatest(u.addon_used - (v.addon_id is not null)::int, 0)
    where u.account_id = v.account_id and u.period_start = v.period_start;
  update public.account_place_usage u set platform_searches = greatest(u.platform_searches - 1, 0)
    where u.place_id = v.place_id and u.period_start = v.period_start;
  return true;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. The end of an add-on (RULE-135, EC-243)
-- -----------------------------------------------------------------------------------------------------
-- A new row of `account_subscription` is another plan, or the same plan with another end. More time for a trial takes its
-- add-ons along; the same paid plan keeps them until the end they were given for; another plan ends them.
create function app.subscription_addons() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status not in ('trial', 'active') then return null; end if;
  update public.account_addon d
    set subscription_id = case when s.plan_id = new.plan_id then new.id else d.subscription_id end,
        expires_at = case
          when s.plan_id <> new.plan_id then now()
          when new.status = 'trial' then coalesce(new.ends_at, d.expires_at)
          else least(d.expires_at, new.ends_at) end
    from public.account_subscription s
    where s.id = d.subscription_id and d.account_id = new.account_id and s.id <> new.id and d.expires_at > now();
  return null;
end
$$;
-- By its name it runs before `account_subscription_places`, which looks at the new totals.
create trigger account_subscription_addons after insert on public.account_subscription
  for each row execute function app.subscription_addons();

-- A closed place that opens again starts without the add-ons it had.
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
  else
    update public.account_addon d set expires_at = now() where d.place_id = v_id and d.expires_at > now();
  end if;
  return v_id;
end
$$;

-- EC-310: the total of a team also gets smaller when an add-on ends or its searches are used up. The step `part_resets` asks
-- for this before it looks for teams to tell.
create function app.fit_parts_after_addons() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid;
begin
  for v_account in select distinct d.account_id from public.account_addon d
      where d.place_id is null and d.expires_at > now() - interval '40 days' order by d.account_id loop
    perform app.fit_parts(v_account);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. Who sees and who gives
-- -----------------------------------------------------------------------------------------------------
-- The live add-ons for the pages of the customer: the owner and the admins see all of them, a member those of the own place.
-- The price and the reason are between the platform and the owner, so they are not here.
create function app.current_addons()
returns table (id uuid, place_id uuid, kind text, quantity integer, remaining integer, expires_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.place_id, d.kind, d.quantity, d.remaining, d.expires_at
  from public.account_addon d
  left join public.account_place l on l.id = d.place_id
  where d.account_id = (select app.current_account()) and d.expires_at > now() and (d.place_id is null or l.closed_at is null)
    and ((select app.current_member_role()) in ('owner', 'admin') or l.user_id = (select app.current_user_id()))
  order by d.granted_at, d.id
$$;

create function staff_view.account_addons(p_staff uuid, p_account uuid)
returns table (id uuid, place_id uuid, kind text, quantity integer, remaining integer, price_amount_minor bigint,
               price_currency text, granted_at timestamptz, expires_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform staff_view.require_staff(p_staff, 'accounts.limits');
  return query
    select d.id, d.place_id, d.kind, d.quantity, d.remaining, d.price_amount_minor, d.price_currency, d.granted_at, d.expires_at
    from public.account_addon d
    left join public.account_place l on l.id = d.place_id
    where d.account_id = p_account and d.expires_at > now() and (d.place_id is null or l.closed_at is null)
    order by d.granted_at desc, d.id;
end
$$;

-- The usual currency of an account: euro in Europe, else riyal. The place comes from the time zone of its owner; an account
-- has no address.
create function staff_view.account_currency(p_staff uuid, p_account uuid) returns text
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'accounts.limits');
  return case when exists (select 1 from app.member_preferences(app.account_owner(p_account), p_account) p
                           where p.time_zone like 'Europe/%') then 'EUR' else 'SAR' end;
end
$$;

/**
 * API-208 (RULE-135, SEC-079): an add-on for the account, or for the place of one member of a team. `p_id` is the key of the
 * request: the same request again answers with the add-on that exists (`is_new` false), so nothing is given or sent twice.
 */
create function staff_view.grant_addon(p_staff uuid, p_id uuid, p_account uuid, p_place uuid, p_kind text, p_quantity integer,
                                       p_amount bigint, p_currency text, p_reason text, p_request uuid)
returns table (id uuid, place_id uuid, kind text, quantity integer, remaining integer, price_amount_minor bigint,
               price_currency text, granted_at timestamptz, expires_at timestamptz, is_new boolean, owner_user_id uuid,
               place_user_id uuid)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.limits');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account public.account;
  v_subscription record;
  v public.account_addon;
  v_new boolean := false;
begin
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  if v_role <> 'platform_owner' and p_quantity > (case p_kind when 'searches' then 1000 else 50 end) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  -- One change of the plan or the add-ons of an account at a time.
  select * into v_account from public.account a where a.id = p_account for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;

  select * into v from public.account_addon d where d.id = p_id;
  if found then
    if (v.account_id, v.kind, v.quantity, v.price_amount_minor, v.price_currency, v.reason)
         is distinct from (p_account, p_kind, p_quantity, p_amount, p_currency, v_reason)
       or v.place_id is distinct from p_place then
      raise exception 'IDEMPOTENCY_KEY_REUSED' using errcode = 'P0001';
    end if;
  else
    if v_account.state <> 'active' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
    select s.id, s.ends_at, s.live into v_subscription from app.account_subscription_now(p_account) s;
    if not coalesce(v_subscription.live, false) then
      raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
    end if;
    if p_place is not null and not exists (
      select 1 from public.account_place l
      where l.id = p_place and l.account_id = p_account and l.user_id is not null and l.closed_at is null) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-135';
    end if;
    insert into public.account_addon (id, account_id, subscription_id, place_id, kind, quantity, remaining, price_amount_minor,
                                      price_currency, granted_by, expires_at, reason)
    values (p_id, p_account, v_subscription.id, p_place, p_kind, p_quantity, case p_kind when 'searches' then p_quantity end,
            p_amount, p_currency, p_staff,
            coalesce(v_subscription.ends_at, (app.month_start(now()) + interval '1 month')::timestamp at time zone 'UTC'), v_reason)
    returning * into v;
    v_new := true;
    -- The limit is higher again, so its page does not say "reached" any more.
    if p_place is null and p_kind = 'searches' then
      update public.account_search_usage u set limit_reached_at = null
        where u.account_id = p_account and u.period_start = app.month_start(now());
    end if;
    insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, item_ids, after, reason,
                                      request_id)
    values (p_staff, v_role, 'addon.grant', v_account.region, p_account, array[v.id],
            jsonb_build_object('kind', v.kind, 'quantity', v.quantity, 'priceMinor', v.price_amount_minor,
                               'currency', v.price_currency, 'forOnePlace', v.place_id is not null, 'expiresAt', v.expires_at),
            v_reason, p_request);
  end if;
  return query select v.id, v.place_id, v.kind, v.quantity, v.remaining, v.price_amount_minor, v.price_currency, v.granted_at,
                      v.expires_at, v_new,
                      (select m.user_id from public.membership m
                         where m.account_id = p_account and m.role = 'owner' and m.state = 'active'),
                      (select l.user_id from public.account_place l where l.id = v.place_id);
exception when check_violation or not_null_violation then
  raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Rights (SEC-058: no grant on the table; it is read and written only by the functions above)
-- -----------------------------------------------------------------------------------------------------
alter table public.account_addon enable row level security;
revoke all on public.account_addon from public, anon, authenticated;
create policy account_addon_require_aal2 on public.account_addon as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
revoke execute on function app.addon_rest(uuid, uuid, text), app.take_addon_search(uuid, uuid), app.subscription_addons(),
  app.fit_parts_after_addons(), app.current_addons(), staff_view.account_addons(uuid, uuid),
  staff_view.account_currency(uuid, uuid),
  staff_view.grant_addon(uuid, uuid, uuid, uuid, text, integer, bigint, text, text, uuid) from public, anon, authenticated;
grant execute on function app.current_addons() to msq_app;
grant execute on function app.fit_parts_after_addons() to msq_system;
grant execute on function staff_view.account_addons(uuid, uuid), staff_view.account_currency(uuid, uuid),
  staff_view.grant_addon(uuid, uuid, uuid, uuid, text, integer, bigint, text, text, uuid) to msq_staff;
