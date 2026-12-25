-- CR-020 C3, portal part 3. Additive: three tables, new functions, and four functions replaced; no data is changed.
--   1. Limits of one account (API-173; RULE-124, ADR-040 §5, SEC-079).
--   2. Find a customer login, deactivate and activate it (API-178, API-179; RULE-123, EC-211).
--   3. Forgotten staff password (API-224, API-225; RULE-137, ADR-042 §5).
--   4. The platform owner opens a customer's knowledge with a reason (API-174..API-177; RULE-130, ADR-028).

-- -----------------------------------------------------------------------------------------------------
-- 1. Limits of one account: null = follow the plan
-- -----------------------------------------------------------------------------------------------------
create function staff_view.account_limits(p_staff uuid, p_account uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'accounts.limits');
  return (
    select jsonb_build_object(
      'own', jsonb_build_object('seats', l.seat_limit, 'storageBytes', l.storage_quota_bytes, 'activeTasks', l.active_task_limit,
        'agents', l.enabled_agent_limit, 'invitationsPerDay', l.invitations_per_day,
        'platformSearchesPerMonth', l.platform_search_monthly_limit),
      'plan', jsonb_build_object('seats', p.seat_limit, 'storageBytes', p.storage_quota_bytes, 'activeTasks', p.active_task_limit,
        'agents', p.enabled_agent_limit, 'invitationsPerDay', p.invitations_per_day,
        'platformSearchesPerMonth', p.platform_search_monthly_limit))
    from public.account a
    left join public.account_limit l on l.account_id = a.id
    -- The plan that `app.account_entitlements` uses.
    left join platform.plan p on p.id = coalesce(
      (select s.plan_id from app.account_subscription_now(a.id) s),
      (select d.id from platform.plan d where d.account_type = a.type and d.is_default_trial and d.archived_at is null))
    where a.id = p_account);
end
$$;

-- A limit that is not in `p_limits` stays as it is. Lowering keeps everything that exists (EC-217).
create function staff_view.set_account_limits(p_staff uuid, p_account uuid, p_limits jsonb, p_reason text, p_request uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.limits');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account public.account;
  v_old jsonb;
  v_new jsonb;
  v_search integer;
begin
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_account from public.account a where a.id = p_account for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_account.state = 'deleting' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  v_old := staff_view.account_limits(p_staff, p_account);
  v_new := (v_old -> 'own') || (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p_limits) e
                                where (v_old -> 'own') ? e.key);
  -- An individual account is one person: one seat and no invitations.
  if v_account.type = 'individual' and (coalesce((v_new ->> 'seats')::int, 1) <> 1
                                        or coalesce((v_new ->> 'invitationsPerDay')::int, 0) <> 0) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  -- SEC-079: platform searches cost the platform money.
  v_search := (v_new ->> 'platformSearchesPerMonth')::int;
  if v_role <> 'platform_owner' and v_search is distinct from (v_old -> 'own' ->> 'platformSearchesPerMonth')::int
     and v_search > coalesce((v_old -> 'plan' ->> 'platformSearchesPerMonth')::int, 0) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_new = v_old -> 'own' then return; end if;

  insert into public.account_limit as l (account_id, seat_limit, storage_quota_bytes, active_task_limit, enabled_agent_limit,
                                         invitations_per_day, platform_search_monthly_limit)
  values (p_account, (v_new ->> 'seats')::int, (v_new ->> 'storageBytes')::bigint, (v_new ->> 'activeTasks')::int,
          (v_new ->> 'agents')::int, (v_new ->> 'invitationsPerDay')::int, v_search)
  on conflict (account_id) do update
    set seat_limit = excluded.seat_limit, storage_quota_bytes = excluded.storage_quota_bytes,
        active_task_limit = excluded.active_task_limit, enabled_agent_limit = excluded.enabled_agent_limit,
        invitations_per_day = excluded.invitations_per_day,
        platform_search_monthly_limit = excluded.platform_search_monthly_limit, updated_at = now();
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, before, after, reason,
                                    request_id)
  values (p_staff, v_role, 'limits.change', v_account.region, p_account, v_old -> 'own', v_new, v_reason, p_request);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 2. Customer logins
