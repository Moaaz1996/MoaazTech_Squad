-- =====================================================================================================
-- CR-020 Wave C slice C1, step M4 `wave_c_identity` (ADR-036 M4 and amendment rev 3; ADR-037 §3; ADR-038 §2;
-- ADR-022 amendment rev 3; SEC-070, SEC-085). US-119, FR-137, RULE-100, RULE-128.
-- Design: data-model.md §2.12.2 (`identity.login`, `user_session`), §2.12.3, §2.12.4.
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. Apply after 20261219020000 (M3), as one transaction.
--
-- What it does (the identity split inside the one EU database):
--   * schemas `identity` (customer logins) and `platform` (staff, plans, catalogue: tables arrive in C3 and C5);
--     their default privileges grant nothing to anon, authenticated or any app role (SEC-085);
--   * `identity.login`: one row per customer login, from `auth.users` + `app_user` (e-mail normalised, `state =
--     'active'`, `password_set = true`, `totp_enabled` moved from `app_user`, `last_account_id` = the person's
--     account). No `login_method`, index or directory rows (deferred, ADR-037 / ADR-039);
--   * the sign-in tables (`ops.user_session`, `ops.auth_challenge`, `ops.auth_email_code`) are keyed by the login;
--   * `msq_global` serves the login-level tables (logins, sessions, challenges, codes, lockouts, rate limits) and
--     reads the person profile (`app_user` id, e-mail, display name); it has no privilege on account content;
--     `msq_app` has no privilege on `identity` or `platform` (catalogue test, SEC-085).
-- STOP AND LIST: a person without a Supabase login and two logins with the same normalised e-mail stop the
-- migration with the list (ids only).
--
-- Rollback (only before the C1 code is deployed): re-add `app_user.totp_enabled` from `identity.login`, point the
-- three foreign keys back at `public.app_user`, drop the `msq_global` grants and policies and drop schemas
-- `identity` and `platform`. Prefer a forward fix.
-- =====================================================================================================

do $$
declare
  conflicts text;
begin
  select string_agg(line, '; ' order by line) into conflicts
  from (
    select 'person ' || u.id || ': no sign-in login' as line
    from public.app_user u where not exists (select 1 from auth.users au where au.id = u.id)
    union all
    select 'e-mail used by ' || count(*) || ' people: ' || string_agg(u.id::text, ', ' order by u.id)
    from public.app_user u group by lower(btrim(u.email)) having count(*) > 1
  ) c;
  if conflicts is not null then
    raise exception 'WAVE_C_M4_CONFLICTS: %', conflicts
      using hint = 'ADR-036: nothing was changed. Resolve each listed row with the owner, then apply again.';
  end if;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 1. Schemas (no default grants, SEC-085)
-- -----------------------------------------------------------------------------------------------------
create schema if not exists identity;
create schema if not exists platform;
revoke all on schema identity, platform from public;
alter default privileges in schema identity revoke all on tables from public, anon, authenticated;
alter default privileges in schema platform revoke all on tables from public, anon, authenticated;
alter default privileges in schema identity revoke execute on functions from public;
alter default privileges in schema platform revoke execute on functions from public;

