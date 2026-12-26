-- Wave C (CR-027; ADR-040 §10; RULE-159, RULE-160; US-156, US-157; API-172, API-204..API-207, API-248): prices and discounts.
--   1. `platform.plan_price`: what a paid plan costs for a month and for a year, in US cents. No row: no price.
--   2. `platform.discount`: a percentage with a first and a last day (clock in Riyadh), for a plan or for one account.
--   3. `platform.price_now`: the one place that computes a price. The better discount counts, they are never added.
--   4. A subscription keeps the period, the normal price, the percentage and the price that were agreed.
--   5. Giving a paid plan needs its period and the price that was shown; when that is no longer right nothing is given.
-- Replaces two functions of `staff_view` that get more parameters. No data is removed. Rollback: drop the new functions, put back
-- the functions and views of 20261226000000, 20270103000000 and 20270104000000, then drop the two tables and the four columns.

-- -----------------------------------------------------------------------------------------------------
-- 1. Prices and discounts
-- -----------------------------------------------------------------------------------------------------
create table platform.plan_price (
  plan_id       uuid not null references platform.plan (id) on delete cascade,
  period        text not null check (period in ('month', 'year')),
  amount_minor  bigint not null check (amount_minor between 0 and 1000000000),
  updated_at    timestamptz not null default now(),
  primary key (plan_id, period)
);

create table platform.discount (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid unique references platform.plan (id) on delete cascade,
  account_id  uuid unique references public.account (id) on delete cascade,
  percent     integer not null check (percent between 1 and 100),
  applies_to  text not null default 'both' check (applies_to in ('month', 'year', 'both')),
  starts_on   date not null,
  ends_on     date not null,
  created_by  uuid not null,               -- no foreign key: a staff identity never blocks or joins customer rows
  created_at  timestamptz not null default now(),
  constraint discount_target check (num_nonnulls(plan_id, account_id) = 1),
  constraint discount_account_both check (account_id is null or applies_to = 'both'),
  constraint discount_days check (ends_on >= starts_on)
);
alter table platform.plan_price enable row level security;
alter table platform.discount enable row level security;

-- -----------------------------------------------------------------------------------------------------
-- 2. The price (RULE-160, EC-317..EC-319). No row when the plan has no price for the period. `p_account` null: for everybody.
-- -----------------------------------------------------------------------------------------------------
create function platform.price_now(p_plan uuid, p_account uuid, p_period text, p_at timestamptz)
returns table (list_price_minor bigint, discount_percent integer, discount_source text, discount_ends_on date, price_minor bigint)
language sql stable security definer set search_path = ''
as $$
  select r.amount_minor, coalesce(d.percent, 0), d.source, d.ends_on,
         round(r.amount_minor * (100 - coalesce(d.percent, 0)) / 100.0)::bigint
  from platform.plan_price r
  left join lateral (
    select x.percent, x.ends_on, case when x.account_id is null then 'plan' else 'account' end as source
    from platform.discount x
    where (x.plan_id = r.plan_id or x.account_id = p_account)
      and x.applies_to in (r.period, 'both')
      and (p_at at time zone 'Asia/Riyadh')::date between x.starts_on and x.ends_on
    order by x.percent desc, x.ends_on desc, x.id
    limit 1) d on true
  where r.plan_id = p_plan and r.period = p_period
$$;

-- The prices of a plan with the discount that runs now, for the portal: a month, then a year.
create function platform.prices_json(p_plan uuid, p_account uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'planId', p_plan, 'period', k.period, 'listPriceMinor', n.list_price_minor, 'discountPercent', n.discount_percent,
           'discountSource', n.discount_source, 'discountEndsOn', n.discount_ends_on, 'priceMinor', n.price_minor)
         order by k.period), '[]')
  from (values ('month'), ('year')) k(period)
  cross join lateral platform.price_now(p_plan, p_account, k.period, now()) n
$$;

-- What the staff member and the customer agree on: refused when the shown price is no longer right (EC-316, EC-318).
create function platform.agreed_price(p_plan uuid, p_account uuid, p_period text, p_expected bigint)
returns table (list_price_minor bigint, discount_percent integer, price_minor bigint)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_kind text;
  v record;
