-- =====================================================================================================
-- CR-020 `wave_c_daily_summary` (ADR-027, ADR-040 §4; SEC-079). RULE-115, RULE-116, RULE-117. DEV-261.
-- Design: data-model.md §2.12 and §4.
--
-- Staging and production: with the pull request that adds it. One transaction (`supabase db push` does this).
--
-- What it does (no table or column is dropped, no customer row changes; one view gets more columns):
--   1. `platform.setting`: whether, when, about what and in which language the daily summary is sent, and how far the last
--      one came.
--   2. `platform.claim_daily_summary()` and `platform.end_daily_summary()`: one summary a day, also when two ticks run at once.
--   3. `platform.daily_summary()`: numbers, actions and error codes only; no name or address of a customer.
--   4. `staff_view`: the platform owner reads and changes these settings with a reason (audit `setting.change`).
--   5. Removes `staff_view.account_currency()`: all prices are in US dollars (CR-027), nothing calls it any more.
--
-- The first summary comes on the day after this migration.
-- The deployed code keeps working with it: it does not know the new columns or functions.
-- Rollback: drop the four new functions; create `staff_view.account_currency` of `wave_c_addons` again; create the view of `wave_c_automatic_trial` again; drop the new columns.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Settings
-- -----------------------------------------------------------------------------------------------------
alter table platform.setting
  add column summary_enabled        boolean not null default true,
  -- On the clock in Riyadh, at a full or a half hour.
  add column summary_time           time not null default '08:00'
    constraint setting_summary_time_check
    check (extract(minute from summary_time) in (0, 30) and extract(second from summary_time) = 0),
  add column summary_topics         text[] not null default '{new_accounts,trials_ending,staff_changes,errors}'
    constraint setting_summary_topics_check
    check (cardinality(summary_topics) between 1 and 4 and array_position(summary_topics, null) is null
           and summary_topics <@ '{new_accounts,trials_ending,staff_changes,errors}'::text[]),
  add column summary_language       text not null default 'en'
    constraint setting_summary_language_check check (summary_language in ('en', 'ar')),
  add column summary_sent_on        date,           -- the last day in Riyadh that is done
  add column summary_covered_until  timestamptz,    -- the next summary starts here
  add column summary_retry_at       timestamptz;    -- after a failed e-mail: not before this moment
update platform.setting set summary_sent_on = (now() at time zone 'Asia/Riyadh')::date, summary_covered_until = now();

