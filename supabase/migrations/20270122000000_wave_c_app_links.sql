-- CR-035 (RULE-149, RULE-151, RULE-153..RULE-156; FR-166, FR-168, FR-169, FR-172; ADR-049): app links, step 1: connections with
-- Microsoft and Google, calendars, and cards that a person confirms.
--   1. Two switches for each plan, one list of opened apps for the platform (empty: every app is closed) and one switch for an account.
--      app.app_links_state() is the only place that decides what an account may use.
--   2. public.app_connection and public.app_action: only the person, also in a team. The access key is in secure.secret and goes
--      with the connection, whoever deletes it.
--   3. Leaving a team and deleting an account or a login end the connections at once (EC-301).
--   4. The nightly step ends connections 30 days after the plan stopped to include them (RULE-154) and empties old cards.
-- No data is changed, apart from the first switch: on for the paid plans and the internal one. The deployed code keeps working with it.
-- Rollback: empty platform.setting.apps_open, drop the new triggers, functions, tables and columns, put staff_view.save_plan,
-- the view staff_view.platform_setting and the check of public.activity_log back.

-- 1. Who may use which app -----------------------------------------------------------------------------------------
alter table platform.plan add column app_files_calendars boolean not null default false,
  add column app_mail boolean not null default false;
update platform.plan set app_files_calendars = true where kind in ('paid', 'internal');
alter table platform.setting add column apps_open text[] not null default '{}'
  constraint setting_apps_open_check check (array_position(apps_open, null) is null and apps_open <@ array[
    'microsoft_files', 'microsoft_calendar', 'microsoft_mail', 'google_files', 'google_calendar', 'google_mail']);
alter table public.account add column app_links_enabled boolean not null default true;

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
  perform pg_advisory_xact_lock(hashtext('platform-plan'));
  if p_plan is null then
    v.id := gen_random_uuid();
    v.kind := p_values ->> 'kind';
    v.account_type := p_values ->> 'account_type';
    v.code := platform.next_plan_code(v.kind, v.account_type);       -- RULE-163: under the lock above (EC-327)
    v.is_default_trial := false;
    v.all_agents := false;
    v.is_offered := false;
    v.app_files_calendars := v.kind = 'paid';                        -- RULE-154
    v.app_mail := false;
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
  v.app_files_calendars := coalesce((p_values ->> 'app_files_calendars')::boolean, v.app_files_calendars);
  v.app_mail := coalesce((p_values ->> 'app_mail')::boolean, v.app_mail);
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
          is_offered = v.is_offered, app_files_calendars = v.app_files_calendars, app_mail = v.app_mail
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
          platform.plan_json(v.id), nullif(btrim(p_reason), ''), p_request);
  return v.id;
exception when check_violation or not_null_violation or foreign_key_violation then
  raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
end
$function$;

