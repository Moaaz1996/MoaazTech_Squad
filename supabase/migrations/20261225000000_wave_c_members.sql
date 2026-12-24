-- =====================================================================================================
-- CR-020 Wave C slice C2, part 2 (C2b) `wave_c_members` (ADR-023 §5..§8, ADR-022 §4, ADR-030 §1, §3, ADR-038 §2).
-- US-107, US-108, FR-123, FR-124, RULE-105, RULE-107..RULE-110, RULE-124, RULE-132; EC-185..EC-195.
-- Design: data-model.md §2.12.1 (`invitation`, `ownership_transfer`, `member_settings`).
--
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. Apply after 20261224000000, as one transaction.
--
-- What it does (additive; the deployed C2a code keeps working with it):
--   1. `invitation`, `ownership_transfer`, `member_settings`, with their policies.
--   2. The language, time zone and theme of every active member are copied into `member_settings`.
--   3. A session, challenge, e-mailed code or sign-in job may belong to a login that has no account (RULE-105, TC-400): their
--      `account_id` may be null.
--   4. Every change of a member, an invitation or the ownership is one definer function that reads the caller's role
--      again (SEC-058: `msq_app` has no write grant on `membership`, `invitation` or `ownership_transfer`).
--   5. Look-ups for the sign-in role: one invitation by its token hash, the invitations of one login's address.
--   6. Live alerts belong to one member (a Realtime topic per person).
--   7. The database itself refuses a member (role `member`) the writes RULE-107 keeps for the owner and the admins:
--      account settings, AI connections, agents and shared knowledge (restrictive policies, §9).
--
-- A refusal is an exception with SQLSTATE P0001 and the API's error code as its message.
--
-- Rollback (only before the C2b code is deployed): drop the functions, trigger and three tables, delete the rows without
-- an account from the four `ops` tables and set `account_id` not null again. Prefer a forward fix.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------------------------------
create table public.invitation (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.account (id) on delete cascade,
  email_norm        text not null
                    check (email_norm = lower(btrim(email_norm)) and char_length(email_norm) between 3 and 320),
  role              text not null check (role in ('admin', 'member')),
  token_hash        text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by        uuid not null references public.app_user (id) on delete cascade,
  created_at        timestamptz not null,
  expires_at        timestamptz not null,
  accepted_at       timestamptz,
  accepted_user_id  uuid,
  cancelled_at      timestamptz,
  superseded_at     timestamptz,
  check (expires_at = created_at + interval '72 hours'),
  check (num_nonnulls(accepted_at, cancelled_at, superseded_at) <= 1),
  check ((accepted_at is null) = (accepted_user_id is null))
);
create unique index invitation_token_uk on public.invitation (token_hash);
-- "Not expired" cannot be part of an index; an expired row is superseded before a new one is written.
create unique index invitation_open_uk on public.invitation (account_id, email_norm)
  where accepted_at is null and cancelled_at is null and superseded_at is null;
create index invitation_account_created_idx on public.invitation (account_id, created_at desc);
create index invitation_email_idx on public.invitation (email_norm)
  where accepted_at is null and cancelled_at is null and superseded_at is null;
alter table public.invitation enable row level security;
create policy invitation_require_aal2 on public.invitation as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
comment on table public.invitation is
  'CR-020 C2 (RULE-108): invitations to an organization. The token is only in the e-mailed link; its SHA-256 is here.';