-- -----------------------------------------------------------------------------------------------------
create function staff_view.login_summary(p_user uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('userId', l.user_id, 'email', u.email, 'state', l.state, 'authenticatorAppEnabled', l.totp_enabled,
    'createdAt', l.created_at,
    'lastSignInAt', (select max(s.created_at) from ops.user_session s where s.user_id = l.user_id),
    'accounts', coalesce((
      select jsonb_agg(jsonb_build_object('accountId', a.id, 'region', a.region, 'role', m.role, 'type', a.type, 'name', a.name)
                       order by m.joined_at, a.id)
      from public.membership m join public.account a on a.id = m.account_id
      where m.user_id = l.user_id and m.state = 'active'), '[]'::jsonb))
  from identity.login l join public.app_user u on u.id = l.user_id
  where l.user_id = p_user
$$;

-- API-178: the exact address only. The entry in the audit log and the answer are one transaction; null: nobody.
create function staff_view.find_login(p_staff uuid, p_email text, p_request uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.state');
  v_user uuid;
begin
  select l.user_id into v_user from identity.login l where l.email_norm = lower(btrim(p_email));
  if not found then return null; end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, target_user_id, request_id)
  values (p_staff, v_role, 'login.view', v_user, p_request);
  return staff_view.login_summary(v_user);
end
$$;

-- API-179: only the login. Accounts, memberships and data stay as they are (EC-211).
create function staff_view.set_login_state(p_staff uuid, p_user uuid, p_state text, p_reason text, p_request uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.state');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_login identity.login;
begin
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_login from identity.login l where l.user_id = p_user for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_state is null or p_state not in ('active', 'deactivated') or v_login.state = 'deleting' or p_state = v_login.state then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;
  if p_state = 'deactivated' and exists (select 1 from platform.staff s
       where s.role = 'platform_owner' and s.email_norm = v_login.email_norm) then
    raise exception 'PLATFORM_OWNER_PROTECTED' using errcode = 'P0001';
  end if;
  update identity.login l set state = p_state where l.user_id = p_user;
  if p_state = 'deactivated' then
    update ops.user_session s set revoked_at = now() where s.user_id = p_user and s.revoked_at is null;
    update ops.auth_challenge c set used_at = now() where c.user_id = p_user and c.used_at is null;
    update public.chat_turn t set stop_requested = true
      from public.thread h
      where h.id = t.thread_id and h.owner_user_id = p_user and t.status in ('running', 'stopping');
  end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, target_user_id, before, after, reason, request_id)
  values (p_staff, v_role, 'login.state_change', p_user, jsonb_build_object('state', v_login.state),
          jsonb_build_object('state', p_state), v_reason, p_request);
  return staff_view.login_summary(p_user);
end
$$;

-- RULE-123: a person who cannot sign in cannot work through Telegram either.
create or replace function app.channel_link_by_external(p_external text)
returns table (link_id uuid, account_id uuid, user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.account_id, l.owner_user_id from public.channel_link l
  join identity.login i on i.user_id = l.owner_user_id and i.state = 'active'
  where l.channel = 'telegram' and l.external_user_id = p_external and l.status = 'active'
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
                 where l.channel = 'telegram' and l.external_user_id = p_external and l.status = 'active'
                   and (a.state = 'deactivated' or i.state = 'deactivated'))
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. Forgotten staff password: hashes only, 15 minutes, five attempts
-- -----------------------------------------------------------------------------------------------------
create table platform.staff_password_reset (
  id             uuid primary key default gen_random_uuid(),
  staff_id       uuid not null references platform.staff (id) on delete cascade,
  token_hash     text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  code_hash      text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  attempts       integer not null default 0 check (attempts between 0 and 5),
  created_at     timestamptz not null,
  expires_at     timestamptz not null check (expires_at > created_at and expires_at <= created_at + interval '15 minutes'),
  used_at        timestamptz,
  superseded_at  timestamptz
);
create unique index staff_password_reset_token_uk on platform.staff_password_reset (token_hash);
create unique index staff_password_reset_open_uk on platform.staff_password_reset (staff_id)
  where used_at is null and superseded_at is null;
create index staff_password_reset_staff_idx on platform.staff_password_reset (staff_id, created_at desc);

-- -----------------------------------------------------------------------------------------------------
-- 4. The platform owner opens a customer's knowledge
-- -----------------------------------------------------------------------------------------------------
-- The third lock of ADR-028 §2: a row that no app role can write. Set here from the present platform owner, and by
-- `platform.owner_setup_link`, which only the database owner can run.
create table staff_view.platform_owner (
  only_row  boolean primary key default true check (only_row),
  staff_id  uuid not null references platform.staff (id) on delete restrict
);
insert into staff_view.platform_owner (staff_id) select s.id from platform.staff s where s.role = 'platform_owner';

create or replace function platform.owner_setup_link(p_email text)
returns table (setup_path text, platform_owner_staff_id uuid, expires_at timestamptz)
language plpgsql volatile set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_id uuid;
  -- 244 random bits from the database's strong random source.
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires timestamptz := now() + interval '24 hours';
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Give your own e-mail address, for example platform.owner_setup_link(''me@example.com'')';
  end if;
  perform set_config('msq.platform_owner_change', 'on', true);
  select s.id into v_id from platform.staff s where s.role = 'platform_owner' for update;
  if v_id is null then
    insert into platform.staff (email_norm, role) values (v_email, 'platform_owner') returning id into v_id;
  else
    update platform.staff s set email_norm = v_email, state = 'active', app_enrolled_at = null where s.id = v_id;
  end if;
  perform set_config('msq.platform_owner_change', 'off', true);
  insert into staff_view.platform_owner as o (staff_id) values (v_id)
    on conflict (only_row) do update set staff_id = excluded.staff_id;
  delete from platform.staff_credential c where c.staff_id = v_id;
  delete from platform.staff_totp_factor f where f.staff_id = v_id;
  delete from platform.staff_backup_code b where b.staff_id = v_id;
  delete from platform.staff_password_reset r where r.staff_id = v_id;
  update platform.staff_session s set revoked_at = now() where s.staff_id = v_id and s.revoked_at is null;
  -- Earlier links stop working, and so does an attempt that one of them already opened.
  update platform.staff_invitation i
    set superseded_at = coalesce(i.superseded_at, now()), attempt_expires_at = least(i.attempt_expires_at, now())
    where (i.staff_id = v_id or i.email_norm = v_email) and i.completed_at is null;
  insert into platform.staff_invitation (email_norm, purpose, staff_id, token_hash, expires_at)
    values (v_email, 'reenrol', v_id, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_expires);
  insert into platform.staff_audit (action, region, target_staff_id) values ('staff.owner_link', 'eu', v_id);
  return query select '/setup/' || v_token, v_id, v_expires;
end
$$;

-- `id` = the audit entry that opened it. Works only in the staff session that created it (SEC-077 a).
create table platform.knowledge_grant (
  id                uuid primary key,
  staff_id          uuid not null references platform.staff (id) on delete cascade,
  staff_session_id  uuid not null references platform.staff_session (id) on delete cascade,
  account_id        uuid not null references public.account (id) on delete cascade,
  reason            text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default now() + interval '15 minutes'
                    check (expires_at <= created_at + interval '15 minutes'),
  revoked_at        timestamptz
);
create index knowledge_grant_session_idx on platform.knowledge_grant (staff_session_id);
create index knowledge_grant_account_idx on platform.knowledge_grant (account_id);

-- Role, configured row and a session that is still open. The app checks PLATFORM_OWNER_STAFF_ID as well.
create function staff_view.is_platform_owner(p_staff uuid, p_session uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from platform.staff s
                 join staff_view.platform_owner o on o.staff_id = s.id
                 join platform.staff_session x on x.staff_id = s.id
                 where s.id = p_staff and s.role = 'platform_owner' and s.state = 'active' and s.app_enrolled_at is not null
                   and x.id = p_session and x.revoked_at is null and not x.enrolment_only)
$$;

-- API-174.
create function staff_view.start_knowledge_access(p_staff uuid, p_session uuid, p_account uuid, p_reason text, p_request uuid)
returns table (grant_id uuid, expires_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_region text;
  v_id uuid;
begin
  if not staff_view.is_platform_owner(p_staff, p_session) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select a.region into v_region from public.account a where a.id = p_account;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, reason, request_id)
  values (p_staff, 'platform_owner', 'knowledge.access_start', v_region, p_account, v_reason, p_request)
  returning id into v_id;
  return query insert into platform.knowledge_grant as g (id, staff_id, staff_session_id, account_id, reason)
    values (v_id, p_staff, p_session, p_account, v_reason) returning g.id, g.expires_at;
end
$$;

-- API-175..API-177, step 1: the entry in the audit log, committed before anything is read (ADR-028 §1). Answers its id;
-- null: refused, and the refusal is in the log (EC-227, EC-228).
create function staff_view.record_knowledge_access(p_staff uuid, p_session uuid, p_grant uuid, p_kind text, p_item uuid,
                                                   p_request uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_grant platform.knowledge_grant;
  v_region text;
  v_found boolean;
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('list', 'item', 'file') then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select g.* into v_grant from platform.knowledge_grant g
    where g.id = p_grant and g.staff_id = p_staff and g.staff_session_id = p_session and g.revoked_at is null
      and g.expires_at > now() and staff_view.is_platform_owner(p_staff, p_session);
  if not found then
    insert into platform.staff_audit (actor_staff_id, actor_role, action, outcome, after, request_id)
    values (p_staff, (select s.role from platform.staff s where s.id = p_staff), 'permission.refused', 'refused',
            jsonb_build_object('permission', 'knowledge.open'), p_request);
    return null;
  end if;
  select a.region into v_region from public.account a where a.id = v_grant.account_id;
  v_found := case p_kind
    when 'list' then true
    when 'item' then exists (select 1 from public.kb_item k where k.id = p_item and k.account_id = v_grant.account_id
                               and k.trashed_at is null)
    else exists (select 1 from public.document d where d.id = p_item and d.account_id = v_grant.account_id
                   and d.purpose = 'knowledge' and d.trashed_at is null and d.status in ('processing', 'ready', 'no_text')) end;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, outcome, region, target_account_id, item_ids, after,
                                    reason, request_id)
  values (p_staff, 'platform_owner',
          case when not v_found then 'content.refused' when p_kind = 'list' then 'knowledge.list'
               when p_kind = 'item' then 'knowledge.item_open' else 'knowledge.file_open' end,
          case when v_found then 'done' else 'refused' end, v_region, v_grant.account_id,
          case when p_item is not null then array[p_item] end, jsonb_build_object('grantId', v_grant.id), v_grant.reason,
          p_request)
  returning id into v_id;
  return case when v_found then v_id end;
end
$$;

-- Step 2: what this entry allows, and nothing else. Only knowledge items and knowledge files can be read here; no entry of
-- the last minute, no content.
create function staff_view.knowledge_read(p_staff uuid, p_session uuid, p_entry uuid, p_after_at timestamptz, p_after_id uuid,
                                          p_limit integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_action text;
  v_item uuid;
  v_account uuid;
begin
  select e.action, e.item_ids[1], g.account_id into v_action, v_item, v_account
    from platform.staff_audit e
    join platform.knowledge_grant g on g.id = (e.after ->> 'grantId')::uuid and g.account_id = e.target_account_id
    where e.id = p_entry and e.outcome = 'done' and e.actor_staff_id = p_staff and e.at > now() - interval '1 minute'
      and e.action in ('knowledge.list', 'knowledge.item_open', 'knowledge.file_open')
      and g.staff_id = p_staff and g.staff_session_id = p_session and g.revoked_at is null and g.expires_at > now()
      and staff_view.is_platform_owner(p_staff, p_session);
  if not found then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;

  if v_action = 'knowledge.item_open' then
    return (select jsonb_build_object('id', k.id, 'title', coalesce(k.title, left(k.body, 80)), 'body', k.body,
                                      'scope', k.share_scope, 'updatedAt', k.updated_at)
            from public.kb_item k where k.id = v_item and k.account_id = v_account);
  elsif v_action = 'knowledge.file_open' then
    return (select jsonb_build_object('id', d.id, 'name', d.filename, 'mimeType', d.mime_type, 'sizeBytes', d.size_bytes,
                                      'storageKey', d.storage_key)
            from public.document d where d.id = v_item and d.account_id = v_account and d.purpose = 'knowledge');
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'id', x.id, 'title', x.title, 'scope', x.share_scope,
                                                 'updatedAt', x.updated_at) order by x.updated_at desc, x.id desc), '[]'::jsonb)
    from (select * from (
            select 'kb_item' as kind, k.id, coalesce(k.title, left(k.body, 80)) as title, k.share_scope, k.updated_at
              from public.kb_item k where k.account_id = v_account and k.trashed_at is null
            union all
            select 'knowledge_file', d.id, d.filename, d.share_scope, d.updated_at
              from public.document d where d.account_id = v_account and d.purpose = 'knowledge' and d.trashed_at is null
                and d.status in ('processing', 'ready', 'no_text')) u
          where p_after_at is null or (u.updated_at, u.id) < (p_after_at, p_after_id)
          order by u.updated_at desc, u.id desc
          limit least(greatest(p_limit, 1), 101)) x);
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. Clean-up and rights
-- -----------------------------------------------------------------------------------------------------
create or replace function platform.clean_up_staff_records() returns void
language sql volatile security definer set search_path = ''
as $$
  delete from platform.staff_audit a where a.at < now() - interval '2 years';
  delete from platform.staff_session s where s.expires_at < now() - interval '1 day';
  delete from platform.staff_challenge c where c.expires_at < now() - interval '1 day';
  delete from platform.staff_password_reset r where r.expires_at < now() - interval '1 day';
  delete from platform.knowledge_grant g where g.expires_at < now() - interval '1 day';
  delete from platform.staff_invitation i where i.expires_at < now() - interval '7 days';
  delete from platform.staff_totp_factor f where f.verified_at is null and f.created_at < now() - interval '1 day';
  delete from platform.staff_lockout l
    where l.window_start < now() - interval '1 day' and coalesce(l.locked_until, l.window_start) < now();