-- -----------------------------------------------------------------------------------------------------
-- 2. One summary a day
-- -----------------------------------------------------------------------------------------------------
-- Takes the day when it is due; no row when it is not, or when there is nobody to send it to. The time from the last
-- summary on counts, at most 7 days. `summary_covered_until` moves only at the end, so a day that broke off is not lost.
create function platform.claim_daily_summary(p_now timestamptz)
returns table (day date, recipient text, language text, topics text[], covered_from timestamptz, covered_to timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Riyadh';
  v_email text;
  v_setting platform.setting;
begin
  select s.email_norm into v_email from platform.staff s where s.role = 'platform_owner' and s.state = 'active';
  if v_email is null then return; end if;
  update platform.setting s set summary_sent_on = v_local::date, summary_retry_at = null
  where s.summary_enabled and s.summary_time <= v_local::time
    and (s.summary_sent_on is null or s.summary_sent_on < v_local::date)
    and (s.summary_retry_at is null or s.summary_retry_at <= p_now)
  returning * into v_setting;
  if not found then return; end if;
  return query select v_local::date, v_email, v_setting.summary_language, v_setting.summary_topics,
    greatest(coalesce(v_setting.summary_covered_until, p_now - interval '1 day'), p_now - interval '7 days'), p_now;
end
$$;

-- Done (sent, or no news): the next one starts at `p_covered_to`. Not sent: the day is open again after 15 minutes.
create function platform.end_daily_summary(p_day date, p_covered_to timestamptz, p_done boolean) returns void
language sql volatile security definer set search_path = ''
as $$
  update platform.setting s
  set summary_covered_until = case when p_done then p_covered_to else s.summary_covered_until end,
      summary_sent_on = case when p_done then s.summary_sent_on end,
      summary_retry_at = case when not p_done then p_covered_to + interval '15 minutes' end
  where s.summary_sent_on = p_day
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. What happened (RULE-116: counts, actions and codes; a topic that is not wanted is null)
-- -----------------------------------------------------------------------------------------------------
create function platform.daily_summary(p_from timestamptz, p_to timestamptz, p_topics text[]) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'newAccounts', case when 'new_accounts' = any (p_topics) then (
      select jsonb_build_object(
        'personal', count(*) filter (where a.type = 'individual'),
        'teams', count(*) filter (where a.type = 'organization'),
        'waiting', count(*) filter (where a.state = 'read_only' and a.activated_at is null))
      from public.account a where a.created_at > p_from and a.created_at <= p_to) end,
    'trialsEnding', case when 'trials_ending' = any (p_topics) then (
      select jsonb_build_object('count', count(*), 'first', min(s.ends_at))
      from public.account_subscription s join public.account a on a.id = s.account_id
      where a.state = 'active' and s.status = 'trial' and s.ends_at > p_to and s.ends_at <= p_to + interval '3 days') end,
    -- SEC-079: what sub-admins changed. Looking, own sign-in matters and refused tries are in the audit log only.
    'staffChanges', case when 'staff_changes' = any (p_topics) then (
      select jsonb_build_object(
        'count', coalesce(sum(c.times), 0),
        'items', coalesce(jsonb_agg(jsonb_build_object('email', c.email, 'action', c.action, 'count', c.times)
                                    order by c.times desc, c.email, c.action) filter (where c.place <= 10), '[]'))
      from (
        select s.email_norm as email, l.action, count(*) as times,
               row_number() over (order by count(*) desc, s.email_norm, l.action) as place
        from platform.staff_audit l left join platform.staff s on s.id = l.actor_staff_id
        where l.at > p_from and l.at <= p_to and l.outcome = 'done'
          and l.actor_role in ('account_manager', 'operations')
          and l.action !~ '^(staff|knowledge)\.' and l.action !~ 'view$'
        group by s.email_norm, l.action) c) end,
    'errors', case when 'errors' = any (p_topics) then (
      select jsonb_build_object(
        'count', coalesce(sum(e.times), 0),
        'items', coalesce(jsonb_agg(jsonb_build_object('action', e.action, 'code', e.error_code, 'count', e.times)
                                    order by e.times desc, e.action, e.error_code) filter (where e.place <= 5), '[]'))
      from (
        select l.action, l.error_code, sum(l.count) as times,
               row_number() over (order by sum(l.count) desc, l.action, l.error_code) as place
        from platform.error_log l where l.last_at > p_from and l.last_at <= p_to
        group by l.action, l.error_code) e) end)
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. The settings page
-- -----------------------------------------------------------------------------------------------------
create or replace view staff_view.platform_setting with (security_barrier = true) as
select s.automatic_trial_start, s.automatic_trials_per_day, app.automatic_trials_today() as automatic_trials_today,
       s.summary_enabled, to_char(s.summary_time, 'HH24:MI') as summary_time, s.summary_topics, s.summary_language
from platform.setting s;

create function staff_view.set_daily_summary(p_staff uuid, p_enabled boolean, p_time text, p_topics text[],
                                             p_language text, p_reason text, p_request uuid) returns void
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
    set summary_enabled = p_enabled, summary_time = p_time::time, summary_topics = p_topics, summary_language = p_language,
        summary_retry_at = null, updated_at = now(), updated_by_staff_id = p_staff
    returning * into v_new;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, before, after, reason, request_id)
  values (p_staff, v_role, 'setting.change',
          jsonb_build_object('dailySummary', v_old.summary_enabled, 'summaryTime', to_char(v_old.summary_time, 'HH24:MI'),
                             'summaryTopics', v_old.summary_topics, 'summaryLanguage', v_old.summary_language),
          jsonb_build_object('dailySummary', v_new.summary_enabled, 'summaryTime', to_char(v_new.summary_time, 'HH24:MI'),
                             'summaryTopics', v_new.summary_topics, 'summaryLanguage', v_new.summary_language),
          v_reason, p_request);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. Not used any more
-- -----------------------------------------------------------------------------------------------------
drop function staff_view.account_currency(uuid, uuid);

-- -----------------------------------------------------------------------------------------------------
-- 6. Grants: PostgreSQL lets everybody execute a new function, so take that away first
-- -----------------------------------------------------------------------------------------------------
revoke execute on function platform.claim_daily_summary(timestamptz),
  platform.end_daily_summary(date, timestamptz, boolean), platform.daily_summary(timestamptz, timestamptz, text[]),
  staff_view.set_daily_summary(uuid, boolean, text, text[], text, text, uuid) from public, anon, authenticated;
grant execute on function platform.claim_daily_summary(timestamptz),
  platform.end_daily_summary(date, timestamptz, boolean), platform.daily_summary(timestamptz, timestamptz, text[])
  to msq_system;
grant execute on function staff_view.set_daily_summary(uuid, boolean, text, text[], text, text, uuid) to msq_staff;