create table public.ownership_transfer (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.account (id) on delete cascade,
  from_user_id   uuid not null references public.app_user (id) on delete cascade,
  to_user_id     uuid not null references public.app_user (id) on delete cascade,
  created_at     timestamptz not null,
  expires_at     timestamptz not null,
  accepted_at    timestamptz,
  cancelled_at   timestamptz,
  cancel_reason  text check (cancel_reason in ('declined', 'expired', 'admin_left', 'owner_cancelled')),
  check (from_user_id <> to_user_id),
  check (expires_at = created_at + interval '168 hours'),
  check (accepted_at is null or cancelled_at is null),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create unique index ownership_transfer_open_uk on public.ownership_transfer (account_id)
  where accepted_at is null and cancelled_at is null;
create index ownership_transfer_expiry_idx on public.ownership_transfer (expires_at)
  where accepted_at is null and cancelled_at is null;
alter table public.ownership_transfer enable row level security;
create policy ownership_transfer_require_aal2 on public.ownership_transfer as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- A member's own preferences in one account; null = the account's value (`owner_settings`).
create table public.member_settings (
  account_id   uuid not null,
  user_id      uuid not null,
  ui_language  text check (ui_language in ('ar', 'en')),
  time_zone    text check (char_length(time_zone) between 1 and 64),
  ui_theme     text check (ui_theme in ('light', 'dark', 'auto')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (account_id, user_id),
  foreign key (account_id, user_id) references public.membership (account_id, user_id) on delete cascade
);
create trigger member_settings_set_updated_at before update on public.member_settings
  for each row execute function app.set_updated_at();
alter table public.member_settings enable row level security;
create policy member_settings_require_aal2 on public.member_settings as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');

insert into public.member_settings (account_id, user_id, ui_language, time_zone, ui_theme)
select m.account_id, m.user_id, s.ui_language, s.time_zone, s.ui_theme
from public.membership m join public.owner_settings s on s.account_id = m.account_id
where m.state = 'active';

-- Policies. Invitations hold other people's addresses: owner and admins only (SEC-059); never the token hash.
grant select (id, account_id, email_norm, role, invited_by, created_at, expires_at, accepted_at, cancelled_at,
              superseded_at) on public.invitation to msq_app;
create policy invitation_tenant_select on public.invitation for select to msq_app
  using (account_id = (select app.current_account())
         and (select app.current_member_role()) in ('owner', 'admin'));
grant select on public.ownership_transfer to msq_app;
create policy ownership_transfer_tenant_select on public.ownership_transfer for select to msq_app
  using (account_id = (select app.current_account())
         and (select app.current_member_role()) in ('owner', 'admin'));
-- Own row, in every account state (RULE-119: the profile stays open).
grant select, insert, update, delete on public.member_settings to msq_app;
create policy member_settings_tenant on public.member_settings for all to msq_app
  using (account_id = (select app.current_account()) and user_id = (select app.current_user_id()))
  with check (account_id = (select app.current_account()) and user_id = (select app.current_user_id()));

-- -----------------------------------------------------------------------------------------------------
-- 2. A login without an account (RULE-105, TC-400)
-- -----------------------------------------------------------------------------------------------------
alter table ops.user_session alter column account_id drop not null;
alter table ops.auth_challenge alter column account_id drop not null;
alter table ops.auth_email_code alter column account_id drop not null;
-- The login's own background work (an unfinished password save, a lockout e-mail) then belongs to no account either.
alter table ops.job alter column account_id drop not null;
alter table ops.job add constraint job_without_account_check check (
  account_id is not null
  or (user_id is not null and kind in ('auth.password_save_check', 'auth.revoke_sessions', 'email.lockout')));

-- Security events of a login that has no account to log them in.
alter table identity.login_activity
  drop constraint login_activity_event_check,
  add constraint login_activity_event_check check (event in (
    'signed_up', 'account_created', 'account_opened', 'sign_in', 'sign_in_failed', 'lockout', 'sign_out',
    'mfa_enrolled', 'mfa_disabled', 'settings_changed', 'password_changed', 'password_reset'));

-- A sign-up from an invitation asks for no account type (RULE-108); the invitation is accepted when the code is right.
alter table identity.signup_pending
  alter column account_type drop not null,
  add column invitation_token_hash text check (invitation_token_hash ~ '^[0-9a-f]{64}$'),
  add constraint signup_pending_kind_check check ((account_type is null) = (invitation_token_hash is not null));

-- What happened to members and invitations is in the organization's activity log (NFR-008: ids and roles only).
alter table public.activity_log
  drop constraint activity_log_event_check,
  add constraint activity_log_event_check check (event in (
    'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
    'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded',
    'delete_everything', 'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled',
    'password_changed', 'password_reset',
    'member_invited', 'invitation_cancelled', 'member_joined', 'member_role_changed', 'member_removed',
    'member_left', 'ownership_offered', 'ownership_offer_ended', 'ownership_transferred'));

-- -----------------------------------------------------------------------------------------------------
-- 3. Limits (RULE-124; the plan values of slice C3 replace the pilot numbers)
-- -----------------------------------------------------------------------------------------------------
create function app.account_seat_limit(p_account uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then 1 else coalesce(l.seat_limit, 5) end
  from public.account a left join public.account_limit l on l.account_id = a.id where a.id = p_account
$$;
create function app.account_daily_invitations(p_account uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select case when a.type = 'individual' then 0 else coalesce(l.invitations_per_day, 5) end
  from public.account a left join public.account_limit l on l.account_id = a.id where a.id = p_account
$$;
-- Active members and open invitations of the open account, with its limits (counts only, for every member).
create function app.current_account_seats(p_now timestamptz)
returns table (seat_limit integer, daily_invitations integer, members integer, open_invitations integer)
language sql stable security definer set search_path = ''
as $$
  select app.account_seat_limit(a.id), app.account_daily_invitations(a.id),
    (select count(*)::int from public.membership m where m.account_id = a.id and m.state = 'active'),
    (select count(*)::int from public.invitation i where i.account_id = a.id and i.expires_at > p_now
       and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null)
  from (select app.current_account() as id) a where a.id is not null
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. Invitations (ADR-023 §5, §6; EC-186..EC-191)
-- -----------------------------------------------------------------------------------------------------
-- The caller's account when he is its owner or an admin; an individual account has no members (RULE-106).
create function app.require_organization_admin() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
begin
  if v_account is null or coalesce((select app.current_member_role()), '') not in ('owner', 'admin')
     or not exists (select 1 from public.account a where a.id = v_account and a.type = 'organization') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return v_account;
end
$$;

-- New (`p_replaces` null) or sent again (`p_replaces` = the open or expired invitation; its link stops working).
create function app.create_invitation(p_email text, p_role text, p_token_hash text, p_now timestamptz,
                                      p_replaces uuid default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v_email text := lower(btrim(p_email));
  v_role text := p_role;
  v_seats integer;
  v_id uuid;
begin
  if not app.account_writable(v_account) then
    raise exception 'ACCOUNT_READ_ONLY' using errcode = 'P0001';   -- RULE-132: no invitations before activation
  end if;
  -- EC-189: one invitation of an account at a time, until commit (transaction level, SEC-071).
  perform pg_advisory_xact_lock(hashtext('seats:' || v_account::text));

  if p_replaces is not null then
    update public.invitation i set superseded_at = p_now
      where i.id = p_replaces and i.account_id = v_account
        and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null
      returning i.email_norm, i.role into v_email, v_role;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  else
    -- An expired invitation is not open any more: a new one takes its place.
    update public.invitation i set superseded_at = p_now
      where i.account_id = v_account and i.email_norm = v_email and i.expires_at <= p_now
        and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null;
    if exists (select 1 from public.invitation i where i.account_id = v_account and i.email_norm = v_email
                 and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null) then
      raise exception 'INVITATION_PENDING' using errcode = 'P0001';
    end if;
  end if;

  if exists (select 1 from public.membership m join identity.login l on l.user_id = m.user_id
             where m.account_id = v_account and m.state = 'active' and l.email_norm = v_email) then
    raise exception 'ALREADY_MEMBER' using errcode = 'P0001';
  end if;
  select s.members + s.open_invitations into v_seats from app.current_account_seats(p_now) s;
  if v_seats >= app.account_seat_limit(v_account) then
    raise exception 'SEAT_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  -- ADR-040 §1: per UTC day; every link sent counts, also one sent again (API-154).
  if (select count(*) from public.invitation i where i.account_id = v_account
        and i.created_at >= date_trunc('day', p_now at time zone 'UTC') at time zone 'UTC')
     >= app.account_daily_invitations(v_account) then
    raise exception 'INVITATION_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  insert into public.invitation (account_id, email_norm, role, token_hash, invited_by, created_at, expires_at)
  values (v_account, v_email, v_role, p_token_hash, (select app.current_user_id()), p_now,
          p_now + interval '72 hours')
  returning id into v_id;
  return v_id;
end
$$;

-- Also in an account that waits for activation: it only takes something back.
create function app.cancel_invitation(p_id uuid, p_now timestamptz) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
begin
  update public.invitation i set cancelled_at = p_now
    where i.id = p_id and i.account_id = v_account
      and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
end
$$;

-- One invitation that still works, by the hash of its token (API-139, EC-187, EC-191). No row = "no longer valid".
create function app.invitation_by_token(p_hash text, p_now timestamptz)
returns table (invitation_id uuid, account_id uuid, organization_name text, role text, email_norm text,
               expires_at timestamptz, invited_by uuid)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.account_id, a.name, i.role, i.email_norm, i.expires_at, i.invited_by
  from public.invitation i join public.account a on a.id = i.account_id
  where i.token_hash = p_hash and i.expires_at > p_now
    and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null
    and a.type = 'organization' and a.state in ('active', 'read_only')
$$;

-- The open invitations to one login's own address (the account menu, API-135).
create function app.my_invitations(p_user uuid, p_now timestamptz)
returns table (invitation_id uuid, organization_name text, role text, expires_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select i.id, a.name, i.role, i.expires_at
  from identity.login l
  join public.invitation i on i.email_norm = l.email_norm and i.expires_at > p_now
    and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null
  join public.account a on a.id = i.account_id and a.type = 'organization' and a.state in ('active', 'read_only')
  where l.user_id = p_user
  order by i.created_at desc, i.id
$$;

-- API-140 (ADR-023 §7): single use, for the invited address only; the person is a member at once. A person who was a
-- member before gets the same row back, with what is still kept of the own items (`private_purge_at` cleared).
create function app.accept_invitation(p_hash text, p_user uuid, p_now timestamptz)
returns table (account_id uuid, invited_by uuid, role text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v record;
begin
  select i.* into v from app.invitation_by_token(p_hash, p_now) i;
  if not found then raise exception 'INVITATION_INVALID' using errcode = 'P0001'; end if;
  if not exists (select 1 from identity.login l where l.user_id = p_user and l.email_norm = v.email_norm) then
    raise exception 'INVITATION_EMAIL_MISMATCH' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('seats:' || v.account_id::text));
  if exists (select 1 from public.membership m
             where m.account_id = v.account_id and m.user_id = p_user and m.state = 'active') then
    raise exception 'ALREADY_MEMBER' using errcode = 'P0001';
  end if;
  -- The open invitation already holds a seat; this only refuses after the limit was lowered (EC-217).
  if (select count(*) from public.membership m where m.account_id = v.account_id and m.state = 'active')
     >= app.account_seat_limit(v.account_id) then
    raise exception 'SEAT_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  update public.invitation i set accepted_at = p_now, accepted_user_id = p_user
    where i.id = v.invitation_id and i.expires_at > p_now
      and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null;
  if not found then raise exception 'INVITATION_INVALID' using errcode = 'P0001'; end if;

  insert into public.membership (account_id, user_id, role, account_type, state, joined_at)
  values (v.account_id, p_user, v.role, 'organization', 'active', p_now)
  on conflict (account_id, user_id) do update
    set role = excluded.role, state = 'active', joined_at = excluded.joined_at,
        ended_at = null, ended_by = null, private_purge_at = null;
  insert into public.member_settings (account_id, user_id) values (v.account_id, p_user) on conflict do nothing;
  insert into public.activity_log (account_id, event, metadata, created_at)
  values (v.account_id, 'member_joined', jsonb_build_object('userId', p_user, 'role', v.role), p_now);
  return query select v.account_id, v.invited_by, v.role;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 5. Members (RULE-107, RULE-109, RULE-110; EC-185, EC-192, EC-193, EC-195)
-- -----------------------------------------------------------------------------------------------------
-- Every change of a member of one account waits for the one before it, so each is decided on the latest state (EC-192).
create function app.lock_members(p_account uuid) returns void
language sql volatile security definer set search_path = ''
as $$ select pg_advisory_xact_lock(hashtext('members:' || p_account::text)) $$;

create function app.change_member_role(p_user uuid, p_role text) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v_role text;
begin
  perform app.lock_members(v_account);
  v_account := app.require_organization_admin();   -- the caller may have lost the role while waiting
  if p_role not in ('admin', 'member') then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select m.role into v_role from public.membership m
    where m.account_id = v_account and m.user_id = p_user and m.state = 'active' for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_role = 'owner' then raise exception 'OWNER_PROTECTED' using errcode = 'P0001'; end if;
  if v_role = p_role then return false; end if;
  update public.membership m set role = p_role where m.account_id = v_account and m.user_id = p_user;
  return true;
end
$$;

-- Removing somebody (owner or admin) or leaving (oneself). The access ends with this row: the next request, live update
-- and job of that person in this account find no membership. The own items are kept for 30 days (RULE-109).
create function app.end_membership(p_user uuid, p_now timestamptz) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := (select app.current_account());
  v_self boolean := p_user = (select app.current_user_id());
  v_role text;
begin
  if v_account is null then raise exception 'MEMBERSHIP_ENDED' using errcode = 'P0001'; end if;
  perform app.lock_members(v_account);
  if v_self then
    v_account := (select app.current_account());
    if v_account is null then raise exception 'MEMBERSHIP_ENDED' using errcode = 'P0001'; end if;
  else
    v_account := app.require_organization_admin();
  end if;
  select m.role into v_role from public.membership m
    where m.account_id = v_account and m.user_id = p_user and m.state = 'active' for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_role = 'owner' then
    raise exception '%', case when v_self then 'OWNER_MUST_TRANSFER' else 'OWNER_PROTECTED' end
      using errcode = 'P0001';
  end if;

  update public.membership m
    set state = case when v_self then 'left' else 'removed' end, ended_at = p_now,
        ended_by = (select app.current_user_id()), private_purge_at = p_now + interval '720 hours'
    where m.account_id = v_account and m.user_id = p_user;

  -- The person's channel link to this account ends, with its encrypted chat id; unused link codes too.
  with ended as (
    update public.channel_link l set status = 'unlinked', chat_secret_id = null, updated_at = p_now
    from (select id, chat_secret_id from public.channel_link
          where account_id = v_account and owner_user_id = p_user and status = 'active' for update) old
    where l.id = old.id
    returning old.chat_secret_id
  )
  delete from secure.secret s using ended e where s.id = e.chat_secret_id and s.account_id = v_account;
  update public.link_code c set used_at = p_now
    where c.account_id = v_account and c.owner_user_id = p_user and c.used_at is null;
  -- Answers being written stop, queued work never starts.
  update public.chat_turn t set stop_requested = true
    where t.account_id = v_account and t.owner_user_id = p_user and t.status in ('running', 'stopping');
  update ops.job j set status = 'cancelled', updated_at = p_now
    where j.account_id = v_account and j.user_id = p_user and j.status = 'queued'
      and j.kind not in ('auth.password_save_check', 'auth.revoke_sessions', 'email.lockout');
  -- What belongs to the login goes on without this account: its open codes, challenges and password save.
  update ops.job j set account_id = null, updated_at = p_now
    where j.account_id = v_account and j.user_id = p_user and j.status in ('queued', 'running')
      and j.kind in ('auth.password_save_check', 'auth.revoke_sessions', 'email.lockout');
  update ops.auth_challenge c set account_id = null where c.account_id = v_account and c.user_id = p_user;
  update ops.auth_email_code c set account_id = null where c.account_id = v_account and c.user_id = p_user;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 6. Ownership (ADR-023 §8, EC-194)
-- -----------------------------------------------------------------------------------------------------
-- The offer ends when its admin leaves, is removed or is made a member. The owner learns it from the service that made
-- the change (it reads the ended row in the same transaction).
create function app.ownership_transfer_admin_left() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.state <> 'active' or new.role = 'member' then
    update public.ownership_transfer t
      set cancelled_at = coalesce(new.ended_at, now()), cancel_reason = 'admin_left'
      where t.account_id = new.account_id and t.to_user_id = new.user_id
        and t.accepted_at is null and t.cancelled_at is null;
  end if;
  return null;
end
$$;
create trigger ownership_transfer_admin_left after update of role, state on public.membership
  for each row execute function app.ownership_transfer_admin_left();

create function app.offer_ownership(p_to uuid, p_now timestamptz) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v_id uuid;
begin
  perform app.lock_members(v_account);
  if (select app.current_member_role()) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.membership m
                 where m.account_id = v_account and m.user_id = p_to and m.state = 'active') then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.membership m
                 where m.account_id = v_account and m.user_id = p_to and m.state = 'active' and m.role = 'admin') then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;
  update public.ownership_transfer t set cancelled_at = p_now, cancel_reason = 'expired'
    where t.account_id = v_account and t.expires_at <= p_now and t.accepted_at is null and t.cancelled_at is null;
  if exists (select 1 from public.ownership_transfer t
             where t.account_id = v_account and t.accepted_at is null and t.cancelled_at is null) then
    raise exception 'TRANSFER_PENDING' using errcode = 'P0001';
  end if;
  insert into public.ownership_transfer (account_id, from_user_id, to_user_id, created_at, expires_at)
  values (v_account, (select app.current_user_id()), p_to, p_now, p_now + interval '168 hours')
  returning id into v_id;
  return v_id;
end
$$;

-- The admin the offer names becomes the owner, the former owner an admin, both in this transaction (RULE-110).
create function app.accept_ownership(p_now timestamptz) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_account uuid := app.require_organization_admin();
  v record;
begin
  perform app.lock_members(v_account);
  select t.* into v from public.ownership_transfer t
    where t.account_id = v_account and t.to_user_id = (select app.current_user_id())
    order by t.created_at desc limit 1 for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v.accepted_at is not null or v.cancelled_at is not null or v.expires_at <= p_now then
    raise exception 'GONE' using errcode = 'P0001';
  end if;
  update public.ownership_transfer t set accepted_at = p_now where t.id = v.id;
  update public.membership m set role = 'admin' where m.account_id = v_account and m.user_id = v.from_user_id;
  update public.membership m set role = 'owner' where m.account_id = v_account and m.user_id = v.to_user_id;
  return v.from_user_id;
end
$$;

-- The owner takes the offer back, or its admin declines it.
create function app.cancel_ownership(p_now timestamptz)
returns table (transfer_id uuid, from_user_id uuid, to_user_id uuid)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_account uuid := (select app.current_account());
  v_user uuid := (select app.current_user_id());
begin
  return query
    update public.ownership_transfer t
      set cancelled_at = p_now,
          cancel_reason = case when t.from_user_id = v_user then 'owner_cancelled' else 'declined' end
      where t.account_id = v_account and v_user in (t.from_user_id, t.to_user_id)
        and t.accepted_at is null and t.cancelled_at is null and t.expires_at > p_now
      returning t.id, t.from_user_id, t.to_user_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
end
$$;

-- Hourly, in the owner's run: an offer nobody accepted within 7 days ends, and the owner is told (EC-194).
create function app.expire_ownership_offers(p_now timestamptz) returns setof uuid
language sql volatile security definer set search_path = ''
as $$
  update public.ownership_transfer t set cancelled_at = p_now, cancel_reason = 'expired'
    where t.account_id = (select app.current_account()) and t.expires_at <= p_now
      and t.accepted_at is null and t.cancelled_at is null
    returning t.id
$$;

-- -----------------------------------------------------------------------------------------------------
-- 7. A person's language and time zone
-- -----------------------------------------------------------------------------------------------------
-- In one account, or (no account) from the account used last. For security e-mails (`msq_global`) and system steps.
create function app.member_preferences(p_user uuid, p_account uuid)
returns table (ui_language text, time_zone text)
language sql stable security definer set search_path = ''
as $$
  select coalesce(p.ui_language, s.ui_language), coalesce(p.time_zone, s.time_zone)
  from public.membership m
  join public.owner_settings s on s.account_id = m.account_id
  left join public.member_settings p on p.account_id = m.account_id and p.user_id = m.user_id
  where m.user_id = p_user and (p_account is null or m.account_id = p_account)
  order by (m.state = 'active') desc, m.updated_at desc
  limit 1
$$;
-- For the queries of a member's own request, job or channel message.
create function app.current_time_zone() returns text
language sql stable security definer set search_path = ''
as $$
  select p.time_zone from app.member_preferences((select app.current_user_id()), (select app.current_account())) p
  where (select app.current_account()) is not null
$$;

create function app.current_ui_language() returns text
language sql stable security definer set search_path = ''
as $$
  select p.ui_language from app.member_preferences((select app.current_user_id()), (select app.current_account())) p
  where (select app.current_account()) is not null
$$;

-- -----------------------------------------------------------------------------------------------------
-- 8. Live updates: alerts belong to one member (ADR-022 §6)
-- -----------------------------------------------------------------------------------------------------
create or replace function app.realtime_topic_allowed(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_topic like 'thread:%' then exists (
      select 1 from public.thread t
      where 'thread:' || t.id::text = p_topic
        and t.trashed_at is null
        and t.owner_user_id = (select auth.uid())
        and app.can_open_account((select auth.uid()), t.account_id))
    when p_topic like 'notifications:%' then exists (
      select 1 from public.membership m
      where m.user_id = (select auth.uid()) and m.state = 'active'
        -- The second form is the C2a page's topic: only while the account has one member (until every tab reloaded).
        and (p_topic = 'notifications:' || m.account_id::text || ':' || m.user_id::text
             or (p_topic = 'notifications:' || m.account_id::text
                 and not exists (select 1 from public.membership o
                                 where o.account_id = m.account_id and o.user_id <> m.user_id)))
        and app.can_open_account(m.user_id, m.account_id))
    else false
  end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 9. What a member (role `member`) cannot change in an organization (RULE-107): settings of the account, its AI
--    connections, its agents and, until slice C6 brings private knowledge, its knowledge. Second wall behind the routes.
-- -----------------------------------------------------------------------------------------------------
do $$
declare
  t text;
  mine text;
begin
  foreach t in array array['owner_settings', 'notification_preference', 'agent', 'agent_alias',
                           'agent_instruction_version', 'kb_item', 'kb_item_agent', 'document']
  loop
    -- A chat attachment is the member's own document.
    mine := case when t = 'document' then ' or purpose = ''context''' else '' end;
    execute format('create policy %I on public.%I as restrictive for insert to msq_app '
                   || 'with check ((select app.current_member_role()) <> ''member''%s)', t || '_admin_insert', t, mine);
    execute format('create policy %I on public.%I as restrictive for update to msq_app '
                   || 'using ((select app.current_member_role()) <> ''member''%s)', t || '_admin_update', t, mine);
    execute format('create policy %I on public.%I as restrictive for delete to msq_app '
                   || 'using ((select app.current_member_role()) <> ''member''%s)', t || '_admin_delete', t, mine);
  end loop;
end
$$;
-- The state of a connection (key rejected, out of credit) is recorded by whoever's answer met it, so `update` stays open.
create policy ai_connection_admin_insert on public.ai_connection as restrictive for insert to msq_app
  with check ((select app.current_member_role()) <> 'member');
create policy ai_connection_admin_delete on public.ai_connection as restrictive for delete to msq_app
  using ((select app.current_member_role()) <> 'member');

-- -----------------------------------------------------------------------------------------------------
-- 10. Grants
-- -----------------------------------------------------------------------------------------------------
revoke execute on function
  app.account_seat_limit(uuid), app.account_daily_invitations(uuid), app.current_account_seats(timestamptz),
  app.require_organization_admin(), app.create_invitation(text, text, text, timestamptz, uuid),
  app.cancel_invitation(uuid, timestamptz), app.invitation_by_token(text, timestamptz),
  app.my_invitations(uuid, timestamptz), app.accept_invitation(text, uuid, timestamptz), app.lock_members(uuid),
  app.change_member_role(uuid, text), app.end_membership(uuid, timestamptz),
  app.offer_ownership(uuid, timestamptz), app.accept_ownership(timestamptz), app.cancel_ownership(timestamptz),
  app.expire_ownership_offers(timestamptz), app.member_preferences(uuid, uuid), app.current_time_zone(), app.current_ui_language()
  from public;
grant execute on function
  app.current_account_seats(timestamptz), app.create_invitation(text, text, text, timestamptz, uuid),
  app.cancel_invitation(uuid, timestamptz), app.change_member_role(uuid, text),
  app.end_membership(uuid, timestamptz), app.offer_ownership(uuid, timestamptz),
  app.accept_ownership(timestamptz), app.cancel_ownership(timestamptz),
  app.expire_ownership_offers(timestamptz), app.current_time_zone(),
  app.current_ui_language()
  to msq_app;
grant execute on function
  app.invitation_by_token(text, timestamptz), app.my_invitations(uuid, timestamptz),
  app.accept_invitation(text, uuid, timestamptz), app.member_preferences(uuid, uuid)
  to msq_global;
grant execute on function
  app.accept_invitation(text, uuid, timestamptz), app.invitation_by_token(text, timestamptz),
  app.member_preferences(uuid, uuid)
  to msq_system;
