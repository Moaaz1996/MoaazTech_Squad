-- =====================================================================================================
-- CR-020 Wave C slice C3, part 1 (C3a) `wave_c_platform_staff` (ADR-027, ADR-032, ADR-038 §3, ADR-040, ADR-042;
-- SEC-055, SEC-060, SEC-079, SEC-084, SEC-086). US-114, US-116, US-128, US-130, US-133, US-134, US-124; FR-131..FR-133;
-- RULE-115..RULE-117, RULE-120, RULE-124, RULE-132..RULE-134, RULE-136, RULE-137.
-- Design: data-model.md §2.12.1, §2.12.2, §2.12.4 (M5).
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. One transaction (`supabase db push` does this).
--
-- What it does (additive: no table, column or function is dropped):
--   1. Platform staff in `platform`: identities, credentials, authenticator factors, backup codes, sessions, sign-in
--      challenges, lockout, set-up links and the append-only staff audit log. No link to customer logins (ADR-042).
--      The platform owner's row is NOT created here (nobody's address is in this file): the owner runs
--      `platform.owner_setup_link('<address>')` once in the Supabase SQL editor (docs/08-qa-uat/staging-status.md).
--   2. Plans (`platform.plan`, three day-1 rows) and `public.account_subscription`.
--   3. Existing data: the oldest account gets the "Internal" plan without an end (ADR-036 amendment); every other account
--      that is active today gets the default trial of its type, starting now. Accounts that wait stay without a plan.
--   4. "Can act" = state `active` AND a live subscription (RULE-132): `app.account_writable()` checks both. Seats,
--      invitations, enabled agents and active tasks read the plan (or the account's own override).
--   5. `staff_view`: the only thing the staff role `msq_staff` reaches: views with ids, names, numbers and states (never
--      content, RULE-116) and definer functions that check the staff member again and write the audit entry in the same
--      transaction.
--
-- The deployed C2 code keeps working with it (existing active accounts stay writable). Rollback: restore the bodies of
-- `app.account_writable`, `app.account_seat_limit`, `app.account_daily_invitations`, `app.check_enabled_agent_limit` and
-- `app.check_active_task_limit` from 20261219010000, 20261225000000 and 20261121000000, then drop schema `staff_view`,
-- `public.account_subscription` and the new `platform` tables. Prefer a forward fix.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Staff identities (ADR-027 §1, ADR-042)
-- -----------------------------------------------------------------------------------------------------
create function platform.staff_permissions_valid(p text[]) returns boolean
language sql immutable set search_path = ''
as $$
  select p <@ array['accounts.view', 'members.view', 'usage.view', 'errors.view', 'accounts.state', 'accounts.limits',
                    'catalogue.manage']::text[]
$$;

create table platform.staff (
  id               uuid primary key default gen_random_uuid(),
  email_norm       text not null
                   check (email_norm = lower(btrim(email_norm)) and char_length(email_norm) between 3 and 320),
  role             text not null check (role in ('platform_owner', 'account_manager', 'operations')),
  permissions      text[] not null default '{}' check (platform.staff_permissions_valid(permissions)),
  state            text not null default 'active' check (state in ('active', 'removed')),
  app_enrolled_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint staff_owner_permissions_implicit check (role <> 'platform_owner' or permissions = '{}')
);
create unique index staff_email_uk on platform.staff (email_norm);
create unique index staff_one_platform_owner_uk on platform.staff (role) where role = 'platform_owner';
create trigger staff_set_updated_at before update on platform.staff
  for each row execute function app.set_updated_at();
comment on table platform.staff is
  'CR-020 C3 (RULE-115, RULE-137): people who run the platform. Never joined with identity.login or auth.users.';

-- RULE-115, SEC-060: the platform owner is created, removed, renamed or replaced only by the migration role itself (the
-- owner of this table, connected as itself) with the setting on. Any role could turn the setting on, so it is not enough alone.
create function platform.staff_guard_platform_owner() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_owner boolean := (tg_op <> 'INSERT' and old.role = 'platform_owner') or (tg_op <> 'DELETE' and new.role = 'platform_owner');
begin
  if tg_op = 'UPDATE' and v_owner and new.role = old.role and new.id = old.id and new.email_norm = old.email_norm
     and new.state = old.state and new.permissions = old.permissions then
    return new;   -- only `app_enrolled_at` (and `updated_at`) moved
  end if;
  if v_owner and not (
       session_user = (select pg_catalog.pg_get_userbyid(c.relowner) from pg_catalog.pg_class c where c.oid = tg_relid)
       and coalesce(current_setting('msq.platform_owner_change', true), '') = 'on') then
    raise exception 'PLATFORM_OWNER_PROTECTED' using errcode = 'P0001', hint = 'RULE-115';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
create trigger staff_guard_platform_owner before insert or update or delete on platform.staff
  for each row execute function platform.staff_guard_platform_owner();

create table platform.staff_credential (
  staff_id             uuid primary key references platform.staff (id) on delete cascade,
  password_hash        text not null check (password_hash ~ '^\$(argon2id|scrypt)\$' and char_length(password_hash) <= 400),
  pepper_version       integer not null check (pepper_version > 0),
  password_changed_at  timestamptz not null,
  updated_at           timestamptz not null default now()
);

create table platform.staff_totp_factor (
  id               uuid primary key,
  staff_id         uuid not null references platform.staff (id) on delete cascade,
  ciphertext       bytea not null,
  iv               bytea not null,
  wrapped_dek      bytea not null,
  kek_version      integer not null check (kek_version > 0),
  verified_at      timestamptz,
  last_used_step   bigint,
  failed_attempts  integer not null default 0 check (failed_attempts between 0 and 5),
  created_at       timestamptz not null default now()
);
create unique index staff_totp_one_verified_uk on platform.staff_totp_factor (staff_id) where verified_at is not null;
create unique index staff_totp_one_pending_uk on platform.staff_totp_factor (staff_id) where verified_at is null;

create table platform.staff_backup_code (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references platform.staff (id) on delete cascade,
  set_id      uuid not null,
  code_hash   text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  constraint staff_backup_code_uk unique (staff_id, code_hash)
);
-- RULE-136: one set per staff member; a new set needs the old rows deleted first, in the same transaction.
create function platform.staff_backup_code_one_set() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from platform.staff_backup_code b where b.staff_id = new.staff_id and b.set_id <> new.set_id) then
    raise exception 'BACKUP_CODE_SET_EXISTS' using errcode = 'P0001', hint = 'RULE-136';
  end if;
  return new;