-- -----------------------------------------------------------------------------------------------------
-- 2. Customer logins (customer logins only; staff identities are separate, ADR-042)
-- -----------------------------------------------------------------------------------------------------
create table identity.login (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  email_norm       text not null check (email_norm = lower(btrim(email_norm)) and char_length(email_norm) between 3 and 320),
  state            text not null default 'active' check (state in ('active', 'deactivated', 'deleting')),
  password_set     boolean not null default true,
  totp_enabled     boolean not null default false,
  last_account_id  uuid references public.account (id) on delete set null,
  delete_after     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index login_email_norm_uk on identity.login (email_norm);
create trigger login_set_updated_at before update on identity.login
  for each row execute function app.set_updated_at();
alter table identity.login enable row level security;

comment on column identity.login.totp_enabled is
  'CR-017 RULE-091 (moved from public.app_user by CR-020 M4): true = the optional authenticator app is on. Changed only by the server.';

insert into identity.login (user_id, email_norm, totp_enabled, last_account_id, created_at)
select u.id, lower(btrim(u.email)), u.totp_enabled,
       (select m.account_id from public.membership m where m.user_id = u.id and m.state = 'active'
        order by m.joined_at limit 1),
       u.created_at
from public.app_user u;

-- The person profile keeps the e-mail copy and the display name; the sign-in setting now lives on the login.
alter table public.app_user drop column totp_enabled;

-- -----------------------------------------------------------------------------------------------------
-- 3. Sign-in tables keyed by the login
-- -----------------------------------------------------------------------------------------------------
alter table ops.user_session drop constraint user_session_user_id_fkey;
alter table ops.user_session add constraint user_session_user_id_fkey
  foreign key (user_id) references identity.login (user_id) on delete cascade;
alter table ops.auth_challenge drop constraint auth_challenge_user_id_fkey;
alter table ops.auth_challenge add constraint auth_challenge_user_id_fkey
  foreign key (user_id) references identity.login (user_id) on delete cascade;
alter table ops.auth_email_code drop constraint auth_email_code_user_id_fkey;
alter table ops.auth_email_code add constraint auth_email_code_user_id_fkey
  foreign key (user_id) references identity.login (user_id) on delete cascade;

-- The account a sign-in opens (ADR-038 §2): the last used account when it can still be opened, else the default.
create or replace function app.default_account_for(p_user uuid) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select l.last_account_id from identity.login l
     where l.user_id = p_user and app.can_open_account(p_user, l.last_account_id)),
    (select m.account_id
     from public.membership m
     join public.account a on a.id = m.account_id
     where m.user_id = p_user and m.state = 'active'
       and (a.state in ('active', 'read_only') or (a.state = 'deleting' and m.role = 'owner'))
     order by (m.account_type = 'individual') desc, m.joined_at, m.account_id
     limit 1))
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. `msq_global`: login-level tables only (ADR-022 amendment rev 3, SEC-085)
-- -----------------------------------------------------------------------------------------------------
grant usage on schema identity, platform, ops, app, public to msq_global;
grant select, insert, update, delete on identity.login to msq_global;
create policy login_global on identity.login for all to msq_global using (true) with check (true);

do $$
declare
  t text;
begin
  foreach t in array array['user_session', 'auth_challenge', 'auth_email_code', 'auth_lockout',
                           'login_attempt', 'reauth_grant', 'rate_limit_bucket']
  loop
    execute format('grant select, insert, update, delete on ops.%I to msq_global', t);
    execute format('create policy %I on ops.%I for all to msq_global using (true) with check (true)',
                   t || '_global', t);
  end loop;
end
$$;

-- The person profile (read only; never account content).
grant select (id, email, display_name, created_at) on public.app_user to msq_global;
create policy app_user_global_select on public.app_user for select to msq_global using (true);

