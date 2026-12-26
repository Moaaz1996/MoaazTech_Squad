-- Wave C (CR-028; ADR-045; RULE-161; EC-320..EC-323; US-158; API-249): the platform owner's own workspace in the admin portal.
--   1. An account of the new type `platform`, connected to the platform owner by `platform.workspace`. Its person has no login.
--   2. It may act without a subscription while that staff member is the active platform owner, with rights of its own.
--   3. Its AI connections are the platform's (ADR-043): two functions that answer for the open workspace only.
--   4. Everything about customers reads `app.customer_account`, which has no workspace: the functions and views of `staff_view`,
--      the numbers of the platform and the daily summary (TC-546).
--   5. When the staff member stops being the platform owner, it is closed at once and deleted after 30 days.
-- Replaces three check constraints by wider ones; no data is changed or removed. Rollback: delete the accounts of the type
-- `platform`, then put back the constraints and functions of the earlier migrations, and in `staff_view` and `platform` read
-- `public.account` again instead of `app.customer_account`.

-- -----------------------------------------------------------------------------------------------------
-- 1. The account type and the workspace
-- -----------------------------------------------------------------------------------------------------
alter table public.account
  drop constraint account_type_check,
  add constraint account_type_check check (type in ('individual', 'organization', 'platform'));
alter table public.membership
  drop constraint membership_account_type_check,
  add constraint membership_account_type_check check (account_type in ('individual', 'organization', 'platform'));
alter table platform.deletion_record
  drop constraint deletion_record_kind_check,
  add constraint deletion_record_kind_check check (kind in ('individual', 'organization', 'login', 'platform'));