end
$$;
create trigger staff_backup_code_one_set before insert on platform.staff_backup_code
  for each row execute function platform.staff_backup_code_one_set();

create table platform.staff_session (
  id                 uuid primary key default gen_random_uuid(),
  token_hash         text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  staff_id           uuid not null references platform.staff (id) on delete cascade,
  enrolment_only     boolean not null default false,
  with_backup_code   boolean not null default false,
  created_at         timestamptz not null,
  last_activity_at   timestamptz not null,
  expires_at         timestamptz not null,
  reauth_token_hash  text check (reauth_token_hash ~ '^[0-9a-f]{64}$'),
  reauth_expires_at  timestamptz,
  revoked_at         timestamptz,
  ip_hash            text check (ip_hash ~ '^[0-9a-f]{64}$'),
  user_agent         text check (char_length(user_agent) <= 120),
  constraint staff_session_max_length check (
    expires_at > created_at
    and expires_at <= created_at + case when enrolment_only then interval '30 minutes' else interval '2 hours' end),
  constraint staff_session_reauth_pair check ((reauth_token_hash is null) = (reauth_expires_at is null))
);
create unique index staff_session_token_uk on platform.staff_session (token_hash);
create index staff_session_staff_idx on platform.staff_session (staff_id) where revoked_at is null;

