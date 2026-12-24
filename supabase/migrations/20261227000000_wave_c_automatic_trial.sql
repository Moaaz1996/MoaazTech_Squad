-- =====================================================================================================
-- CR-021 `wave_c_automatic_trial` (ADR-040 §7; SEC-090). US-103, US-127; FR-119, FR-130, FR-146; RULE-101, RULE-120,
-- RULE-132, RULE-138; EC-252..EC-255. Design: data-model.md §2.12.4.
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. One transaction (`supabase db push` does this).
--
-- What it does (additive: no table, column or function is dropped, no customer row changes):
--   1. `platform.setting` (one row): the switch "start new accounts automatically" (on) and the daily limit (50).
--   2. `platform.automatic_trial`: one row per login that got its trial by itself; nobody gets a second one.
--   3. `app.start_automatic_trial()`: called by the sign-up, in the transaction that creates the personal account.
--   4. `staff_view`: read the settings (any staff member), change them (platform owner, with a reason, in the audit log).
--   5. `app.account_entitlements()` is replaced: an account without a plan may have 10 enabled agents instead of 1, so a
--      sign-up also works when there is no default trial plan (EC-255).
--   6. The plan "Trial – organization" is archived: teams are always paid (RULE-138). An organization that is on it keeps
--      it until its end.
--
-- The deployed code keeps working with it: it does not call the new functions, so new accounts wait as before. An
-- organization that still waits cannot be activated until a paid plan exists (`CONFLICT`).
-- Rollback: restore `app.account_entitlements` from 20261226000000, set the archived plan back (`archived_at = null,
-- is_default_trial = true`), then drop the three functions, the view and the two tables. Prefer a forward fix, or turn the
-- switch off.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Settings of the whole platform, and who already had an automatic trial
-- -----------------------------------------------------------------------------------------------------
create table platform.setting (
  id                        boolean primary key default true check (id),
  automatic_trial_start     boolean not null default true,
  automatic_trials_per_day  integer not null default 50 check (automatic_trials_per_day between 0 and 10000),
  updated_at                timestamptz not null default now(),
  updated_by_staff_id       uuid             -- no foreign key, as in account_subscription
);
insert into platform.setting default values;

-- The row stays when the account is deleted and goes with the login (EC-252).
create table platform.automatic_trial (
  user_id     uuid primary key references identity.login (user_id) on delete cascade,
  account_id  uuid not null,
  started_at  timestamptz not null default now()
);
create index automatic_trial_started_idx on platform.automatic_trial (started_at);

alter table platform.setting enable row level security;
alter table platform.automatic_trial enable row level security;

create function app.automatic_trials_today() returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from platform.automatic_trial t
  where t.started_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
$$;

