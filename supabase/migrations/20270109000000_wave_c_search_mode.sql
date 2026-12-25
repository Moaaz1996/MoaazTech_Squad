-- Wave C (CR-020 revision 3; ADR-041 §1, §2, §4; RULE-131, FR-145): the web search of each agent, and the usage of all accounts.
--   1. `agent.web_search_mode`: automatic (the default), the AI provider's own search, the platform's search, or off.
--   2. Searches the AI provider makes on the customer's key are counted for information. They never count against the limit.
--   3. API-209: the searches of every account in a month, for staff with `usage.view`. Numbers only (RULE-116).
--   4. The usual currency of an account: riyal in Asia and Africa, else euro (owner decision, 2026-12-25).
-- Additive: nothing is dropped.

-- 1. The mode is a setting of the account (ADR-029), like the model and the colour. API-211 lets only its owner and admins write it.
alter table public.agent add column web_search_mode text not null default 'auto'
  constraint agent_web_search_mode_check check (web_search_mode in ('auto', 'provider', 'platform', 'off'));
comment on column public.agent.web_search_mode is
  'RULE-131: auto = the search of the AI provider when the model has one, otherwise the search of the platform.';
grant update (web_search_mode) on public.agent to msq_app;

-- 2. Provider searches
alter table public.account_search_usage add column provider_used integer not null default 0 check (provider_used >= 0);

create function app.count_provider_searches(p_now timestamptz, p_searches integer) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := app.current_account();
begin
  if v_account is null or p_searches is null or p_searches not between 1 and 100 then
    raise exception 'count_provider_searches: an account and 1 to 100 searches' using errcode = '22023';
  end if;
  insert into public.account_search_usage as u (account_id, period_start, provider_used)
  values (v_account, app.month_start(p_now), p_searches)
  on conflict (account_id, period_start) do update set provider_used = u.provider_used + excluded.provider_used;
end
$$;

-- API-210, for the owner and the admins; null for a member.
create function app.current_provider_searches(p_now timestamptz) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce((select u.provider_used from public.account_search_usage u
                   where u.account_id = (select app.current_account()) and u.period_start = app.month_start(p_now)), 0)
  where (select app.current_member_role()) in ('owner', 'admin')
$$;

-- 3. API-209. The limit of an earlier month is not kept: it shows the limit of today with the add-on searches used in that month.
create function app.search_usage_of_month(p_month date)
returns table (account_id uuid, platform_used integer, platform_limit integer, addon_remaining integer, provider_used integer,
               limit_reached_at timestamptz, share integer)
language sql stable security definer set search_path = ''
as $$
  select l.account_id, l.platform_used, l.total, l.rest, l.provider_used, l.limit_reached_at,
         case when l.platform_used = 0 then 0 when l.total <= 0 then 100
              else least(100, floor(l.platform_used * 100.0 / l.total))::int end
  from (select u.*, r.rest,
               e.platform_search_monthly_limit
                 - case when p_month = app.month_start(now()) then 0 else r.rest + coalesce(n.addon_used, 0) - u.addon_used end as total
        from public.account_search_usage u
        cross join lateral app.account_entitlements(u.account_id) e
        cross join lateral (select app.addon_rest(u.account_id, null, 'searches') as rest) r
        left join public.account_search_usage n on n.account_id = u.account_id and n.period_start = app.month_start(now())
        where u.period_start = p_month and u.platform_used + u.provider_used > 0) l
$$;

create function staff_view.search_usage(p_staff uuid, p_month date, p_at_least integer, p_after jsonb, p_limit integer)
returns table (account_id uuid, account_type text, account_name text, plan_name_en text, plan_name_ar text, platform_used integer,
               platform_limit integer, addon_remaining integer, provider_used integer, limit_reached_at timestamptz, share integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'usage.view');
  return query
    select a.id, a.type::text, a.name::text, n.plan_name_en, n.plan_name_ar, u.platform_used, u.platform_limit,
           u.addon_remaining, u.provider_used, u.limit_reached_at, u.share
    from app.search_usage_of_month(p_month) u
    join public.account a on a.id = u.account_id
    left join lateral app.account_subscription_now(a.id) n on true
    where u.share >= coalesce(p_at_least, 0)
      and (p_after is null
           or (-u.share, -u.platform_used, a.id) > (-(p_after ->> 's')::int, -(p_after ->> 'n')::int, (p_after ->> 'a')::uuid))
    order by u.share desc, u.platform_used desc, a.id
    limit p_limit;
end
$$;

create function staff_view.search_usage_totals(p_staff uuid, p_month date)
returns table (platform_used bigint, provider_used bigint, at_limit bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'usage.view');
  return query
    select coalesce(sum(u.platform_used), 0)::bigint, coalesce(sum(u.provider_used), 0)::bigint,
           count(*) filter (where u.share >= 100)
    from app.search_usage_of_month(p_month) u;
end
$$;

-- 4. The place comes from the time zone of the account's owner; an account has no address. Without one it is the riyal.
create or replace function staff_view.account_currency(p_staff uuid, p_account uuid) returns text
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'accounts.limits');
  return case when exists (select 1 from app.member_preferences(app.account_owner(p_account), p_account) p
                           where p.time_zone !~ '^(Asia|Africa|Indian)/') then 'EUR' else 'SAR' end;
end
$$;

revoke execute on function app.count_provider_searches(timestamptz, integer), app.current_provider_searches(timestamptz),
  app.search_usage_of_month(date), staff_view.search_usage(uuid, date, integer, jsonb, integer),
  staff_view.search_usage_totals(uuid, date) from public, anon, authenticated;
grant execute on function app.count_provider_searches(timestamptz, integer), app.current_provider_searches(timestamptz) to msq_app;
grant execute on function staff_view.search_usage(uuid, date, integer, jsonb, integer), staff_view.search_usage_totals(uuid, date)
  to msq_staff;
