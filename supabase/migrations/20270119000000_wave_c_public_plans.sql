-- CR-033 (ADR-047; RULE-167, RULE-169, FR-184, FR-186, US-164, US-166, EC-338..EC-343):
--   1. The plans that visitors see on the price page.
--   2. The platform owner gives a plan free until a day, or for life.
-- No data is removed. The deployed code keeps working with it.

-- -----------------------------------------------------------------------------------------------------
-- 1. The price page
-- -----------------------------------------------------------------------------------------------------
-- SEC-100: only what a visitor may know: no code, no id, no internal plan, no discount of one customer. Of the trials only the one
-- that new accounts get.
create function app.public_plans()
returns table (kind text, account_type text, name_en text, name_ar text, trial_days integer, seat_limit integer,
               agent_limit integer, search_limit integer, task_limit integer, storage_bytes bigint, agents jsonb, prices jsonb)
language sql stable security definer set search_path = ''
as $$
  select p.kind, p.account_type, p.name_en, p.name_ar, p.trial_days, p.seat_limit, p.enabled_agent_limit,
         p.platform_search_monthly_limit, p.active_task_limit, p.storage_quota_bytes,
         (select coalesce(jsonb_agg(jsonb_build_object('en', c.name_en, 'ar', c.name_ar) order by c.position), '[]')
            from platform.catalogue_agent c
            where c.enabled and c.deleted_at is null and c.current_version is not null and c.visibility = 'all'
              and (p.all_agents or exists (select 1 from platform.plan_agent l
                                           where l.plan_id = p.id and l.catalogue_agent_id = c.id))),
         (select coalesce(jsonb_agg(jsonb_build_object(
                   'period', k.period, 'listPriceMinor', n.list_price_minor, 'discountPercent', n.discount_percent,
                   'priceMinor', n.price_minor, 'discountEndsOn', n.discount_ends_on) order by k.period), '[]')
            from (values ('month'), ('year')) k (period)
            cross join lateral platform.price_now(p.id, null, k.period, now()) n
            where p.kind = 'paid')
  from platform.plan p
  where p.archived_at is null and (p.kind = 'paid' or p.is_default_trial)
  order by p.kind = 'paid', p.account_type,
           (select min(r.amount_minor) from platform.plan_price r where r.plan_id = p.id and r.period = 'month') nulls last,
           p.created_at, p.id
$$;
revoke execute on function app.public_plans() from public, anon, authenticated;
grant execute on function app.public_plans() to msq_global;

-- -----------------------------------------------------------------------------------------------------
-- 2. Free until a day, or for life: two more periods. Their price is 0; for life has no last day.
-- -----------------------------------------------------------------------------------------------------
alter table public.account_subscription
  drop constraint account_subscription_billing_period_check,
  add constraint account_subscription_billing_period_check check (billing_period in ('month', 'year', 'free', 'lifetime')),
  add constraint account_subscription_special check (
    billing_period is null or billing_period in ('month', 'year')
    or (list_price_minor = 0 and (billing_period = 'lifetime') = (ends_at is null)));

create or replace function platform.agreed_price(p_plan uuid, p_account uuid, p_period text, p_expected bigint)
 RETURNS TABLE(list_price_minor bigint, discount_percent integer, price_minor bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_period in ('free', 'lifetime') and p_expected is null then   -- RULE-169: no price
    return query select 0::bigint, 0, 0::bigint;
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
$function$;

create or replace function staff_view.set_account_subscription(p_staff uuid, p_account uuid, p_plan uuid, p_ends_at timestamp with time zone, p_reason text, p_request uuid, p_period text, p_expected bigint)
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
  select * into v_account from app.customer_account a where a.id = p_account for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_account.state <> 'active' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  select * into v_plan from platform.plan p where p.id = p_plan and p.archived_at is null and p.account_type = v_account.type;
  if not found then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  if v_plan.kind = 'trial' then v_ends := coalesce(v_ends, now() + make_interval(days => v_plan.trial_days)); end if;
  if v_plan.kind = 'paid' then      -- one period, when no other last day is given (EC-319)
    v_ends := coalesce(v_ends, now() + case p_period when 'month' then interval '1 month' when 'year' then interval '1 year' end);
  end if;
  -- RULE-169: free until a day, or for life without a last day; only the platform owner gives them (EC-342).
  if p_period in ('free', 'lifetime') then
    if v_role <> 'platform_owner' then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
    if (p_period = 'free') = (v_ends is null) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', hint = 'RULE-169';
    end if;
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
$function$;