-- The step between the password (API-198) and the app code (API-199).
create table platform.staff_challenge (
  id          uuid primary key default gen_random_uuid(),
  token_hash  text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  staff_id    uuid not null references platform.staff (id) on delete cascade,
  created_at  timestamptz not null,
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create unique index staff_challenge_token_uk on platform.staff_challenge (token_hash);

-- RULE-066 numbers, own counter; also for addresses that are not staff (ADR-042 §4).
create table platform.staff_lockout (
  email_key     text primary key check (email_key ~ '^[0-9a-f]{64}$'),
  failures      integer not null default 0 check (failures >= 0),
  window_start  timestamptz not null,
  locked_until  timestamptz
);

-- One-time set-up links (ADR-038 §3a) and the 15-minute attempt that follows the click.
create table platform.staff_invitation (
  id                     uuid primary key default gen_random_uuid(),
  email_norm             text not null
                         check (email_norm = lower(btrim(email_norm)) and char_length(email_norm) between 3 and 320),
  purpose                text not null check (purpose in ('invitation', 'reenrol')),
  staff_id               uuid references platform.staff (id) on delete cascade,
  role                   text check (role in ('account_manager', 'operations')),
  permissions            text[] check (platform.staff_permissions_valid(permissions)),
  token_hash             text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by             uuid references platform.staff (id) on delete set null,
  created_at             timestamptz not null default now(),
  expires_at             timestamptz not null,
  used_at                timestamptz,
  superseded_at          timestamptz,
  -- The attempt: hashes only, never the password or the code.
  attempt_token_hash     text check (attempt_token_hash ~ '^[0-9a-f]{64}$'),
  attempt_expires_at     timestamptz,
  new_password_hmac      text check (new_password_hmac ~ '^[0-9a-f]{64}$'),
  code_hash              text check (code_hash ~ '^[0-9a-f]{64}$'),
  code_sent_at           timestamptz,
  code_expires_at        timestamptz,
  code_attempts          integer not null default 0 check (code_attempts between 0 and 5),
  codes_sent             integer not null default 0 check (codes_sent between 0 and 5),
  completed_at           timestamptz,
  constraint staff_invitation_lifetime check (expires_at > created_at and expires_at <= created_at + interval '24 hours'),
  constraint staff_invitation_purpose check (
    case purpose when 'invitation' then role is not null and permissions is not null
                 else staff_id is not null and role is null and permissions is null end)
);
create unique index staff_invitation_token_uk on platform.staff_invitation (token_hash);
create unique index staff_invitation_attempt_uk on platform.staff_invitation (attempt_token_hash);
create unique index staff_invitation_open_uk on platform.staff_invitation (email_norm)
  where used_at is null and superseded_at is null;

-- A changed or removed staff member is signed out everywhere at once (ADR-038 §3); a removed one loses password, app and codes.
create function platform.staff_changed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update platform.staff_session s set revoked_at = now() where s.staff_id = new.id and s.revoked_at is null;
  if new.state = 'removed' then
    delete from platform.staff_credential c where c.staff_id = new.id;
    delete from platform.staff_totp_factor f where f.staff_id = new.id;
    delete from platform.staff_backup_code b where b.staff_id = new.id;
  end if;
  return null;
end
$$;
create trigger staff_changed after update of role, permissions, state, email_norm on platform.staff
  for each row when (old.role is distinct from new.role or old.permissions is distinct from new.permissions
                     or old.state is distinct from new.state or old.email_norm is distinct from new.email_norm)
  execute function platform.staff_changed();

-- -----------------------------------------------------------------------------------------------------
-- 2. Staff audit log (RULE-117, NFR-035): append-only, ids and metadata only
-- -----------------------------------------------------------------------------------------------------
create table platform.staff_audit (
  id                 uuid primary key default gen_random_uuid(),
  at                 timestamptz not null default now(),
  actor_staff_id     uuid,                 -- null: the migration role (the owner's runbook)
  actor_role         text check (actor_role in ('platform_owner', 'account_manager', 'operations')),
  action             text not null check (action ~ '^[a-z_]+\.[a-z_]+$' and char_length(action) <= 60),
  outcome            text not null default 'done' check (outcome in ('done', 'refused')),
  region             text check (region in ('eu')),
  target_account_id  uuid,
  target_user_id     uuid,
  target_staff_id    uuid,
  item_ids           uuid[],
  before             jsonb,
  after              jsonb,
  reason             text check (char_length(reason) between 1 and 500),
  request_id         uuid
);
create index staff_audit_at_idx on platform.staff_audit (at desc, id desc);
create index staff_audit_account_idx on platform.staff_audit (target_account_id, at desc);
create index staff_audit_actor_idx on platform.staff_audit (actor_staff_id, at desc);

-- Nobody changes an entry, and nobody removes one younger than two years, not even the owner of the table (SEC-060).
create function platform.staff_audit_append_only() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and old.at < now() - interval '2 years' then return old; end if;
  raise exception 'STAFF_AUDIT_APPEND_ONLY' using errcode = 'P0001', hint = 'RULE-117';
end
$$;
create trigger staff_audit_append_only before update or delete on platform.staff_audit
  for each row execute function platform.staff_audit_append_only();
create trigger staff_audit_no_truncate before truncate on platform.staff_audit
  for each statement execute function platform.staff_audit_append_only();

-- Hourly step: entries older than two years, and ended sessions, challenges, links and counters after a day.
create function platform.clean_up_staff_records() returns void
language sql volatile security definer set search_path = ''
as $$
  delete from platform.staff_audit a where a.at < now() - interval '2 years';
  delete from platform.staff_session s where s.expires_at < now() - interval '1 day';
  delete from platform.staff_challenge c where c.expires_at < now() - interval '1 day';
  delete from platform.staff_invitation i where i.expires_at < now() - interval '7 days';
  delete from platform.staff_totp_factor f where f.verified_at is null and f.created_at < now() - interval '1 day';
  delete from platform.staff_lockout l
    where l.window_start < now() - interval '1 day' and coalesce(l.locked_until, l.window_start) < now();
$$;

-- -----------------------------------------------------------------------------------------------------
-- 3. The platform owner's set-up link (ADR-036 M5, ADR-038 §3a, EC-241): run by the owner in the SQL editor
-- -----------------------------------------------------------------------------------------------------
-- First use creates his staff identity. Later uses are the last resort after a lost app and lost backup codes: password,
-- app, codes and sessions of the platform owner are gone at once and a new link works for 24 hours.
create function platform.owner_setup_link(p_email text)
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
  delete from platform.staff_credential c where c.staff_id = v_id;
  delete from platform.staff_totp_factor f where f.staff_id = v_id;
  delete from platform.staff_backup_code b where b.staff_id = v_id;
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
comment on function platform.owner_setup_link(text) is
  'CR-020 C3: the platform owner runs this himself in the SQL editor and opens the returned path on the admin host. The link is shown once.';

-- -----------------------------------------------------------------------------------------------------
-- 4. Plans (ADR-040 §1) and the subscription of an account (ADR-040 §2)
-- -----------------------------------------------------------------------------------------------------
create table platform.plan (
  id                             uuid primary key default gen_random_uuid(),
  code                           text not null check (code ~ '^[a-z0-9-]{2,40}$'),
  name_en                        text not null check (char_length(btrim(name_en)) between 1 and 60),
  name_ar                        text not null check (char_length(btrim(name_ar)) between 1 and 60),
  kind                           text not null check (kind in ('trial', 'paid', 'internal')),
  account_type                   text not null check (account_type in ('individual', 'organization')),
  trial_days                     integer check (trial_days between 1 and 365),
  is_default_trial               boolean not null default false,
  seat_limit                     integer not null check (seat_limit between 1 and 10000),
  enabled_agent_limit            integer not null check (enabled_agent_limit between 1 and 100),
  invitations_per_day            integer not null check (invitations_per_day between 0 and 50),
  storage_quota_bytes            bigint not null check (storage_quota_bytes >= 0),
  active_task_limit              integer not null check (active_task_limit between 0 and 1000),
  platform_search_monthly_limit  integer not null check (platform_search_monthly_limit between 0 and 100000),
  archived_at                    timestamptz,
  created_at                     timestamptz not null default now(),
  updated_at                     timestamptz not null default now(),
  constraint plan_code_uk unique (code),
  constraint plan_trial_days check ((kind = 'trial') = (trial_days is not null)),
  constraint plan_default_is_trial check (not is_default_trial or kind = 'trial'),
  constraint plan_seats check (case account_type when 'individual' then seat_limit = 1 else seat_limit >= 2 end)
);
create unique index plan_default_trial_uk on platform.plan (account_type) where is_default_trial and archived_at is null;
create trigger plan_set_updated_at before update on platform.plan
  for each row execute function app.set_updated_at();

-- Day-1 rows (owner's answer Q-7, 2026-12-18). He changes them in the plan settings (API-206, C3 part 2).
insert into platform.plan (code, name_en, name_ar, kind, account_type, trial_days, is_default_trial, seat_limit,
                           enabled_agent_limit, invitations_per_day, storage_quota_bytes, active_task_limit,
                           platform_search_monthly_limit)
values
  ('trial-individual', 'Trial – individual', 'تجربة – فردي', 'trial', 'individual', 14, true, 1, 10, 5, 1073741824, 5, 300),
  ('trial-organization', 'Trial – organization', 'تجربة – مؤسسة', 'trial', 'organization', 14, true, 5, 10, 5, 1073741824, 5, 300),
  ('internal', 'Internal', 'داخلي', 'internal', 'individual', null, false, 1, 100, 50, 1099511627776, 1000, 100000);

create table public.account_subscription (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.account (id) on delete cascade,
  plan_id          uuid not null references platform.plan (id),
  status           text not null check (status in ('trial', 'active', 'expired', 'cancelled')),
  starts_at        timestamptz not null default now(),
  ends_at          timestamptz,
  live_since       timestamptz not null default now(),   -- set again when staff give more time to an ended plan (EC-233)
  set_by_staff_id  uuid,                   -- no foreign key: a staff identity never blocks or joins customer rows
  reason           text check (char_length(reason) between 1 and 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint account_subscription_period check (ends_at is null or ends_at > starts_at)
);
create unique index account_subscription_current_uk on public.account_subscription (account_id)
  where status in ('trial', 'active');
create index account_subscription_end_idx on public.account_subscription (status, ends_at);
create index account_subscription_plan_idx on public.account_subscription (plan_id);
create trigger account_subscription_set_updated_at before update on public.account_subscription
  for each row execute function app.set_updated_at();
alter table public.account_subscription enable row level security;
-- CR-007 rule kept for every public table: the Data API role needs AAL2 (it has no grant here anyway, SEC-075).
create policy account_subscription_require_aal2 on public.account_subscription as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy account_subscription_tenant_select on public.account_subscription for select to msq_app
  using (account_id = (select app.current_account()));
-- SEC-058: no write grant; what staff wrote about the account (`reason`, who) is not shown to it.
grant select (id, account_id, plan_id, status, starts_at, ends_at, created_at) on public.account_subscription to msq_app;

-- Existing accounts (see the header).
insert into public.account_subscription (account_id, plan_id, status, live_since, reason)
select a.id, p.id, 'active', a.since, 'Account 1 (RULE-128)'
from (select id, coalesce(activated_at, created_at) as since from public.account where state = 'active' and type = 'individual' order by created_at, id limit 1) a
cross join platform.plan p where p.code = 'internal';
insert into public.account_subscription (account_id, plan_id, status, ends_at, live_since, reason)
select a.id, p.id, 'trial', now() + make_interval(days => p.trial_days), coalesce(a.activated_at, a.created_at),
       'Active before plans existed'
from public.account a
join platform.plan p on p.account_type = a.type and p.is_default_trial and p.archived_at is null
where a.state = 'active' and not exists (select 1 from public.account_subscription s where s.account_id = a.id);

-- -----------------------------------------------------------------------------------------------------
-- 5. What an account may do (RULE-124, RULE-132; ADR-040 §2, §5). Database clock only, never cached (SEC-084).
-- -----------------------------------------------------------------------------------------------------
create function app.subscription_live(p_account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.account_subscription s
                 where s.account_id = p_account and s.status in ('trial', 'active')
                   and (s.ends_at is null or s.ends_at > now()))
$$;

create or replace function app.account_writable(p_account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.account a where a.id = p_account and a.state = 'active')
     and app.subscription_live(p_account)
$$;

-- The state guard of a request (RULE-119, RULE-132): the state of the open account, whether its subscription is live, and
-- since when it can act without a break (work that was due before that is not made up for, EC-233).
create function app.current_account_access() returns table (state text, live boolean, acting_since timestamptz)
language sql stable security definer set search_path = ''
as $$
  select a.state, app.subscription_live(a.id),
         greatest(a.state_changed_at,
                  (select s.live_since from public.account_subscription s
                   where s.account_id = a.id and s.status in ('trial', 'active')))
  from public.account a where a.id = (select app.current_account())
$$;

-- The subscription that counts today: the current one, else the newest, since the account has its present type. A trial
-- whose end has passed reads `expired` from that second on.
create function app.account_subscription_now(p_account uuid)
returns table (id uuid, plan_id uuid, plan_kind text, plan_name_en text, plan_name_ar text, status text, live boolean,
               starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.plan_id, p.kind, p.name_en, p.name_ar,
         case when s.status in ('trial', 'active') and s.ends_at <= now() then 'expired' else s.status end,
         s.status in ('trial', 'active') and (s.ends_at is null or s.ends_at > now()),
         s.starts_at, s.ends_at
  from public.account_subscription s
  join public.account a on a.id = s.account_id
  join platform.plan p on p.id = s.plan_id
  where s.account_id = p_account and (a.upgraded_at is null or s.created_at >= a.upgraded_at)
  order by (s.status in ('trial', 'active')) desc, s.starts_at desc, s.id
  limit 1
$$;

-- Override, else the plan; an account without a plan yet shows the trial it will get (it cannot act anyway).
create function app.account_entitlements(p_account uuid)
returns table (seat_limit integer, enabled_agent_limit integer, invitations_per_day integer, storage_quota_bytes bigint,
               active_task_limit integer, platform_search_monthly_limit integer)
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then 1 else coalesce(l.seat_limit, p.seat_limit, 1) end,
         coalesce(l.enabled_agent_limit, p.enabled_agent_limit, 1),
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

create or replace function app.account_seat_limit(p_account uuid) returns integer
language sql stable security definer set search_path = ''
as $$ select e.seat_limit from app.account_entitlements(p_account) e $$;
create or replace function app.account_daily_invitations(p_account uuid) returns integer
language sql stable security definer set search_path = ''
as $$ select e.invitations_per_day from app.account_entitlements(p_account) e $$;

-- For the open account (settings page, limits shown in the app).
create function app.current_account_entitlements()
returns table (seat_limit integer, enabled_agent_limit integer, invitations_per_day integer, storage_quota_bytes bigint,
               active_task_limit integer, platform_search_monthly_limit integer)
language sql stable security definer set search_path = ''
as $$ select e.* from app.account_entitlements((select app.current_account())) e $$;
create function app.current_subscription()
returns table (id uuid, plan_id uuid, plan_kind text, plan_name_en text, plan_name_ar text, status text, live boolean,
               starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = ''
as $$ select s.* from app.account_subscription_now((select app.current_account())) s $$;

-- The account menu (API-135): the subscriptions of the accounts one login belongs to.
create function app.my_subscriptions(p_user uuid)
returns table (account_id uuid, plan_id uuid, plan_name_en text, plan_name_ar text, status text, live boolean,
               starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.account_id, s.plan_id, s.plan_name_en, s.plan_name_ar, s.status, s.live, s.starts_at, s.ends_at
  from public.membership m
  cross join lateral app.account_subscription_now(m.account_id) s
  where m.user_id = p_user and m.state = 'active'
$$;

-- EC-210: a Telegram user whose linked account is deactivated gets that answer instead of "private assistant" (nobody can
-- open the account, so `app.channel_link_by_external` finds no link for it).
create function app.channel_account_deactivated(p_external text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.channel_link l
                 join public.account a on a.id = l.account_id and a.state = 'deactivated'
                 join public.membership m on m.account_id = a.id and m.user_id = l.owner_user_id and m.state = 'active'
                 where l.channel = 'telegram' and l.external_user_id = p_external and l.status = 'active')
$$;

-- RULE-067 and RULE-026 now read the plan. Security definer: the count is over the whole account, not only over the rows
-- the member may see (tracking tasks are private to a member since C1).
create or replace function app.check_enabled_agent_limit() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.agent a where a.account_id = new.account_id and a.enabled)
     > (select e.enabled_agent_limit from app.account_entitlements(new.account_id) e) then
    raise exception using errcode = 'check_violation', message = 'AGENT_LIMIT_REACHED', hint = 'RULE-067';
  end if;
  return null;
end
$$;
create or replace function app.check_active_task_limit() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.scheduled_task t where t.account_id = new.account_id and t.status = 'active')
     > (select e.active_task_limit from app.account_entitlements(new.account_id) e) then
    raise exception using errcode = 'check_violation', message = 'TASK_LIMIT_REACHED', hint = 'RULE-026';
  end if;
  return null;
end
$$;

revoke execute on function app.subscription_live(uuid), app.current_account_access(), app.account_subscription_now(uuid),
  app.account_entitlements(uuid), app.current_account_entitlements(), app.current_subscription(),
  app.my_subscriptions(uuid), app.channel_account_deactivated(text) from public;
grant execute on function app.current_account_access(), app.current_account_entitlements(), app.current_subscription(),
  app.subscription_live(uuid) to msq_app;
grant execute on function app.my_subscriptions(uuid), app.channel_account_deactivated(text) to msq_global;
grant execute on function app.subscription_live(uuid), app.account_entitlements(uuid), app.my_subscriptions(uuid)
  to msq_system;

-- -----------------------------------------------------------------------------------------------------
-- 6. `staff_view`: metadata only (RULE-116, ADR-027 §2)
-- -----------------------------------------------------------------------------------------------------
create schema staff_view;
revoke all on schema staff_view from public;
alter default privileges in schema staff_view revoke all on tables from public, anon, authenticated;

create view staff_view.account_summary with (security_barrier = true) as
select a.id as account_id, a.type, case when a.type = 'organization' then a.name end as name, a.region, a.state,
       a.created_at, a.activated_at, a.state_changed_at, a.delete_after,
       m.user_id as owner_user_id, u.email as owner_email,
       s.plan_id, s.plan_name_en, s.plan_name_ar, coalesce(s.status, 'none') as subscription_status,
       coalesce(s.live, false) as subscription_live, s.starts_at as subscription_starts_at,
       s.ends_at as subscription_ends_at
from public.account a
left join public.membership m on m.account_id = a.id and m.role = 'owner' and m.state = 'active'
left join public.app_user u on u.id = m.user_id
left join lateral app.account_subscription_now(a.id) s on true;

create view staff_view.account_numbers with (security_barrier = true) as
select a.id as account_id,
       (select count(*)::int from public.membership m where m.account_id = a.id and m.state = 'active') as members,
       (select count(*)::int from public.invitation i where i.account_id = a.id and i.expires_at > now()
          and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null) as open_invitations,
       (select count(*)::int from public.message x where x.account_id = a.id
          and x.created_at > now() - interval '30 days') as messages_30d,
       coalesce(ai.tokens, 0)::bigint as ai_tokens_30d, coalesce(ai.cost, 0)::bigint as ai_cost_micros_usd_30d,
       (coalesce(d.bytes, 0)
        + (select coalesce(sum(coalesce(g.upload_size_bytes, 0)), 0) from public.meeting g where g.account_id = a.id)
        + (select coalesce(sum(coalesce(c.size_bytes, 0)), 0) from public.meeting_chunk c where c.account_id = a.id)
       )::bigint as storage_bytes,
       coalesce(d.files, 0)::int as files,
       (select count(*)::int from public.agent g where g.account_id = a.id and g.enabled) as agents,
       (select count(*)::int from public.scheduled_task t where t.account_id = a.id and t.status = 'active') as active_tasks,
       k.provider as ai_provider,
       case when k.provider is null then 'none' when k.status = 'active' then 'ok' else 'failing' end as ai_status,
       e.seat_limit, e.enabled_agent_limit, e.invitations_per_day, e.storage_quota_bytes, e.active_task_limit,
       e.platform_search_monthly_limit
from public.account a
left join lateral (select sum(y.tokens_in::bigint + y.tokens_out) as tokens, sum(y.cost_micros_usd) as cost
                   from public.ai_usage y where y.account_id = a.id and y.created_at > now() - interval '30 days') ai on true
left join lateral (select sum(f.size_bytes) as bytes, count(*) as files from public.document f where f.account_id = a.id) d
  on true
left join lateral (select c.provider, c.status from public.ai_connection c
                   where c.account_id = a.id and c.purpose = 'chat' order by (c.role = 'primary') desc limit 1) k on true
left join lateral app.account_entitlements(a.id) e on true;

create view staff_view.member_list with (security_barrier = true) as
select m.account_id, m.user_id, u.email, u.display_name, m.role, m.state, m.joined_at, l.totp_enabled,
       (select max(s.created_at) from ops.user_session s where s.user_id = m.user_id) as last_sign_in_at
from public.membership m
join public.app_user u on u.id = m.user_id
left join identity.login l on l.user_id = m.user_id;

create view staff_view.plan_list with (security_barrier = true) as
select p.id, p.code, p.name_en, p.name_ar, p.kind, p.account_type, p.trial_days, p.is_default_trial, p.seat_limit,
       p.enabled_agent_limit, p.invitations_per_day, p.storage_quota_bytes, p.active_task_limit,
       p.platform_search_monthly_limit, p.archived_at, p.created_at, p.updated_at,
       (select count(*)::int from public.account_subscription s where s.plan_id = p.id and s.status in ('trial', 'active')
          and (s.ends_at is null or s.ends_at > now())) as account_count
from platform.plan p;

-- The staff member of a call, read again in the same transaction. Returns the role; refuses anybody else.
create function staff_view.require_staff(p_staff uuid, p_permission text) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text;
begin
  select s.role into v_role from platform.staff s
    where s.id = p_staff and s.state = 'active' and s.app_enrolled_at is not null
      and (s.role = 'platform_owner' or p_permission = any (s.permissions));
  if v_role is null then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  return v_role;
end
$$;

-- Audit before data (ADR-027 §2, W-C3a): the caller commits this first and reads the view only afterwards. False: there is
-- no such account (nothing to log).
create function staff_view.record_view(p_staff uuid, p_action text, p_account uuid, p_request uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, case p_action when 'account.view' then 'accounts.view'
                                                                 when 'members.view' then 'members.view' end);
  v_region text;
begin
  select a.region into v_region from public.account a where a.id = p_account;
  if not found then return false; end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, region, target_account_id, request_id)
  values (p_staff, v_role, p_action, v_region, p_account, p_request);
  return true;
end
$$;

-- API-172 (RULE-119, RULE-120, RULE-132; ADR-032 §1, ADR-040 §4; SEC-079). One transaction: state, first subscription,
-- sessions and audit entry. A subscription starts only when the account never had one for its present type, so read-only and
-- back never restarts a trial.
create function staff_view.set_account_state(p_staff uuid, p_account uuid, p_state text, p_plan uuid, p_reason text,
                                             p_request uuid)
returns table (owner_user_id uuid, previous_state text, plan_started boolean, trial_ends_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role text := staff_view.require_staff(p_staff, 'accounts.state');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account public.account;
  v_plan platform.plan;
  v_ends timestamptz;
  v_started boolean := false;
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
    v_ends := now() + make_interval(days => v_plan.trial_days);   -- null for a plan without an end
    insert into public.account_subscription (account_id, plan_id, status, starts_at, ends_at, set_by_staff_id, reason)
    values (p_account, v_plan.id, case v_plan.kind when 'trial' then 'trial' else 'active' end, now(), v_ends, p_staff,
            v_reason);
    v_started := true;
  elsif p_plan is not null then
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
            || case when v_started then jsonb_build_object('plan', v_plan.code, 'endsAt', v_ends) else '{}'::jsonb end,
          v_reason, p_request);

  return query select (select m.user_id from public.membership m
                       where m.account_id = p_account and m.role = 'owner' and m.state = 'active'),
                      v_account.state, v_started, case when v_plan.kind = 'trial' then v_ends end;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 7. Grants and policies
-- -----------------------------------------------------------------------------------------------------
alter table platform.staff enable row level security;
alter table platform.staff_credential enable row level security;
alter table platform.staff_totp_factor enable row level security;
alter table platform.staff_backup_code enable row level security;
alter table platform.staff_session enable row level security;
alter table platform.staff_challenge enable row level security;
alter table platform.staff_lockout enable row level security;
alter table platform.staff_invitation enable row level security;
alter table platform.staff_audit enable row level security;
alter table platform.plan enable row level security;

-- PostgreSQL lets everybody execute a new function, and default privileges per schema cannot take that away: they are
-- revoked by name. `owner_setup_link` stays with the database owner alone (the SQL editor).
revoke execute on all functions in schema platform, staff_view from public, anon, authenticated;

-- The staff sign-in (admin host only) runs on the login connection. No delete on staff or audit.
grant select, insert, update on platform.staff to msq_global;
create policy staff_global on platform.staff for all to msq_global using (true) with check (true);
grant select, insert on platform.staff_audit to msq_global;
create policy staff_audit_global_select on platform.staff_audit for select to msq_global using (true);
create policy staff_audit_global_insert on platform.staff_audit for insert to msq_global with check (true);
do $$
declare
  t text;
begin
  foreach t in array array['staff_credential', 'staff_totp_factor', 'staff_backup_code', 'staff_session',
                           'staff_challenge', 'staff_lockout', 'staff_invitation']
  loop
    execute format('grant select, insert, update, delete on platform.%I to msq_global', t);
    execute format('create policy %I on platform.%I for all to msq_global using (true) with check (true)', t || '_global', t);
  end loop;
end
$$;
grant execute on function platform.staff_permissions_valid(text[]) to msq_global;

-- System steps: the hourly clean-up, and the plan of the account the owner bootstrap creates.
grant usage on schema platform to msq_system;
grant execute on function platform.clean_up_staff_records() to msq_system;
grant select on platform.plan to msq_system;
create policy plan_system_select on platform.plan for select to msq_system using (true);
grant select, insert on public.account_subscription to msq_system;

-- The staff pages: views and two functions, nothing else in the database (ADR-027 §2).
grant usage on schema staff_view to msq_staff;
grant select on staff_view.account_summary, staff_view.account_numbers, staff_view.member_list, staff_view.plan_list
  to msq_staff;
grant execute on function staff_view.require_staff(uuid, text), staff_view.record_view(uuid, text, uuid, uuid),
  staff_view.set_account_state(uuid, uuid, text, uuid, text, uuid) to msq_staff;
-- Set-returning helpers inside the views run with the reader's right to execute them; they return ids, states and numbers.
grant execute on function app.account_subscription_now(uuid), app.account_entitlements(uuid) to msq_staff;
