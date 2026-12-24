-- =====================================================================================================
-- CR-020 Wave C slice C2, part 1 (C2a) `wave_c_sign_up` (ADR-039, ADR-037 §4, ADR-038 §2, ADR-023; SEC-061, SEC-082,
-- W-C2b). US-103, US-105, US-106, FR-119, FR-121, FR-122, RULE-100, RULE-101, RULE-105, RULE-119, RULE-120.
-- Design: data-model.md §2.12.2 (`signup_pending`, `terms_acceptance`, `login_activity`), §2.12.4.
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. One transaction (`supabase db push` does this).
--
-- What it does (additive; no existing row changes; the deployed C1 code keeps working with it):
--   1. `identity.signup_pending`: one unfinished sign-up per address, at most 24 hours. Only hashes of the token, the
--      code and the IP. The password is never here (it goes to Supabase Auth only).
--   2. `identity.terms_acceptance` and `identity.login_activity`, per customer login.
--   3. Look-ups for the sign-in role (SEC-070: about one login or one address, never a list of others):
--      `app.my_accounts()` (the account menu) and `app.sign_up_address()` (does this address have a login, or an
--      unfinished Supabase user?); for the system steps `app.unfinished_auth_users()` (the clean-up, W-C2b); for the
--      open account `app.current_account_usage()` (counts only).
--   4. Notifications and their deliveries can be written in every account state: a security alert ("your password was
--      changed") must reach the owner of an account that still waits for activation. Content stays behind the wall.
--
-- Rollback: drop the four functions and the three tables, then re-create the five `*_account_writable_*` policies of
-- step 4 as in 20261219010000 §7 (only before the C2 code is deployed). Prefer a forward fix.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Unfinished sign-ups (RULE-101, ADR-039 §1)
-- -----------------------------------------------------------------------------------------------------
create table identity.signup_pending (
  id                 uuid primary key default gen_random_uuid(),
  email_norm         text not null
                     check (email_norm = lower(btrim(email_norm)) and char_length(email_norm) between 3 and 320),
  auth_user_id       uuid not null references auth.users (id) on delete cascade,
  token_hash         text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  account_type       text not null check (account_type in ('individual', 'organization')),
  organization_name  text,
  ui_language        text not null check (ui_language in ('ar', 'en')),
  time_zone          text not null check (char_length(time_zone) between 1 and 64),
  terms_version      text not null check (char_length(terms_version) between 1 and 32),
  terms_accepted_at  timestamptz not null,
  code_hash          text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  code_expires_at    timestamptz not null,
  code_attempts      integer not null default 0 check (code_attempts between 0 and 5),
  -- The request that is finishing this sign-up (a crash frees it after two minutes).
  claimed_at         timestamptz,
  ip_hash            text not null,
  created_at         timestamptz not null default now(),
  expires_at         timestamptz not null,
  check ((account_type = 'organization') = (organization_name is not null)),
  check (organization_name is null or char_length(btrim(organization_name)) between 2 and 80),
  check (expires_at > created_at and expires_at <= created_at + interval '24 hours')
);
create unique index signup_pending_email_uk on identity.signup_pending (email_norm);
create unique index signup_pending_token_uk on identity.signup_pending (token_hash);
create unique index signup_pending_auth_user_uk on identity.signup_pending (auth_user_id);
create index signup_pending_expires_idx on identity.signup_pending (expires_at);
alter table identity.signup_pending enable row level security;
comment on table identity.signup_pending is
  'CR-020 C2 (RULE-101): sign-ups whose e-mailed code was not entered yet. Hashes only; deleted after 24 hours.';

-- -----------------------------------------------------------------------------------------------------
-- 2. Accepted terms and the login's own security events (RULE-101, FR-144, FR-067)
-- -----------------------------------------------------------------------------------------------------
create table identity.terms_acceptance (
  user_id      uuid not null references identity.login (user_id) on delete cascade,
  version      text not null check (char_length(version) between 1 and 32),
  accepted_at  timestamptz not null,
  primary key (user_id, version)
);
alter table identity.terms_acceptance enable row level security;

create table identity.login_activity (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references identity.login (user_id) on delete cascade,
  event       text not null check (event in ('signed_up', 'account_created', 'account_opened')),
  account_id  uuid,
  ip_hash     text,
  user_agent  text check (user_agent is null or char_length(user_agent) <= 512),
  created_at  timestamptz not null default now()
);
create index login_activity_user_idx on identity.login_activity (user_id, created_at desc);
alter table identity.login_activity enable row level security;

-- The sign-in role works on unfinished sign-ups and adds events; it never changes or reads back an event.
grant select, insert, update, delete on identity.signup_pending to msq_global;
create policy signup_pending_global on identity.signup_pending for all to msq_global using (true) with check (true);
grant insert on identity.login_activity to msq_global;
create policy login_activity_global_insert on identity.login_activity for insert to msq_global with check (true);
-- The named system steps: finish a sign-up, create an account, clean up.
grant select, insert, update, delete on identity.signup_pending, identity.terms_acceptance, identity.login_activity
  to msq_system;

-- -----------------------------------------------------------------------------------------------------
-- 3. Look-ups
-- -----------------------------------------------------------------------------------------------------
-- The account menu (API-135, ADR-037 §4): the active memberships of one login. No content, no other member.
create function app.my_accounts(p_user uuid)
returns table (account_id uuid, account_type text, name text, role text, state text, created_at timestamptz,
               can_open boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.type, case when a.type = 'organization' then a.name end, m.role, a.state, a.created_at,
         (a.state in ('active', 'read_only') or (a.state = 'deleting' and m.role = 'owner'))
  from public.membership m
  join public.account a on a.id = m.account_id
  where m.user_id = p_user and m.state = 'active'
  order by (a.type = 'individual') desc, lower(a.name), a.created_at, a.id
$$;

-- API-130: what one address is today. `login_user_id`: it has a customer login. `unfinished_user_id`: Supabase knows
-- it, but no login exists (an earlier unfinished sign-up, SEC-061). Never told to the browser (EC-170).
create function app.sign_up_address(p_email_norm text)
returns table (login_user_id uuid, unfinished_user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select l.user_id from identity.login l where l.email_norm = p_email_norm),
    (select u.id from auth.users u
     where lower(u.email) = p_email_norm
       and not exists (select 1 from identity.login l where l.user_id = u.id)
     order by u.created_at limit 1)
$$;

-- The hourly clean-up (ADR-039 §3, W-C2b): Supabase users older than `p_before` with neither a login nor an
-- unfinished sign-up that is still valid at `p_now`. A person with a login is never in the answer.
create function app.unfinished_auth_users(p_before timestamptz, p_now timestamptz, p_limit integer)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from auth.users u
  where u.created_at < p_before
    and not exists (select 1 from identity.login l where l.user_id = u.id)
    and not exists (select 1 from public.app_user p where p.id = u.id)
    and not exists (select 1 from identity.signup_pending s where s.auth_user_id = u.id and s.expires_at > p_now)
  order by u.created_at
  limit least(greatest(p_limit, 0), 500)
$$;

-- API-146: how much of its limits the open account uses. Counts only, for the account of the context, whoever of its
-- members asks (a member's own query would count only the items that member may see).
create function app.current_account_usage()
returns table (members integer, storage_bytes bigint, active_tasks integer, agents integer)
language sql
stable
security definer
set search_path = ''
as $$
  with a as (select app.current_account() as id)
  select
    (select count(*)::int from public.membership m, a where m.account_id = a.id and m.state = 'active'),
    (select coalesce(sum(d.size_bytes), 0) from public.document d, a where d.account_id = a.id)::bigint
      + (select coalesce(sum(coalesce(g.upload_size_bytes, 0)), 0) from public.meeting g, a where g.account_id = a.id)::bigint
      + (select coalesce(sum(coalesce(c.size_bytes, 0)), 0) from public.meeting_chunk c, a where c.account_id = a.id)::bigint,
    (select count(*)::int from public.scheduled_task t, a where t.account_id = a.id and t.status = 'active'),
    (select count(*)::int from public.agent g, a where g.account_id = a.id and g.enabled)
  from a where a.id is not null
$$;

revoke execute on function app.my_accounts(uuid), app.sign_up_address(text), app.current_account_usage(),
  app.unfinished_auth_users(timestamptz, timestamptz, integer) from public;
grant execute on function app.current_account_usage() to msq_app;
grant execute on function app.my_accounts(uuid), app.sign_up_address(text) to msq_global;
grant execute on function app.my_accounts(uuid), app.unfinished_auth_users(timestamptz, timestamptz, integer)
  to msq_system;

-- -----------------------------------------------------------------------------------------------------
-- 4. Alerts in every account state (RULE-119 keeps content closed; RULE-044, NFR-008)
-- -----------------------------------------------------------------------------------------------------
drop policy notification_account_writable_insert on public.notification;
drop policy notification_account_writable_delete on public.notification;
drop policy notification_delivery_account_writable_insert on public.notification_delivery;
drop policy notification_delivery_account_writable_update on public.notification_delivery;
drop policy notification_delivery_account_writable_delete on public.notification_delivery;