-- -----------------------------------------------------------------------------------------------------
-- 2. The start (RULE-120). Only for a personal account that was never activated and never had a plan, so a state set by
--    staff is never changed (SEC-079). `outcome` is for the log of the caller; anything but `started` changed nothing and
--    the account waits. A failure never stops the sign-up (EC-255): the block below undoes only its own writes.
-- -----------------------------------------------------------------------------------------------------
create function app.start_automatic_trial(p_account uuid) returns table (outcome text, trial_ends_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_setting platform.setting;
  v_plan platform.plan;
  v_user uuid;
  v_ends timestamptz;
begin
  select * into v_setting from platform.setting;
  if not coalesce(v_setting.automatic_trial_start, false) then
    return query select 'switched_off', null::timestamptz;
    return;
  end if;

  perform 1 from public.account a
    where a.id = p_account and a.type = 'individual' and a.state = 'read_only' and a.activated_at is null
      and not exists (select 1 from public.account_subscription s where s.account_id = a.id)
    for update;
  if not found then
    return query select 'not_new', null::timestamptz;
    return;
  end if;
  select m.user_id into v_user from public.membership m
    where m.account_id = p_account and m.role = 'owner' and m.state = 'active';
  if v_user is null or exists (select 1 from platform.automatic_trial t where t.user_id = v_user) then
    return query select 'not_new', null::timestamptz;
    return;
  end if;

  select * into v_plan from platform.plan p
    where p.account_type = 'individual' and p.is_default_trial and p.archived_at is null;
  if not found then
    return query select 'no_plan', null::timestamptz;
    return;
  end if;

  -- One at a time from here to the end of the transaction, so the daily limit holds for sign-ups at the same moment.
  perform pg_advisory_xact_lock(hashtext('automatic-trial'));
  if app.automatic_trials_today() >= v_setting.automatic_trials_per_day then
    return query select 'daily_limit', null::timestamptz;
    return;
  end if;

  v_ends := now() + make_interval(days => v_plan.trial_days);
  insert into platform.automatic_trial (user_id, account_id) values (v_user, p_account);
  insert into public.account_subscription (account_id, plan_id, status, starts_at, ends_at, reason)
    values (p_account, v_plan.id, 'trial', now(), v_ends, 'Automatic trial at sign-up (RULE-120)');
  update public.account a
    set state = 'active', state_changed_at = now(), activated_at = now(), updated_at = now()
    where a.id = p_account;
  return query select 'started', v_ends;
exception when others then
  raise warning 'automatic trial failed: %', sqlstate;
  return query select 'failed', null::timestamptz;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. The portal (API-226, API-227)
-- -----------------------------------------------------------------------------------------------------
create view staff_view.platform_setting with (security_barrier = true) as
select s.automatic_trial_start, s.automatic_trials_per_day, app.automatic_trials_today() as automatic_trials_today
from platform.setting s;

-- Null keeps a value. Applies to accounts created afterwards; no existing account is touched (EC-253).
create function staff_view.set_platform_setting(p_staff uuid, p_start boolean, p_per_day integer, p_reason text,
                                                p_request uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'settings.change');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_old platform.setting;
  v_new platform.setting;
begin
  if v_role <> 'platform_owner' then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_old from platform.setting for update;
  update platform.setting s
    set automatic_trial_start = coalesce(p_start, s.automatic_trial_start),
        automatic_trials_per_day = coalesce(p_per_day, s.automatic_trials_per_day),
        updated_at = now(), updated_by_staff_id = p_staff
    returning * into v_new;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, before, after, reason, request_id)
  values (p_staff, v_role, 'setting.change',
          jsonb_build_object('automaticTrialStart', v_old.automatic_trial_start,
                             'automaticTrialsPerDay', v_old.automatic_trials_per_day),
          jsonb_build_object('automaticTrialStart', v_new.automatic_trial_start,
                             'automaticTrialsPerDay', v_new.automatic_trials_per_day),
          v_reason, p_request);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. Grants
-- -----------------------------------------------------------------------------------------------------
revoke execute on function app.start_automatic_trial(uuid), app.automatic_trials_today(),
  staff_view.set_platform_setting(uuid, boolean, integer, text, uuid) from public, anon, authenticated;
grant execute on function app.start_automatic_trial(uuid) to msq_system;
grant select on staff_view.platform_setting to msq_staff;
grant execute on function staff_view.set_platform_setting(uuid, boolean, integer, text, uuid) to msq_staff;
-- Inside the view it runs with the reader's right to execute it; it returns one number.
grant execute on function app.automatic_trials_today() to msq_staff;

-- -----------------------------------------------------------------------------------------------------
-- 5. An account without any plan (it cannot act). As before, except that the agent limit without a plan is 10 instead of 1:
--    the catalogue agents of a new account are switched on, and with 1 a sign-up failed while there was no default trial
--    plan (EC-255, RULE-067).
-- -----------------------------------------------------------------------------------------------------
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
-- 6. Teams are always paid (RULE-138)
-- -----------------------------------------------------------------------------------------------------
update platform.plan set archived_at = now(), is_default_trial = false where code = 'trial-organization';