begin
  -- A change of the price or the discount of the plan waits for this, or this waits for the change.
  select p.kind into v_kind from platform.plan p where p.id = p_plan for share;
  if v_kind is distinct from 'paid' then
    if num_nonnulls(p_period, p_expected) > 0 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-159';
    end if;
    return;
  end if;
  if num_nulls(p_period, p_expected) > 0 or p_period not in ('month', 'year') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-159';
  end if;
  select * into v from platform.price_now(p_plan, p_account, p_period, now());
  if not found then raise exception 'PRICE_MISSING' using errcode = 'P0001'; end if;
  if v.price_minor <> p_expected then raise exception 'PRICE_CHANGED' using errcode = 'P0001'; end if;
  return query select v.list_price_minor, v.discount_percent, v.price_minor;
end
$$;

-- Puts a discount in the place of the one there is; null takes it away. Its first day may be past, its last day may not.
create function platform.put_discount(p_staff uuid, p_plan uuid, p_account uuid, p_value jsonb) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from platform.discount d where d.plan_id = p_plan or d.account_id = p_account;
  if p_value is null or p_value = 'null'::jsonb then return; end if;
  if (p_value ->> 'ends_on')::date < (now() at time zone 'Asia/Riyadh')::date then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-160';
  end if;
  insert into platform.discount (plan_id, account_id, percent, applies_to, starts_on, ends_on, created_by)
  values (p_plan, p_account, (p_value ->> 'percent')::int, coalesce(p_value ->> 'applies_to', 'both'),
          (p_value ->> 'starts_on')::date, (p_value ->> 'ends_on')::date, p_staff);
end
$$;