create function app.app_part_in_plan(p_account uuid, p_part text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.account_writable(p_account) and exists (
    select 1 from public.account a
    left join platform.plan p on p.id = (select s.plan_id from app.account_subscription_now(a.id) s where s.live)
    where a.id = p_account
      and (a.type = 'platform' or case when p_part = 'mail' then p.app_mail else p.app_files_calendars end))
$$;

-- `reason` is null for an app the current account may use.
create function app.app_links_state() returns table (app text, reason text)
language sql stable security definer set search_path = ''
as $$
  select x.provider || '_' || x.part,
         case when not (x.provider || '_' || x.part = any (s.apps_open)) then 'not_open'
              when not app.account_writable(a.id) then 'no_plan'
              when not app.app_part_in_plan(a.id, x.part) then 'not_in_plan'
              when not a.app_links_enabled then 'team_off' end
  from public.account a cross join platform.setting s
  cross join (select p.provider, q.part from unnest(array['microsoft', 'google']) p (provider),
                     unnest(array['files', 'calendar', 'mail']) q (part)) x
  where a.id = (select app.current_account())
$$;

create function app.set_app_links(p_on boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.membership m where m.account_id = (select app.current_account())
                   and m.user_id = (select app.current_user_id()) and m.state = 'active' and m.role in ('owner', 'admin')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.account a set app_links_enabled = p_on where a.id = (select app.current_account());
end
$$;

-- 2. Connections and cards ------------------------------------------------------------------------------------------
create table public.app_connection (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.account (id) on delete cascade,
  owner_user_id   uuid not null default app.current_user_id(),
  provider        text not null check (provider in ('microsoft', 'google')),
  external_id     text not null check (char_length(external_id) between 1 and 300),
  address         text not null check (char_length(address) between 1 and 320),
  parts           text[] not null check (cardinality(parts) > 0 and array_position(parts, null) is null
                                         and parts <@ array['files', 'calendar', 'mail']),
  agent_ids       uuid[] not null default '{}' check (cardinality(agent_ids) <= 200),
  in_today        boolean not null default true,
  in_report       boolean not null default true,
  state           text not null default 'active' check (state in ('active', 'reconnect')),
  secret_id       uuid not null references secure.secret (id),
  consent_version text not null check (char_length(consent_version) <= 40),
  consent_at      timestamptz not null,
  last_used_at    timestamptz,
  paused_since    timestamptz,                               -- the plan does not include it; deleted 30 days later
  created_at      timestamptz not null default now(),
  constraint app_connection_once_uk unique (account_id, owner_user_id, provider, external_id),
  unique (id, account_id)
);
create index app_connection_secret_idx on public.app_connection (secret_id);
create index app_connection_owner_idx on public.app_connection (owner_user_id);

create table public.app_action (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.account (id) on delete cascade,
  owner_user_id   uuid not null default app.current_user_id(),
  connection_id   uuid not null,
  message_id      uuid not null references public.message (id) on delete cascade,
  kind            text not null check (kind in ('event_create', 'event_update', 'event_cancel')),
  payload         jsonb not null check (octet_length(payload::text) <= 20000),
  before          jsonb check (octet_length(before::text) <= 20000),
  version         integer not null default 1,
  state           text not null default 'open'
                  check (state in ('open', 'sending', 'done', 'failed', 'unclear', 'changed', 'discarded', 'expired')),
  expires_at      timestamptz not null,
  confirmed_at    timestamptz,
  created_at      timestamptz not null default now(),
  foreign key (connection_id, account_id) references public.app_connection (id, account_id) on delete cascade
);
create index app_action_message_idx on public.app_action (message_id);
create index app_action_connection_idx on public.app_action (connection_id, account_id);
create index app_action_account_idx on public.app_action (account_id, owner_user_id);
create index app_action_expires_idx on public.app_action (expires_at);

alter table public.app_connection enable row level security;
revoke all on public.app_connection from public, anon, authenticated;
grant select, insert, update, delete on public.app_connection to msq_app;
create policy app_connection_require_aal2 on public.app_connection as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy app_connection_tenant on public.app_connection for all to msq_app
  using (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()))
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy app_connection_account_writable_insert on public.app_connection as restrictive for insert to msq_app
  with check (app.account_writable(account_id));
create trigger app_connection_not_while_deleting before insert on public.app_connection
  for each row execute function app.reject_write_while_deleting('telegram');
alter table public.app_action enable row level security;
revoke all on public.app_action from public, anon, authenticated;
grant select, insert, update, delete on public.app_action to msq_app;
create policy app_action_require_aal2 on public.app_action as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy app_action_tenant on public.app_action for all to msq_app
  using (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()))
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy app_action_account_writable_insert on public.app_action as restrictive for insert to msq_app
  with check (app.account_writable(account_id));
create trigger app_action_not_while_deleting before insert on public.app_action
  for each row execute function app.reject_write_while_deleting('chats');
-- Update and delete stay possible without a plan: a person can always disconnect (RULE-154).

create function app.app_connection_secret_gone() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from secure.secret s where s.id = old.secret_id and s.account_id = old.account_id;
  return null;
end
$$;
create trigger app_connection_secret_gone after delete on public.app_connection
  for each row execute function app.app_connection_secret_gone();

-- The way back from the provider: the one-time state also remembers what was asked for.
alter table ops.oauth_pkce_state add column app_request jsonb check (octet_length(app_request::text) <= 20000);

alter table public.activity_log drop constraint activity_log_event_check,
  add constraint activity_log_event_check check (event in (
    'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 
    'key_removed', 'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded', 'delete_everything', 
    'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled', 'password_changed', 'password_reset', 
    'member_invited', 'invitation_cancelled', 'member_joined', 'member_role_changed', 'member_removed', 'member_left', 
    'ownership_offered', 'ownership_offer_ended', 'ownership_transferred', 'place_changed', 'account_deleted', 'account_restored', 
    'mfa_backup_code_used', 'mfa_backup_codes_created', 'app_connected', 'app_disconnected', 'app_event_changed'));

-- 3. Leaving and deleting (EC-301) ------------------------------------------------------------------------------------
create function app.end_app_links() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'membership' then
    delete from public.app_connection c where c.account_id = new.account_id and c.owner_user_id = new.user_id;
  elsif tg_table_name = 'login' then
    delete from public.app_connection c where c.owner_user_id = new.user_id;
  else
    delete from public.app_connection c where c.account_id = new.id;
  end if;
  return null;
end
$$;
create trigger membership_app_links after update of state on public.membership
  for each row when (old.state = 'active' and new.state <> 'active') execute function app.end_app_links();
