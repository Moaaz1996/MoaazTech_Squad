-- CR-020 C8, first part (RULE-131, RULE-157; ADR-041 §3). The platform's web searches are counted and stop at the limit.
--   1. `account_search_usage`: the searches of an account in a calendar month (UTC). The lock of its row puts the searches of
--      one account one after the other, so no two of them can take the last one (SEC-083).
--   2. `ops.search_reservation`: one row for each search, so a failed one is given back once, to the same place and month.
--   3. A personal account stops at the limit of its plan; a member at the own part, and everybody at the total of the team.
-- Additive. Rollback: drop the three functions, then the two tables.

create table public.account_search_usage (
  account_id        uuid not null references public.account (id) on delete cascade,
  period_start      date not null,
  platform_used     integer not null default 0 check (platform_used >= 0),
  limit_reached_at  timestamptz,
  primary key (account_id, period_start)
);

create table ops.search_reservation (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.account (id) on delete cascade,
  place_id      uuid references public.account_place (id) on delete cascade,      -- null: a personal account
  period_start  date not null,
  released_at   timestamptz,
  created_at    timestamptz not null
);
create index search_reservation_account_idx on ops.search_reservation (account_id, created_at);
create index search_reservation_place_idx on ops.search_reservation (place_id);

/**
 * Before a search of the person of the request. Answers the id of the reservation, or why there is no search left: `own` =
 * the limit of the person (the plan of a personal account, the part of a member), `team` = the total of the team.
 */
create function app.reserve_platform_search(p_now timestamptz) returns table (reservation_id uuid, refused text)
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
begin
  if v_account is null or not app.account_writable(v_account) then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  insert into public.account_search_usage (account_id, period_start) values (v_account, v_period) on conflict do nothing;
  select u.platform_used into v_used from public.account_search_usage u
    where u.account_id = v_account and u.period_start = v_period for update;

  select a.type = 'organization', e.platform_search_monthly_limit into v_team, v_limit
    from public.account a cross join app.account_entitlements(a.id) e where a.id = v_account;
  -- The total first: when the team has none left, a bigger part would not help.
  if v_used >= v_limit then
    update public.account_search_usage u set limit_reached_at = coalesce(u.limit_reached_at, p_now)
      where u.account_id = v_account and u.period_start = v_period;
    return query select null::uuid, case when v_team then 'team' else 'own' end;
    return;
  end if;
  if v_team then
    select l.id, p.search_part - coalesce(u.platform_searches, 0) into v_place, v_part
      from public.account_place l
      join app.place_parts(v_account) p on p.place_id = l.id
      left join public.account_place_usage u on u.place_id = l.id and u.period_start = v_period
      where l.account_id = v_account and l.user_id = (select app.current_user_id()) and l.closed_at is null;
    if coalesce(v_part, 0) <= 0 then
      return query select null::uuid, 'own'::text;
      return;
    end if;
  end if;

  update public.account_search_usage u set platform_used = u.platform_used + 1
    where u.account_id = v_account and u.period_start = v_period;
  if v_team then
    insert into public.account_place_usage as u (place_id, account_id, period_start, platform_searches)
      values (v_place, v_account, v_period, 1)
      on conflict (place_id, period_start) do update set platform_searches = u.platform_searches + 1;
  end if;
  delete from ops.search_reservation r where r.account_id = v_account and r.created_at < p_now - interval '90 days';
  return query
    insert into ops.search_reservation as r (account_id, place_id, period_start, created_at)
      values (v_account, v_place, v_period, p_now) returning r.id, null::text;
end
$$;

-- A search that failed is not counted. Only once, and only for the account of the request.
create function app.release_platform_search(p_reservation uuid, p_now timestamptz) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v record;
begin
  update ops.search_reservation r set released_at = p_now
    where r.id = p_reservation and r.account_id = (select app.current_account()) and r.released_at is null
    returning r.account_id, r.place_id, r.period_start into v;
  if not found then return false; end if;
  update public.account_search_usage u set platform_used = greatest(u.platform_used - 1, 0), limit_reached_at = null
    where u.account_id = v.account_id and u.period_start = v.period_start;
  update public.account_place_usage u set platform_searches = greatest(u.platform_searches - 1, 0)
    where u.place_id = v.place_id and u.period_start = v.period_start;
  return true;
end
$$;

-- API-210: the searches of this month and the limit of the account, for its owner and the admins of a team. Numbers only.
create function app.current_search_usage(p_now timestamptz)
returns table (period_start date, platform_used integer, platform_limit integer, limit_reached_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select app.month_start(p_now), coalesce(u.platform_used, 0), e.platform_search_monthly_limit, u.limit_reached_at
  from app.account_entitlements((select app.current_account())) e
  left join public.account_search_usage u
    on u.account_id = (select app.current_account()) and u.period_start = app.month_start(p_now)
  where (select app.current_member_role()) in ('owner', 'admin')
$$;

alter table public.account_search_usage enable row level security;
alter table ops.search_reservation enable row level security;
revoke all on public.account_search_usage, ops.search_reservation from public, anon, authenticated;
create policy account_search_usage_require_aal2 on public.account_search_usage as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
revoke execute on function app.reserve_platform_search(timestamptz), app.release_platform_search(uuid, timestamptz),
  app.current_search_usage(timestamptz) from public, anon, authenticated;
grant execute on function app.reserve_platform_search(timestamptz), app.release_platform_search(uuid, timestamptz),
  app.current_search_usage(timestamptz) to msq_app;