-- For the audit log, as a person reads it.
create function platform.discount_text(p_plan uuid, p_account uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select d.percent || '% (' || case d.applies_to when 'both' then 'month, year' else d.applies_to end || ') '
         || d.starts_on || ' - ' || d.ends_on
  from platform.discount d where d.plan_id = p_plan or d.account_id = p_account
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. The plans in the portal (API-204..API-206)
-- -----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION platform.plan_json(p_plan uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select to_jsonb(p) - array['id', 'created_at', 'updated_at'] || jsonb_build_object('agents', (
    select coalesce(jsonb_agg(c.slug order by l.position), '[]') from platform.plan_agent l
    join platform.catalogue_agent c on c.id = l.catalogue_agent_id where l.plan_id = p.id),
    'discount', platform.discount_text(p.id, null))
    || (select coalesce(jsonb_object_agg('price_' || r.period, to_char(r.amount_minor / 100.0, 'FM999999990.00') || ' USD'), '{}')
        from platform.plan_price r where r.plan_id = p.id)
  from platform.plan p where p.id = p_plan
$function$
;

CREATE OR REPLACE FUNCTION staff_view.save_plan(p_staff uuid, p_plan uuid, p_values jsonb, p_reason text, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_values ? 'prices' or jsonb_typeof(p_values -> 'discount') = 'object' then           -- RULE-159: paid plans only
    if v.kind <> 'paid' then raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-159'; end if;
  end if;
  if p_values ? 'prices' then
    delete from platform.plan_price r where r.plan_id = v.id and p_values -> 'prices' ? r.period;
    insert into platform.plan_price (plan_id, period, amount_minor)
      select v.id, k.key, k.value::bigint from jsonb_each_text(p_values -> 'prices') k where k.value is not null;
  end if;
  if p_values ? 'discount' then perform platform.put_discount(p_staff, v.id, null, p_values -> 'discount'); end if;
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
$function$
;

create or replace view staff_view.plan_list with (security_barrier = true) as
 SELECT id,
    code,
    name_en,
    name_ar,
    kind,
    account_type,
    trial_days,
    is_default_trial,
    seat_limit,
    enabled_agent_limit,
    invitations_per_day,
    storage_quota_bytes,
    active_task_limit,
    platform_search_monthly_limit,
    archived_at,
    created_at,
    updated_at,
    ( SELECT (count(*))::integer AS count
           FROM public.account_subscription s
          WHERE ((s.plan_id = p.id) AND (s.status = ANY (ARRAY['trial'::text, 'active'::text])) AND ((s.ends_at IS NULL) OR (s.ends_at > now())))) AS account_count,
    all_agents,
    ( SELECT COALESCE(array_agg(l.catalogue_agent_id ORDER BY l."position"), '{}'::uuid[]) AS "coalesce"
           FROM platform.plan_agent l
          WHERE (l.plan_id = p.id)) AS agent_ids,
    monthly_token_limit,
    is_offered,
    ( SELECT jsonb_build_object('month', max(r.amount_minor) FILTER (WHERE r.period = 'month'),
                                'year', max(r.amount_minor) FILTER (WHERE r.period = 'year'))
           FROM platform.plan_price r
          WHERE (r.plan_id = p.id)) AS prices,
    ( SELECT jsonb_build_object('percent', d.percent, 'appliesTo', d.applies_to, 'startsOn', d.starts_on, 'endsOn', d.ends_on)
           FROM platform.discount d
          WHERE (d.plan_id = p.id)) AS discount,
    platform.prices_json(id, null) AS prices_now
   FROM platform.plan p;

-- -----------------------------------------------------------------------------------------------------
-- 4. The discount of one customer (API-248) and the prices this customer has now
-- -----------------------------------------------------------------------------------------------------
create function staff_view.set_account_discount(p_staff uuid, p_account uuid, p_discount jsonb, p_reason text, p_request uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := platform.require_platform_owner(p_staff);
  v_account public.account;
  v_before text;
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_account from public.account a where a.id = p_account for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  v_before := platform.discount_text(null, p_account);
  if v_account.state = 'deleting' and p_discount is not null then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  if p_discount is null and v_before is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform platform.put_discount(p_staff, null, p_account, p_discount);
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, before, after, reason,
                                    request_id)
  values (p_staff, v_role, 'discount.change', v_account.region, p_account, jsonb_build_object('discount', v_before),
          jsonb_build_object('discount', platform.discount_text(null, p_account)), btrim(p_reason), p_request);
exception when check_violation or not_null_violation then
  raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
end
$$;

create function staff_view.account_prices(p_staff uuid, p_account uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'accounts.limits');
  return (
    select jsonb_build_object(
      'discount', (select jsonb_build_object('percent', d.percent, 'startsOn', d.starts_on, 'endsOn', d.ends_on)
                   from platform.discount d where d.account_id = a.id),
      'prices', (select coalesce(jsonb_agg(x.value order by p.code, x.ordinality), '[]')
                 from platform.plan p
                 cross join lateral jsonb_array_elements(platform.prices_json(p.id, a.id)) with ordinality x
                 where p.account_type = a.type and p.kind = 'paid' and p.archived_at is null))
    from public.account a where a.id = p_account);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. A subscription keeps what was agreed (EC-315). Null for trials, the internal plan and everything from before.
-- -----------------------------------------------------------------------------------------------------
alter table public.account_subscription
  add column billing_period text check (billing_period in ('month', 'year')),
  add column list_price_minor bigint check (list_price_minor >= 0),
  add column discount_percent integer check (discount_percent between 0 and 100),
  add column price_minor bigint check (price_minor >= 0),
  add constraint account_subscription_price check (
    num_nonnulls(billing_period, list_price_minor, discount_percent, price_minor) in (0, 4) and price_minor <= list_price_minor);
comment on column public.account_subscription.price_minor is 'RULE-159: US cents for the whole period, as agreed. The app role cannot read it.';

-- The owner of the open account sees the own price; everybody else gets no row.
create function app.current_subscription_price()
returns table (billing_period text, list_price_minor bigint, discount_percent integer, price_minor bigint)
language sql stable security definer set search_path = ''
as $$
  select s.billing_period, s.list_price_minor, s.discount_percent, s.price_minor
  from app.account_subscription_now((select app.current_account())) n
  join public.account_subscription s on s.id = n.id
  where s.billing_period is not null and (select app.current_member_role()) = 'owner'
$$;

create function platform.agreed_json(p_period text, p_list bigint, p_percent integer, p_price bigint) returns jsonb
language sql immutable set search_path = ''
as $$
  select case when p_period is null then '{}'::jsonb else jsonb_build_object(
    'period', p_period, 'price', to_char(p_price / 100.0, 'FM999999990.00') || ' USD',
    'normalPrice', to_char(p_list / 100.0, 'FM999999990.00') || ' USD', 'discountPercent', p_percent) end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Give a plan (API-172, API-207): with the period and the shown price of a paid one
-- -----------------------------------------------------------------------------------------------------
drop function staff_view.set_account_subscription(uuid, uuid, uuid, timestamptz, text, uuid);
drop function staff_view.set_account_state(uuid, uuid, text, uuid, text, uuid);

CREATE FUNCTION staff_view.set_account_subscription(p_staff uuid, p_account uuid, p_plan uuid, p_ends_at timestamp with time zone, p_reason text, p_request uuid,
                                                    p_period text, p_expected bigint)
 RETURNS TABLE(owner_user_id uuid, plan_name_en text, plan_name_ar text, ends_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.limits');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account public.account;
  v_plan platform.plan;
  v_ends timestamptz := p_ends_at;
  v_before jsonb;
  v_price record;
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
  if v_plan.kind = 'paid' then      -- one period, when no other last day is given (EC-319)
    v_ends := coalesce(v_ends, now() + case p_period when 'month' then interval '1 month' when 'year' then interval '1 year' end);
  end if;
  if v_ends <= now() then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  if v_role <> 'platform_owner' and (v_plan.kind <> 'paid' or v_ends is null or v_ends > now() + interval '12 months') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_price from platform.agreed_price(v_plan.id, p_account, p_period, p_expected);

  select jsonb_build_object('plan', p.code, 'status', s.status, 'endsAt', s.ends_at) into v_before
    from app.account_subscription_now(p_account) s join platform.plan p on p.id = s.plan_id;
  update public.account_subscription s
    set status = case when s.ends_at <= now() then 'expired' else 'cancelled' end
    where s.account_id = p_account and s.status in ('trial', 'active');
  insert into public.account_subscription (account_id, plan_id, status, starts_at, ends_at, set_by_staff_id, reason, created_at,
                                           billing_period, list_price_minor, discount_percent, price_minor)
  values (p_account, v_plan.id, case v_plan.kind when 'trial' then 'trial' else 'active' end, now(), v_ends, p_staff, v_reason,
          clock_timestamp(), p_period, v_price.list_price_minor, v_price.discount_percent, v_price.price_minor);
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, before, after, reason,
                                    request_id)
  values (p_staff, v_role, 'subscription.change', v_account.region, p_account, v_before,
          jsonb_build_object('plan', v_plan.code, 'endsAt', v_ends)
            || platform.agreed_json(p_period, v_price.list_price_minor, v_price.discount_percent, v_price.price_minor), v_reason, p_request);
  return query select (select m.user_id from public.membership m
                       where m.account_id = p_account and m.role = 'owner' and m.state = 'active'),
                      v_plan.name_en, v_plan.name_ar, v_ends;
end
$function$
;

CREATE FUNCTION staff_view.set_account_state(p_staff uuid, p_account uuid, p_state text, p_plan uuid, p_reason text, p_request uuid,
                                             p_period text, p_expected bigint)
 RETURNS TABLE(owner_user_id uuid, previous_state text, plan_started boolean, trial_ends_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.state');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account public.account;
  v_plan platform.plan;
  v_ends timestamptz;
  v_started boolean := false;
  v_price record;
begin
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_account from public.account a where a.id = p_account for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_account.state = 'deleting' or p_state is null or p_state not in ('active', 'read_only', 'deactivated')
     or p_state = v_account.state then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if p_state = 'active' and not exists (select 1 from public.account_subscription s where s.account_id = p_account
       and (v_account.upgraded_at is null or s.created_at >= v_account.upgraded_at)) then
    select * into v_plan from platform.plan p
      where p.archived_at is null and p.account_type = v_account.type
        and case when p_plan is null then p.is_default_trial else p.id = p_plan end;
    if not found then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
    if v_plan.kind <> 'trial' and v_role <> 'platform_owner' then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    v_ends := now() + make_interval(days => v_plan.trial_days);   -- null for the internal plan
    if v_plan.kind = 'paid' then
      v_ends := now() + case p_period when 'month' then interval '1 month' when 'year' then interval '1 year' end;
    end if;
    select * into v_price from platform.agreed_price(v_plan.id, p_account, p_period, p_expected);
    insert into public.account_subscription (account_id, plan_id, status, starts_at, ends_at, set_by_staff_id, reason,
                                             billing_period, list_price_minor, discount_percent, price_minor)
    values (p_account, v_plan.id, case v_plan.kind when 'trial' then 'trial' else 'active' end, now(), v_ends, p_staff,
            v_reason, p_period, v_price.list_price_minor, v_price.discount_percent, v_price.price_minor);
    v_started := true;
  elsif num_nonnulls(p_plan, p_period, p_expected) > 0 then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  update public.account a
    set state = p_state, state_changed_at = now(), updated_at = now(),
        activated_at = case when p_state = 'active' then coalesce(a.activated_at, now()) else a.activated_at end
    where a.id = p_account;

  if p_state = 'deactivated' then   -- RULE-123, EC-210: nobody opens it; running answers stop
    update ops.user_session s set revoked_at = now() where s.account_id = p_account and s.revoked_at is null;
    update public.chat_turn t set stop_requested = true
      where t.account_id = p_account and t.status in ('running', 'stopping');
  end if;

  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, before, after, reason,
                                    request_id)
  values (p_staff, v_role, 'account.state_change', v_account.region, p_account,
          jsonb_build_object('state', v_account.state),
          jsonb_build_object('state', p_state)
            || case when v_started then jsonb_build_object('plan', v_plan.code, 'endsAt', v_ends)
                 || platform.agreed_json(p_period, v_price.list_price_minor, v_price.discount_percent, v_price.price_minor)
                 else '{}'::jsonb end,
          v_reason, p_request);

  return query select (select m.user_id from public.membership m
                       where m.account_id = p_account and m.role = 'owner' and m.state = 'active'),
                      v_account.state, v_started, case when v_plan.kind = 'trial' then v_ends end;
end
$function$
;

create or replace view staff_view.account_summary with (security_barrier = true) as
 SELECT a.id AS account_id,
    a.type,
        CASE
            WHEN (a.type = 'organization'::text) THEN a.name
            ELSE NULL::text
        END AS name,
    a.region,
    a.state,
    a.created_at,
    a.activated_at,
    a.state_changed_at,
    a.delete_after,
    m.user_id AS owner_user_id,
    u.email AS owner_email,
    s.plan_id,
    s.plan_name_en,
    s.plan_name_ar,
    COALESCE(s.status, 'none'::text) AS subscription_status,
    COALESCE(s.live, false) AS subscription_live,
    s.starts_at AS subscription_starts_at,
    s.ends_at AS subscription_ends_at,
    o.billing_period,
    o.list_price_minor,
    o.discount_percent,
    o.price_minor
   FROM ((((public.account a
     LEFT JOIN public.membership m ON (((m.account_id = a.id) AND (m.role = 'owner'::text) AND (m.state = 'active'::text))))
     LEFT JOIN public.app_user u ON ((u.id = m.user_id)))
     LEFT JOIN LATERAL app.account_subscription_now(a.id) s(id, plan_id, plan_kind, plan_name_en, plan_name_ar, status, live, starts_at, ends_at) ON (true))
     LEFT JOIN public.account_subscription o ON ((o.id = s.id)));

-- -----------------------------------------------------------------------------------------------------
-- 7. Who may call what
-- -----------------------------------------------------------------------------------------------------
revoke execute on function platform.price_now(uuid, uuid, text, timestamptz), platform.prices_json(uuid, uuid),
  platform.agreed_price(uuid, uuid, text, bigint), platform.put_discount(uuid, uuid, uuid, jsonb),
  platform.discount_text(uuid, uuid), platform.agreed_json(text, bigint, integer, bigint),
  staff_view.set_account_discount(uuid, uuid, jsonb, text, uuid), staff_view.account_prices(uuid, uuid),
  staff_view.set_account_subscription(uuid, uuid, uuid, timestamptz, text, uuid, text, bigint),
  staff_view.set_account_state(uuid, uuid, text, uuid, text, uuid, text, bigint), app.current_subscription_price()
  from public, anon, authenticated;
grant execute on function staff_view.set_account_discount(uuid, uuid, jsonb, text, uuid), staff_view.account_prices(uuid, uuid),
  staff_view.set_account_subscription(uuid, uuid, uuid, timestamptz, text, uuid, text, bigint),
  staff_view.set_account_state(uuid, uuid, text, uuid, text, uuid, text, bigint) to msq_staff;
-- `staff_view.plan_list` calls it.
grant execute on function platform.prices_json(uuid, uuid) to msq_staff;
grant execute on function app.current_subscription_price() to msq_app;