create trigger login_app_links after update of delete_after on identity.login
  for each row when (old.delete_after is null and new.delete_after is not null) execute function app.end_app_links();
create trigger account_app_links after update of state on public.account
  for each row when (old.state <> 'deleting' and new.state = 'deleting') execute function app.end_app_links();

-- 4. Every night --------------------------------------------------------------------------------------------------------
create function app.clean_up_app_links(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  n integer;
begin
  update public.app_connection c set paused_since = case when x.used then null else p_now end
    from (select d.id, exists (select 1 from unnest(d.parts) q where app.app_part_in_plan(d.account_id, q)) as used
          from public.app_connection d) x
    where x.id = c.id and x.used = (c.paused_since is not null);
  delete from public.app_connection c where c.paused_since <= p_now - interval '30 days';
  get diagnostics n = row_count;
  update public.app_action a set state = 'expired' where a.state = 'open' and a.expires_at <= p_now;
  -- RULE-156 g: the content of a card goes 30 days after the card ended.
  update public.app_action a set payload = '{}', before = null
    where a.expires_at <= p_now - interval '29 days' and a.payload <> '{}';
  return n;
end
$$;

-- 5. The portal -----------------------------------------------------------------------------------------------------------
create or replace view staff_view.platform_setting with (security_barrier = true) as
select s.automatic_trial_start, s.automatic_trials_per_day, app.automatic_trials_today() as automatic_trials_today,
       s.summary_enabled, to_char(s.summary_time, 'HH24:MI') as summary_time, s.summary_topics, s.summary_language,
       s.contact_email, s.teams_channel, s.apps_open
from platform.setting s;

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
    ( SELECT jsonb_build_object('month', max(r.amount_minor) FILTER (WHERE (r.period = 'month'::text)), 'year', max(r.amount_minor) FILTER (WHERE (r.period = 'year'::text))) AS jsonb_build_object
           FROM platform.plan_price r
          WHERE (r.plan_id = p.id)) AS prices,
    ( SELECT jsonb_build_object('percent', d.percent, 'appliesTo', d.applies_to, 'startsOn', d.starts_on, 'endsOn', d.ends_on) AS jsonb_build_object
           FROM platform.discount d
          WHERE (d.plan_id = p.id)) AS discount,
    platform.prices_json(id, NULL::uuid) AS prices_now,
    app_files_calendars,
    app_mail
   FROM platform.plan p;

-- RULE-154: how many accounts connected each app; no address, no person.
create view staff_view.app_use with (security_barrier = true) as
select c.provider || '_' || q.part as app, count(distinct c.account_id)::int as accounts
from public.app_connection c cross join lateral unnest(c.parts) q (part) group by 1;
revoke all on staff_view.app_use from public, anon, authenticated;
grant select on staff_view.app_use to msq_staff;

create function staff_view.set_apps_open(p_staff uuid, p_apps text[], p_request uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'settings.change');
  v_new text[] := array(select distinct x from unnest(p_apps) x order by x);
  v_old text[];
begin
  if v_role <> 'platform_owner' then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select s.apps_open into v_old from platform.setting s for update;
  if v_old = v_new then return; end if;
  update platform.setting s set apps_open = v_new, updated_at = now(), updated_by_staff_id = p_staff;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, before, after, request_id)
  values (p_staff, v_role, 'setting.change', jsonb_build_object('appsOpen', v_old), jsonb_build_object('appsOpen', v_new), p_request);
end
$$;

-- 6. DEF-045: keys that a connection or a chat link of any person of this account still needs. "Delete everything" with the AI
-- connections leaves them alone; the row rules hide the rows of the other members, so the check must be here.
create function app.linked_secrets() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select c.secret_id from public.app_connection c where c.account_id = (select app.current_account())
  union all
  select l.chat_secret_id from public.channel_link l
  where l.account_id = (select app.current_account()) and l.chat_secret_id is not null
$$;

-- The view of the accounts of customers has every column of the table.
create or replace view app.customer_account as select a.* from public.account a where a.type <> 'platform';

revoke execute on function app.app_part_in_plan(uuid, text), app.app_links_state(), app.set_app_links(boolean), app.linked_secrets(),
  app.app_connection_secret_gone(), app.end_app_links(), app.clean_up_app_links(timestamptz),
  staff_view.set_apps_open(uuid, text[], uuid) from public, anon, authenticated;
grant execute on function app.app_links_state(), app.set_app_links(boolean), app.linked_secrets() to msq_app;
grant execute on function app.clean_up_app_links(timestamptz) to msq_system;
grant execute on function staff_view.set_apps_open(uuid, text[], uuid) to msq_staff;