create table platform.workspace (
  staff_id    uuid primary key,            -- no foreign key: a staff identity never blocks or joins customer rows
  account_id  uuid not null unique references public.account (id) on delete cascade,
  user_id     uuid not null unique references public.app_user (id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table platform.workspace enable row level security;

-- The customers. Columns as in `public.account`: a new column there is added here in the same migration.
create view app.customer_account as select a.* from public.account a where a.type <> 'platform';
revoke all on app.customer_account from public, anon, authenticated, service_role;
grant select on app.customer_account to msq_system;

-- RULE-106 for the workspace too: one person, its owner.
create or replace function app.membership_individual_single() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.account_type <> 'organization' then
    if new.role <> 'owner' then
      raise exception 'INDIVIDUAL_ACCOUNT_SINGLE_USER' using errcode = 'P0001', hint = 'RULE-106';
    end if;
    if exists (select 1 from public.membership m
               where m.account_id = new.account_id and m.user_id <> new.user_id) then
      raise exception 'INDIVIDUAL_ACCOUNT_SINGLE_USER' using errcode = 'P0001', hint = 'RULE-106';
    end if;
  end if;
  return new;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 2. What it may do (ADR-045 §5)
-- -----------------------------------------------------------------------------------------------------
create function app.workspace_open(p_account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from platform.workspace w join platform.staff s on s.id = w.staff_id
                 where w.account_id = p_account and s.role = 'platform_owner' and s.state = 'active')
$$;
revoke all on function app.workspace_open(uuid) from public, anon, authenticated, service_role;

create or replace function app.subscription_live(p_account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.account_subscription s
                 where s.account_id = p_account and s.status in ('trial', 'active')
                   and (s.ends_at is null or s.ends_at > now()))
      or app.workspace_open(p_account)
$$;

create or replace function app.account_entitlements(p_account uuid)
returns table (seat_limit integer, enabled_agent_limit integer, invitations_per_day integer, storage_quota_bytes bigint,
               active_task_limit integer, platform_search_monthly_limit integer)
language sql stable security definer set search_path = ''
as $$
  select case when a.type <> 'organization' then 1 else coalesce(l.seat_limit, p.seat_limit, 1) end,
         coalesce(l.enabled_agent_limit, p.enabled_agent_limit, w.agents, 10),
         case when a.type <> 'organization' then 0 else coalesce(l.invitations_per_day, p.invitations_per_day, 0) end,
         coalesce(l.storage_quota_bytes, p.storage_quota_bytes, w.bytes, 0),
         coalesce(l.active_task_limit, p.active_task_limit, 0) + app.addon_rest(a.id, null, 'tasks'),
         coalesce(l.platform_search_monthly_limit, p.platform_search_monthly_limit, w.searches, 0)
           + app.addon_rest(a.id, null, 'searches')
           + coalesce((select u.addon_used from public.account_search_usage u
                         where u.account_id = a.id and u.period_start = app.month_start(now())), 0)
  from public.account a
  left join public.account_limit l on l.account_id = a.id
  -- RULE-161: every agent, 5 GB and 300 platform searches a month.
  left join (values (1000, 5368709120::bigint, 300)) as w (agents, bytes, searches) on a.type = 'platform'
  left join platform.plan p on p.id = coalesce(
    (select s.plan_id from app.account_subscription_now(a.id) s),
    (select d.id from platform.plan d where d.account_type = a.type and d.is_default_trial and d.archived_at is null))
  where a.id = p_account
$$;

create or replace function app.allowed_agents(p_account uuid)
returns table (catalogue_agent_id uuid, place integer, is_on boolean)
language sql stable security definer set search_path = ''
as $$
  with p as (
    select p.id, p.all_agents from public.account a
    join platform.plan p on p.id = coalesce(
      (select s.plan_id from app.account_subscription_now(a.id) s),
      (select d.id from platform.plan d where d.account_type = a.type and d.is_default_trial and d.archived_at is null))
    where a.id = p_account)
  select c.id, coalesce(l.position, 1000 + c.position), c.enabled
  from platform.catalogue_agent c
  left join p on true
  left join platform.plan_agent l on l.plan_id = p.id and l.catalogue_agent_id = c.id
  where c.deleted_at is null and c.current_version is not null
    and (case c.visibility
           when 'restricted' then exists (select 1 from platform.catalogue_agent_account x
                                          where x.catalogue_agent_id = c.id and x.account_id = p_account)
           else coalesce(p.all_agents, false) or l.plan_id is not null end
         -- RULE-161: the workspace has every published agent, also those for chosen customers.
         or exists (select 1 from platform.workspace w where w.account_id = p_account))
$$;

-- Nobody chooses agents in the workspace: a newly published one is there at the next opening.
create or replace function app.ensure_account_agents() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid := app.current_account();
  v_workspace boolean := exists (select 1 from platform.workspace w where w.account_id = v_account);
begin
  if exists (select 1 from app.allowed_agents(v_account) l
             where not exists (select 1 from public.agent g
                               where g.account_id = v_account and g.catalogue_agent_id = l.catalogue_agent_id
                                 and (g.chosen_at is not null or not v_workspace))) then
    if v_workspace then perform app.fit_agents_to_plan(v_account, false);
    else perform app.add_account_agents(v_account); end if;
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. The opening (API-249). Both answer the platform owner only.
-- -----------------------------------------------------------------------------------------------------
create function staff_view.workspace(p_staff uuid)
returns table (account_id uuid, user_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform platform.require_platform_owner(p_staff);
  return query select w.account_id, w.user_id from platform.workspace w join public.account a on a.id = w.account_id
    where w.staff_id = p_staff and a.state = 'active';
end
$$;

create function staff_view.open_workspace(p_staff uuid, p_language text)
returns table (account_id uuid, user_id uuid)
language plpgsql security definer set search_path = ''
as $$
declare
  v_account uuid;
  v_user uuid := gen_random_uuid();
begin
  perform platform.require_platform_owner(p_staff);
  perform pg_advisory_xact_lock(hashtext('workspace:' || p_staff::text));   -- two requests make one workspace
  select w.account_id into v_account from platform.workspace w where w.staff_id = p_staff;
  if found then
    perform app.undo_account_deletion(v_account, now());                    -- the platform owner is back within 30 days
    if not exists (select 1 from public.account a where a.id = v_account and a.state = 'active') then
      raise exception 'CONFLICT' using errcode = 'P0001';
    end if;
  else
    insert into public.account (type, region, state, state_changed_at, activated_at)
      values ('platform', 'eu', 'active', now(), now()) returning id into v_account;
    -- `.invalid` can never receive mail, and without a row in `identity.login` nobody can sign in with it.
    insert into public.app_user (id, email) values (v_user, 'workspace-' || v_user::text || '@workspace.invalid');
    insert into public.membership (account_id, user_id, role, account_type) values (v_account, v_user, 'owner', 'platform');
    insert into public.owner_settings (account_id, ui_language, report_language, daily_report_enabled)
      values (v_account, p_language, p_language, false);
    -- In the portal for everything; reminders by e-mail too, to the address of the staff member.
    insert into public.notification_preference (account_id, type, channel, enabled)
      select v_account, t.type, 'in_app', true
      from unnest(array['reminder', 'daily_report', 'scheduled_report', 'system_alert']) as t (type)
      union all select v_account, 'reminder', 'email', true;
    insert into platform.workspace (staff_id, account_id, user_id) values (p_staff, v_account, v_user);
    perform app.fit_agents_to_plan(v_account, false);
  end if;
  return query select w.account_id, w.user_id from platform.workspace w where w.staff_id = p_staff;
end
$$;
revoke all on function staff_view.workspace(uuid), staff_view.open_workspace(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function staff_view.workspace(uuid), staff_view.open_workspace(uuid, text) to msq_staff;

-- -----------------------------------------------------------------------------------------------------
-- 4. AI and e-mail of the workspace (ADR-045 §4, SEC-092). In every other account they answer nothing.
-- -----------------------------------------------------------------------------------------------------
create function app.workspace_ai_connections()
returns table (id uuid, role text, provider text, label text, key_last4 text, base_url text, status text,
               tested_at timestamptz, created_at timestamptz, ciphertext bytea, iv bytea, wrapped_dek bytea, kek_version integer)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.role, c.provider, c.label, c.key_last4, c.base_url, c.status, c.tested_at, c.created_at,
         c.ciphertext, c.iv, c.wrapped_dek, c.kek_version
  from platform.ai_connection c
  where app.workspace_open((select app.current_account()))
$$;

create function app.set_workspace_ai_status(p_id uuid, p_status text) returns void
language sql security definer set search_path = ''
as $$
  update platform.ai_connection c
    set status = p_status, tested_at = case when p_status = 'active' then now() else c.tested_at end
    where c.id = p_id and app.workspace_open((select app.current_account()))
$$;

create function app.workspace_email() returns text
language sql stable security definer set search_path = ''
as $$
  select s.email_norm from platform.workspace w join platform.staff s on s.id = w.staff_id
  where w.account_id = (select app.current_account()) and w.user_id = (select app.current_user_id())
    and app.workspace_open(w.account_id)
$$;
revoke all on function app.workspace_ai_connections(), app.set_workspace_ai_status(uuid, text), app.workspace_email()
  from public, anon, authenticated, service_role;
grant execute on function app.workspace_ai_connections(), app.set_workspace_ai_status(uuid, text), app.workspace_email()
  to msq_app;

-- -----------------------------------------------------------------------------------------------------
-- 5. Its end (ADR-045 §7)
-- -----------------------------------------------------------------------------------------------------
create function platform.close_workspace() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or new.role <> 'platform_owner' or new.state <> 'active' then
    perform app.start_account_deletion(a.id, null, now())
      from platform.workspace w join public.account a on a.id = w.account_id
      where w.staff_id = old.id and a.state <> 'deleting';
  end if;
  return null;
end
$$;
revoke all on function platform.close_workspace() from public, anon, authenticated, service_role;
create trigger staff_close_workspace after update of role, state or delete on platform.staff
  for each row execute function platform.close_workspace();

create or replace function app.remove_account(p_account uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace_user uuid := (select w.user_id from platform.workspace w where w.account_id = p_account);
begin
  insert into platform.deletion_record (id, kind, requested_at, deleted_at)
    select a.id, a.type, coalesce(a.delete_requested_at, p_now), p_now from public.account a where a.id = p_account;
  update ops.user_session s set account_id = null where s.account_id = p_account;
  perform app.keep_sign_in_work(p_account, null, p_now);
  delete from public.account a where a.id = p_account;
  delete from public.app_user u where u.id = v_workspace_user;   -- the person of a workspace exists only in it
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Left out of everything about customers (ADR-045 §6). The functions keep their text, only the table they read changes.
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('staff_view', 'platform') and p.prokind = 'f' and p.prosrc ~ '(from|join) public\.account '
      and p.proname not in ('workspace', 'open_workspace', 'close_workspace')
    order by p.oid
  loop
    execute regexp_replace(pg_catalog.pg_get_functiondef(f.oid), '(from|join) public\.account ', '\1 app.customer_account ', 'g');
  end loop;

  -- The answers and failures of the dashboard count messages, not accounts.
  execute regexp_replace(pg_catalog.pg_get_functiondef('staff_view.platform_totals(uuid,text,text)'::regprocedure),
    'where m\.author_type = ''agent''',
    'where not exists (select 1 from platform.workspace w where w.account_id = m.account_id) and m.author_type = ''agent''', 'g');
end
$$;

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
   FROM ((((app.customer_account a
     LEFT JOIN public.membership m ON (((m.account_id = a.id) AND (m.role = 'owner'::text) AND (m.state = 'active'::text))))
     LEFT JOIN public.app_user u ON ((u.id = m.user_id)))
     LEFT JOIN LATERAL app.account_subscription_now(a.id) s(id, plan_id, plan_kind, plan_name_en, plan_name_ar, status, live, starts_at, ends_at) ON (true))
     LEFT JOIN public.account_subscription o ON ((o.id = s.id)));

create or replace view staff_view.account_numbers with (security_barrier = true) as
 SELECT a.id AS account_id,
    ( SELECT (count(*))::integer AS count
           FROM public.membership m
          WHERE ((m.account_id = a.id) AND (m.state = 'active'::text))) AS members,
    ( SELECT (count(*))::integer AS count
           FROM public.invitation i
          WHERE ((i.account_id = a.id) AND (i.expires_at > now()) AND (i.accepted_at IS NULL) AND (i.cancelled_at IS NULL) AND (i.superseded_at IS NULL))) AS open_invitations,
    ( SELECT (count(*))::integer AS count
           FROM public.message x
          WHERE ((x.account_id = a.id) AND (x.created_at > (now() - '30 days'::interval)))) AS messages_30d,
    (COALESCE(ai.tokens, (0)::numeric))::bigint AS ai_tokens_30d,
    (COALESCE(ai.cost, (0)::numeric))::bigint AS ai_cost_micros_usd_30d,
    (((COALESCE(d.bytes, (0)::numeric) + ( SELECT COALESCE(sum(COALESCE(g.upload_size_bytes, (0)::bigint)), (0)::numeric) AS "coalesce"
           FROM public.meeting g
          WHERE (g.account_id = a.id))) + (( SELECT COALESCE(sum(COALESCE(c.size_bytes, 0)), (0)::bigint) AS "coalesce"
           FROM public.meeting_chunk c
          WHERE (c.account_id = a.id)))::numeric))::bigint AS storage_bytes,
    (COALESCE(d.files, (0)::bigint))::integer AS files,
    ( SELECT (count(*))::integer AS count
           FROM public.agent g
          WHERE ((g.account_id = a.id) AND (g.chosen_at IS NOT NULL))) AS agents,
    ( SELECT (count(*))::integer AS count
           FROM public.scheduled_task t
          WHERE ((t.account_id = a.id) AND (t.status = 'active'::text))) AS active_tasks,
    k.provider AS ai_provider,
        CASE
            WHEN (k.provider IS NULL) THEN 'none'::text
            WHEN (k.status = 'active'::text) THEN 'ok'::text
            ELSE 'failing'::text
        END AS ai_status,
    e.seat_limit,
    e.enabled_agent_limit,
    e.invitations_per_day,
    e.storage_quota_bytes,
    e.active_task_limit,
    e.platform_search_monthly_limit
   FROM ((((app.customer_account a
     LEFT JOIN LATERAL ( SELECT sum(((y.tokens_in)::bigint + y.tokens_out)) AS tokens,
            sum(y.cost_micros_usd) AS cost
           FROM public.ai_usage y
          WHERE ((y.account_id = a.id) AND (y.created_at > (now() - '30 days'::interval)))) ai ON (true))
     LEFT JOIN LATERAL ( SELECT sum(f.size_bytes) AS bytes,
            count(*) AS files
           FROM public.document f
          WHERE (f.account_id = a.id)) d ON (true))
     LEFT JOIN LATERAL ( SELECT c.provider,
            c.status
           FROM public.ai_connection c
          WHERE ((c.account_id = a.id) AND (c.purpose = 'chat'::text))
          ORDER BY (c.role = 'primary'::text) DESC
         LIMIT 1) k ON (true))
     LEFT JOIN LATERAL app.account_entitlements(a.id) e(seat_limit, enabled_agent_limit, invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit) ON (true));

create or replace view staff_view.member_list with (security_barrier = true) as
 SELECT m.account_id,
    m.user_id,
    u.email,
    u.display_name,
    m.role,
    m.state,
    m.joined_at,
    l.totp_enabled,
    ( SELECT max(s.created_at) AS max
           FROM ops.user_session s
          WHERE (s.user_id = m.user_id)) AS last_sign_in_at
   FROM (((public.membership m JOIN app.customer_account a ON ((a.id = m.account_id)))
     JOIN public.app_user u ON ((u.id = m.user_id)))
     LEFT JOIN identity.login l ON ((l.user_id = m.user_id)));
