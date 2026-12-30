-- CR-036 (RULE-173, FR-192, US-171, US-172; ADR-050): Microsoft Teams as a second chat channel.
--   1. `teams` is accepted wherever a channel is stored. The external id of a Teams person is `teams:` and a keyed hash of the
--      company id and the account id, so it never equals a Telegram id and the look-ups by external id serve both channels.
--   2. A message id of Teams is text; a link remembers since when the company or the person blocks the app (EC-352).
--   3. Expert agents in Teams have their own switch in the account (RULE-043), on at first.
--   4. The platform owner opens the channel in the portal; closed until then.
-- No data is changed or deleted. The deployed code keeps working with it.
-- Rollback: close the switch, delete the rows with 'teams', put the old checks and functions back, drop the new columns and functions.

-- 1. Checks ---------------------------------------------------------------------------------------------------
alter table public.owner_settings drop constraint owner_settings_daily_report_channels_check,
  add constraint owner_settings_daily_report_channels_check check (daily_report_channels <@ array['in_app', 'email', 'telegram', 'teams']);
alter table public.message drop constraint message_channel_check,
  add constraint message_channel_check check (channel in ('web', 'telegram', 'teams'));
alter table public.proposal drop constraint proposal_decided_via_check,
  add constraint proposal_decided_via_check check (decided_via in ('web', 'telegram', 'teams'));
alter table public.scheduled_task drop constraint scheduled_task_channels_check,
  add constraint scheduled_task_channels_check check (channels <@ array['in_app', 'email', 'telegram', 'teams']);
alter table public.notification_preference drop constraint notification_preference_channel_check,
  add constraint notification_preference_channel_check check (channel in ('in_app', 'email', 'telegram', 'teams'));
alter table public.notification_delivery drop constraint notification_delivery_channel_check,
  add constraint notification_delivery_channel_check check (channel in ('in_app', 'email', 'telegram', 'teams'));
alter table public.reminder drop constraint reminder_channels_check,
  add constraint reminder_channels_check check (channels <@ array['in_app', 'email', 'telegram', 'teams']),
  drop constraint reminder_created_via_check,
  add constraint reminder_created_via_check check (created_via in ('web', 'telegram', 'chat', 'teams'));
alter table public.note drop constraint note_created_via_check,
  add constraint note_created_via_check check (created_via in ('web', 'telegram', 'voice', 'chat', 'teams'));
alter table public.channel_link drop constraint channel_link_channel_check,
  add constraint channel_link_channel_check check (channel in ('telegram', 'teams')),
  add constraint channel_link_external_prefix check ((channel = 'teams') = (external_user_id like 'teams:%'));
alter table public.link_code drop constraint link_code_channel_check,
  add constraint link_code_channel_check check (channel in ('telegram', 'teams'));

-- 2. and 3. Columns ---------------------------------------------------------------------------------------------
alter table ops.channel_inbound add column message_ref text check (char_length(message_ref) <= 300);
alter table public.channel_link add column blocked_at timestamptz;
alter table public.owner_settings add column teams_expert_access boolean not null default true;

-- The look-ups by external id: the channel is part of the id (see above), so the condition on it goes.
create or replace function app.channel_link_by_external(p_external text)
returns table (link_id uuid, account_id uuid, user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.account_id, l.owner_user_id from public.channel_link l
  join identity.login i on i.user_id = l.owner_user_id and i.state = 'active'
  where l.external_user_id = p_external and l.status = 'active'
    and app.can_open_account(l.owner_user_id, l.account_id)
  order by l.linked_at desc
  limit 1
$$;

create or replace function app.channel_account_deactivated(p_external text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.channel_link l
                 join public.account a on a.id = l.account_id
                 join public.membership m on m.account_id = a.id and m.user_id = l.owner_user_id and m.state = 'active'
                 join identity.login i on i.user_id = l.owner_user_id
                 where l.external_user_id = p_external and l.status = 'active'
                   and (a.state = 'deactivated' or i.state = 'deactivated'))
$$;

-- A code is made for one channel: the channel is part of what is hashed, so a code for Telegram is unknown in Teams.
create or replace function app.channel_claim_link_code(p_hash text, p_now timestamptz)
returns table (account_id uuid, user_id uuid)
language sql
volatile
security definer
set search_path = ''
as $$
  update public.link_code c set used_at = p_now
  where c.code_hash = p_hash and c.used_at is null and c.expires_at > p_now
    and app.can_open_account(c.owner_user_id, c.account_id)
  returning c.account_id, c.owner_user_id
$$;

create or replace function app.channel_end_external_links(p_external text, p_keep_account uuid, p_now timestamptz)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  with ended as (
    update public.channel_link l set status = 'unlinked', chat_secret_id = null, updated_at = p_now
    from (select id, chat_secret_id from public.channel_link
          where status = 'active' and external_user_id = p_external
            and account_id <> p_keep_account
          for update) old
    where l.id = old.id
    returning l.account_id, old.chat_secret_id
  ), gone as (
    delete from secure.secret s using ended e where s.id = e.chat_secret_id and s.account_id = e.account_id
    returning s.id
  )
  select count(*) into n from ended;
  return n;
end
$$;

create or replace function app.channel_person(p_external text) returns table (link_id uuid, user_id uuid, account_id uuid)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.owner_user_id, l.account_id
  from (select * from public.channel_link c where c.external_user_id = p_external
        order by (c.status = 'active') desc, c.linked_at desc, c.ended_with_place desc limit 1) l
  join identity.login i on i.user_id = l.owner_user_id and i.state = 'active'
  where l.status = 'active' or l.ended_with_place
$$;

create or replace function app.channel_leave_other_places(p_external text, p_now timestamptz) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
begin
  -- Two presses at the same time wait for each other.
  perform 1 from public.channel_link l where l.external_user_id = p_external order by l.id for update;
  if v_account is null or not exists (select 1 from app.channel_person(p_external) p
                                      where p.user_id = (select app.current_user_id())) then
    raise exception 'NOT_FOUND' using errcode = 'P0001', hint = 'RULE-105';
  end if;
  perform app.channel_end_external_links(p_external, v_account, p_now);
end
$$;

-- 4. The switch of the platform owner -----------------------------------------------------------------------------
alter table platform.setting add column teams_channel boolean not null default false;

create or replace view staff_view.platform_setting with (security_barrier = true) as
select s.automatic_trial_start, s.automatic_trials_per_day, app.automatic_trials_today() as automatic_trials_today,
       s.summary_enabled, to_char(s.summary_time, 'HH24:MI') as summary_time, s.summary_topics, s.summary_language,
       s.contact_email, s.teams_channel
from platform.setting s;

create function staff_view.set_teams_channel(p_staff uuid, p_open boolean, p_request uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'settings.change');
  v_old boolean;
begin
  if v_role <> 'platform_owner' then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select s.teams_channel into v_old from platform.setting s for update;
  if v_old = p_open then return; end if;
  update platform.setting s set teams_channel = p_open, updated_at = now(), updated_by_staff_id = p_staff;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, before, after, request_id)
  values (p_staff, v_role, 'setting.change', jsonb_build_object('teamsChannel', v_old),
          jsonb_build_object('teamsChannel', p_open), p_request);
end
$$;

create function app.teams_channel_open() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select s.teams_channel from platform.setting s), false) $$;

revoke execute on function staff_view.set_teams_channel(uuid, boolean, uuid), app.teams_channel_open()
  from public, anon, authenticated;
grant execute on function staff_view.set_teams_channel(uuid, boolean, uuid) to msq_staff;
grant execute on function app.teams_channel_open() to msq_app, msq_global;