-- The role of a login in one account it can still open (null otherwise): the session check of every request
-- (`403 MEMBERSHIP_ENDED`, EC-185) and the sign-in answer.
create function app.open_account_role(p_user uuid, p_account uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.membership m
  join public.account a on a.id = m.account_id
  where m.account_id = p_account and m.user_id = p_user and m.state = 'active'
    and (a.state in ('active', 'read_only') or (a.state = 'deleting' and m.role = 'owner'))
$$;

-- Look-ups before an account context exists (SEC-070): one row's ids or a yes / no answer.
grant execute on function app.can_open_account(uuid, uuid), app.default_account_for(uuid),
  app.open_account_role(uuid, uuid), app.current_user_id(), app.set_updated_at() to msq_global;
grant execute on function app.open_account_role(uuid, uuid) to msq_system;

-- The login's own security work that lands in its account (deviation D-C1-2, progress.md §C1): the sign-in
-- service writes the security events of the login (insert only, never read), queues and cancels its own
-- auth jobs, reads the language and time zone of its security e-mails and changes the person's display name.
grant insert on public.activity_log to msq_global;
create policy activity_log_global_insert on public.activity_log for insert to msq_global with check (true);
grant select, insert, update on ops.job to msq_global;
create policy job_global on ops.job for all to msq_global
  using (kind in ('email.lockout', 'auth.revoke_sessions', 'auth.password_save_check'))
  with check (kind in ('email.lockout', 'auth.revoke_sessions', 'auth.password_save_check') and user_id is not null);
grant select (account_id, ui_language, time_zone) on public.owner_settings to msq_global;
create policy owner_settings_global_select on public.owner_settings for select to msq_global using (true);
grant update (display_name) on public.app_user to msq_global;
create policy app_user_global_update on public.app_user for update to msq_global using (true) with check (true);

-- -----------------------------------------------------------------------------------------------------
-- 5. Webhooks before an account is known (ADR-022 §3: look-ups that return ids, then the account context)
-- -----------------------------------------------------------------------------------------------------
-- Telegram update ids and unlinked senders are not account data (no account id): the ingress keeps them.
grant select, insert, update, delete on public.inbound_event, public.unlinked_contact to msq_global;
create policy inbound_event_global on public.inbound_event for all to msq_global using (true) with check (true);
create policy unlinked_contact_global on public.unlinked_contact for all to msq_global using (true) with check (true);

-- The active link of a Telegram user: ids only, for a member who can still open the account.
create function app.channel_link_by_external(p_external text)
returns table (link_id uuid, account_id uuid, user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.account_id, l.owner_user_id from public.channel_link l
  where l.channel = 'telegram' and l.external_user_id = p_external and l.status = 'active'
    and app.can_open_account(l.owner_user_id, l.account_id)
  order by l.linked_at desc
  limit 1
$$;

-- RULE-042: a linking code is used once, within 10 minutes; the member who created it is linked.
create function app.channel_claim_link_code(p_hash text, p_now timestamptz)
returns table (account_id uuid, user_id uuid)
language sql
volatile
security definer
set search_path = ''
as $$
  update public.link_code c set used_at = p_now
  where c.code_hash = p_hash and c.used_at is null and c.expires_at > p_now and c.channel = 'telegram'
    and app.can_open_account(c.owner_user_id, c.account_id)
  returning c.account_id, c.owner_user_id
$$;

-- v1: one active link per Telegram user. Links of this Telegram user in other accounts end, and their
-- encrypted chat ids are deleted, when the user links somewhere else (the code proved control of the chat).
create function app.channel_end_external_links(p_external text, p_keep_account uuid, p_now timestamptz)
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
          where channel = 'telegram' and status = 'active' and external_user_id = p_external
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

-- E-mail bounce or complaint (provider webhook): the delivery's account and member, ids only.
create function app.notification_delivery_by_provider_id(p_provider_id text)
returns table (delivery_id uuid, account_id uuid, user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.account_id, d.owner_user_id from public.notification_delivery d
  where d.channel = 'email' and d.provider_message_id = p_provider_id
  limit 1
$$;

revoke execute on function app.channel_link_by_external(text), app.channel_claim_link_code(text, timestamptz),
  app.channel_end_external_links(text, uuid, timestamptz), app.notification_delivery_by_provider_id(text)
  from public, msq_app;
grant execute on function app.channel_link_by_external(text), app.channel_claim_link_code(text, timestamptz),
  app.channel_end_external_links(text, uuid, timestamptz), app.notification_delivery_by_provider_id(text)
  to msq_global;

-- Whether a person's e-mail address is confirmed (Supabase Auth). Neither app role reads `auth.users`:
-- the sign-in service asks about one login (RULE-095), a member's e-mail notification about itself (RULE-046).
create function app.login_email_verified(p_user uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null)
$$;
create function app.current_user_email_verified() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.login_email_verified((select app.current_user_id()))
$$;
revoke execute on function app.login_email_verified(uuid), app.current_user_email_verified() from public, msq_app;
grant execute on function app.login_email_verified(uuid) to msq_global, msq_system;
grant execute on function app.current_user_email_verified() to msq_app;

-- The owner bootstrap (`npm run owner:create`) and later login purges are named system steps.
grant usage on schema identity to msq_system;
grant select, insert, update, delete on identity.login to msq_system;