$$;

alter table platform.staff_password_reset enable row level security;
alter table platform.knowledge_grant enable row level security;
alter table staff_view.platform_owner enable row level security;
revoke all on platform.staff_password_reset, platform.knowledge_grant, staff_view.platform_owner
  from public, anon, authenticated;
grant select, insert, update, delete on platform.staff_password_reset to msq_global;
create policy staff_password_reset_global on platform.staff_password_reset for all to msq_global using (true) with check (true);

revoke execute on function staff_view.account_limits(uuid, uuid), staff_view.set_account_limits(uuid, uuid, jsonb, text, uuid),
  staff_view.login_summary(uuid), staff_view.find_login(uuid, text, uuid),
  staff_view.set_login_state(uuid, uuid, text, text, uuid), staff_view.is_platform_owner(uuid, uuid),
  staff_view.start_knowledge_access(uuid, uuid, uuid, text, uuid),
  staff_view.record_knowledge_access(uuid, uuid, uuid, text, uuid, uuid),
  staff_view.knowledge_read(uuid, uuid, uuid, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function staff_view.account_limits(uuid, uuid), staff_view.set_account_limits(uuid, uuid, jsonb, text, uuid),
  staff_view.find_login(uuid, text, uuid), staff_view.set_login_state(uuid, uuid, text, text, uuid),
  staff_view.start_knowledge_access(uuid, uuid, uuid, text, uuid),
  staff_view.record_knowledge_access(uuid, uuid, uuid, text, uuid, uuid),
  staff_view.knowledge_read(uuid, uuid, uuid, timestamptz, uuid, integer) to msq_staff;
