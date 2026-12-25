-- =====================================================================================================
-- CR-020 C7 `wave_c_delete_account` (ADR-032 §5..§7). RULE-109, RULE-121, RULE-122; EC-174, EC-195, EC-212..EC-216. DEV-262.
-- Design: data-model.md §2.12 and §4.
--
-- Staging and production: with the pull request that adds it. One transaction (`supabase db push` does this).
--
-- What it does (additive: no table or column is dropped, and nothing is deleted by the migration itself):
--   1. `account`: which reminder before the final deletion went out. `platform.deletion_record`: what was deleted for good
--      and when, without a name, an address or any content.
--   2. `app.delete_account()` and `app.restore_account()`: the owner deletes the open account and has 30 days to undo it.
--   3. `app.delete_login()` and `app.restore_login()`: the same for a login that owns no organization.
--   4. For the platform's own clean-up: `app.purge_account()`, `app.purge_member_items()` and `app.erase_login()`. Each one
--      checks the date again by itself; nothing is deleted before it.
--   5. `app.end_membership()` uses the same steps as deleting a login (`app.close_membership()`), without a change for people.
--
-- The deployed code keeps working with it: it does not know the new functions, and no account is `deleting` before them.
-- Rollback: restore every account and login that is `deleting`; create `app.end_membership()` of `wave_c_members`
-- again; drop the new functions, the table, the column, the indexes and the new event names.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- 1. Data
-- -----------------------------------------------------------------------------------------------------
alter table public.account
  add column delete_reminded smallint constraint account_delete_reminded_check check (delete_reminded in (7, 1));
create index account_delete_after_idx on public.account (delete_after) where state = 'deleting';
create index login_delete_after_idx on identity.login (delete_after) where state = 'deleting';
create index membership_private_purge_idx on public.membership (private_purge_at) where private_purge_at is not null;

create table platform.deletion_record (
  id            uuid primary key,                      -- the account or the login that is gone
  kind          text not null check (kind in ('individual', 'organization', 'login')),
  requested_at  timestamptz,
  deleted_at    timestamptz not null                   -- RULE-062: gone from the backups 30 days later
);
alter table platform.deletion_record enable row level security;
revoke all on platform.deletion_record from public, anon, authenticated, service_role;

alter table public.activity_log drop constraint activity_log_event_check;
alter table public.activity_log add constraint activity_log_event_check check (event in (
  'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed', 'channel_linked',
  'channel_unlinked', 'export_requested', 'export_downloaded', 'delete_everything', 'settings_changed', 'agent_deleted',
  'export_cancelled', 'mfa_disabled', 'password_changed', 'password_reset', 'member_invited', 'invitation_cancelled',
  'member_joined', 'member_role_changed', 'member_removed', 'member_left', 'ownership_offered', 'ownership_offer_ended',
  'ownership_transferred', 'place_changed', 'account_deleted', 'account_restored'));
alter table identity.login_activity drop constraint login_activity_event_check;
alter table identity.login_activity add constraint login_activity_event_check check (event in (
  'signed_up', 'account_created', 'account_opened', 'sign_in', 'sign_in_failed', 'lockout', 'sign_out', 'mfa_enrolled',
  'mfa_disabled', 'settings_changed', 'password_changed', 'password_reset', 'login_deleted', 'login_restored'));

-- -----------------------------------------------------------------------------------------------------
-- 2. Steps used by several functions (nobody calls them directly)
-- -----------------------------------------------------------------------------------------------------
-- The Telegram links of an account (of one person, or of everybody) end, with their encrypted chat ids; unused codes too.
create function app.end_channel_links(p_account uuid, p_user uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  with ended as (
    update public.channel_link l set status = 'unlinked', chat_secret_id = null, updated_at = p_now
    from (select id, chat_secret_id from public.channel_link
          where account_id = p_account and owner_user_id = coalesce(p_user, owner_user_id) and status = 'active'
          for update) old
    where l.id = old.id
    returning old.chat_secret_id
  )
  delete from secure.secret s using ended e where s.id = e.chat_secret_id and s.account_id = p_account;
  update public.link_code c set used_at = p_now
    where c.account_id = p_account and c.owner_user_id = coalesce(p_user, c.owner_user_id) and c.used_at is null;
end
$$;
revoke execute on function app.end_channel_links(uuid, uuid, timestamptz) from public;

-- What belongs to the login goes on without this account: its open codes, challenges and password save.
create function app.keep_sign_in_work(p_account uuid, p_user uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update ops.job j set account_id = null, updated_at = p_now
    where j.account_id = p_account and j.user_id = coalesce(p_user, j.user_id) and j.status in ('queued', 'running')
      and j.kind in ('auth.password_save_check', 'auth.revoke_sessions', 'email.lockout');
  update ops.auth_challenge c set account_id = null
    where c.account_id = p_account and c.user_id = coalesce(p_user, c.user_id);
  update ops.auth_email_code c set account_id = null
    where c.account_id = p_account and c.user_id = coalesce(p_user, c.user_id);
end
$$;
revoke execute on function app.keep_sign_in_work(uuid, uuid, timestamptz) from public;

-- RULE-109: a person is no member any more. The caller has decided that this is allowed.
create function app.close_membership(p_account uuid, p_user uuid, p_by uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.membership m
    set state = case when p_by = p_user then 'left' else 'removed' end, ended_at = p_now, ended_by = p_by,
        private_purge_at = p_now + interval '720 hours'
    where m.account_id = p_account and m.user_id = p_user;
  perform app.end_channel_links(p_account, p_user, p_now);
  -- Answers being written stop, queued work never starts.
  update public.chat_turn t set stop_requested = true
    where t.account_id = p_account and t.owner_user_id = p_user and t.status in ('running', 'stopping');
  update ops.job j set status = 'cancelled', updated_at = p_now
    where j.account_id = p_account and j.user_id = p_user and j.status = 'queued'
      and j.kind not in ('auth.password_save_check', 'auth.revoke_sessions', 'email.lockout');
  perform app.keep_sign_in_work(p_account, p_user, p_now);
end
$$;
revoke execute on function app.close_membership(uuid, uuid, uuid, timestamptz) from public;

create or replace function app.end_membership(p_user uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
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
  perform app.close_membership(v_account, p_user, (select app.current_user_id()), p_now);
end
$$;

-- RULE-121: everything in the account stops; nothing is removed yet, except the Telegram links and a pending export.
create function app.start_account_deletion(p_account uuid, p_session uuid, p_now timestamptz) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz := p_now + interval '720 hours';
begin
  update public.account a
    set state_before_delete = a.state, state = 'deleting', state_changed_at = p_now, delete_requested_at = p_now,
        delete_after = v_until, delete_reminded = null
    where a.id = p_account and a.state <> 'deleting';
  if not found then raise exception 'ACCOUNT_DELETING' using errcode = 'P0001'; end if;
  -- The owner's own screen stays, to show the last day and "Restore".
  update ops.user_session s set revoked_at = p_now
    where s.account_id = p_account and s.revoked_at is null and s.id is distinct from p_session;
  perform app.end_channel_links(p_account, null, p_now);
  update public.export_job e set status = 'cancelled', updated_at = p_now
    where e.account_id = p_account and e.status in ('queued', 'building');
  update public.ownership_transfer t set cancelled_at = p_now, cancel_reason = 'owner_cancelled'
    where t.account_id = p_account and t.accepted_at is null and t.cancelled_at is null;
  update public.invitation i set cancelled_at = p_now
    where i.account_id = p_account and i.accepted_at is null and i.cancelled_at is null and i.superseded_at is null;
  update public.chat_turn t set stop_requested = true
    where t.account_id = p_account and t.status in ('running', 'stopping');
  -- Messages that wait are never sent; due work itself waits, because the account cannot act (`app.account_writable`).
  update ops.job j set status = 'cancelled', updated_at = p_now
    where j.account_id = p_account and j.status = 'queued'
      and j.kind in ('notification.deliver', 'telegram.inbound', 'telegram.reply', 'telegram.kb_question', 'privacy.export');
  return v_until;
end
$$;
revoke execute on function app.start_account_deletion(uuid, uuid, timestamptz) from public;

create function app.undo_account_deletion(p_account uuid, p_now timestamptz) returns void
language sql security definer set search_path = '' as $$
  update public.account a
    set state = a.state_before_delete, state_before_delete = null, state_changed_at = p_now, delete_requested_at = null,
        delete_after = null, delete_reminded = null
    where a.id = p_account and a.state = 'deleting' and a.delete_after > p_now;
$$;
revoke execute on function app.undo_account_deletion(uuid, timestamptz) from public;

-- The row goes and everything that points at it with it. Sessions and sign-in work of the people are kept.
create function app.remove_account(p_account uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into platform.deletion_record (id, kind, requested_at, deleted_at)
    select a.id, a.type, coalesce(a.delete_requested_at, p_now), p_now from public.account a where a.id = p_account;
  update ops.user_session s set account_id = null where s.account_id = p_account;
  perform app.keep_sign_in_work(p_account, null, p_now);
  delete from public.account a where a.id = p_account;
end
$$;
revoke execute on function app.remove_account(uuid, timestamptz) from public;

-- -----------------------------------------------------------------------------------------------------
-- 3. The owner deletes and restores the open account (tenant connection)
-- -----------------------------------------------------------------------------------------------------
-- `delete_after` is null when the account is gone at once: never activated, without content and without other people (EC-174).
create function app.delete_account(p_session uuid, p_now timestamptz) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_account public.account;
begin
  select a.* into v_account from public.account a where a.id = (select app.current_account()) for update;
  if not found then raise exception 'MEMBERSHIP_ENDED' using errcode = 'P0001'; end if;
  if (select app.current_member_role()) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_account.activated_at is null and v_account.state = 'read_only'
     and not exists (select 1 from public.membership x where x.account_id = v_account.id and x.role <> 'owner')
     and not exists (select 1 from public.thread x where x.account_id = v_account.id)
     and not exists (select 1 from public.document x where x.account_id = v_account.id)
     and not exists (select 1 from public.kb_item x where x.account_id = v_account.id)
     and not exists (select 1 from public.note x where x.account_id = v_account.id)
     and not exists (select 1 from public.task x where x.account_id = v_account.id)
     and not exists (select 1 from public.reminder x where x.account_id = v_account.id)
     and not exists (select 1 from public.meeting x where x.account_id = v_account.id)
     and not exists (select 1 from public.scheduled_task x where x.account_id = v_account.id)
     and not exists (select 1 from public.daily_report x where x.account_id = v_account.id)
     and not exists (select 1 from public.ai_connection x where x.account_id = v_account.id)
     and not exists (select 1 from public.export_job x where x.account_id = v_account.id) then
    perform app.remove_account(v_account.id, p_now);
    return null;
  end if;
  return app.start_account_deletion(v_account.id, p_session, p_now);
end
$$;

create function app.restore_account(p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_account public.account;
begin
  select a.* into v_account from public.account a where a.id = (select app.current_account()) for update;
  if not found then raise exception 'MEMBERSHIP_ENDED' using errcode = 'P0001'; end if;
  if (select app.current_member_role()) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_account.state <> 'deleting' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  if v_account.delete_after <= p_now then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform app.undo_account_deletion(v_account.id, p_now);
end
$$;
revoke execute on function app.delete_account(uuid, timestamptz), app.restore_account(timestamptz) from public;
grant execute on function app.delete_account(uuid, timestamptz), app.restore_account(timestamptz) to msq_app;

-- -----------------------------------------------------------------------------------------------------
-- 4. A person deletes and restores the own login (login connection)
-- -----------------------------------------------------------------------------------------------------
create function app.delete_login(p_user uuid, p_now timestamptz) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_login identity.login;
  v record;
begin
  select l.* into v_login from identity.login l where l.user_id = p_user for update;
  if not found or v_login.state <> 'active' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  for v in select m.account_id from public.membership m
           where m.user_id = p_user and m.state = 'active' and m.account_type = 'organization' order by m.account_id loop
    perform app.lock_members(v.account_id);
  end loop;
  -- EC-214: an organization that is being deleted still counts.
  if exists (select 1 from public.membership m where m.user_id = p_user and m.state = 'active' and m.role = 'owner'
               and m.account_type = 'organization') then
    raise exception 'OWNS_ORGANIZATION' using errcode = 'P0001';
  end if;
  for v in select m.account_id, m.account_type, a.state from public.membership m join public.account a on a.id = m.account_id
           where m.user_id = p_user and m.state = 'active' order by m.account_id for update of a loop
    if v.account_type = 'organization' then
      insert into public.activity_log (account_id, event, metadata, created_at)
      values (v.account_id, 'member_left', jsonb_build_object('userId', p_user), p_now);
      perform app.close_membership(v.account_id, p_user, p_user, p_now);
    elsif v.state <> 'deleting' then
      perform app.start_account_deletion(v.account_id, null, p_now);
    end if;
  end loop;
  update identity.login l set state = 'deleting', delete_after = p_now + interval '720 hours' where l.user_id = p_user;
  update ops.user_session s set revoked_at = p_now where s.user_id = p_user and s.revoked_at is null;
  update ops.auth_challenge c set used_at = p_now where c.user_id = p_user and c.used_at is null;
  return p_now + interval '720 hours';
end
$$;

-- The personal account comes back too, when it went with the login. Organizations do not (RULE-122).
create function app.restore_login(p_user uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_login identity.login;
begin
  select l.* into v_login from identity.login l where l.user_id = p_user for update;
  if not found or v_login.state <> 'deleting' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  if v_login.delete_after <= p_now then raise exception 'GONE' using errcode = 'P0001'; end if;
  perform app.undo_account_deletion(a.id, p_now)
    from public.account a join public.membership m on m.account_id = a.id
    where m.user_id = p_user and m.state = 'active' and m.account_type = 'individual' and a.delete_after = v_login.delete_after;
  update identity.login l set state = 'active', delete_after = null where l.user_id = p_user;
end
$$;

-- For every request: may this person use the open account and the login normally, or only restore them?
create function app.open_account_state(p_user uuid, p_account uuid) returns table (state text, delete_after timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.state, a.delete_after from public.account a
  where a.id = p_account and app.can_open_account(p_user, p_account)
$$;
revoke execute on function app.delete_login(uuid, timestamptz), app.restore_login(uuid, timestamptz),
  app.open_account_state(uuid, uuid) from public;
grant execute on function app.delete_login(uuid, timestamptz), app.restore_login(uuid, timestamptz),
  app.open_account_state(uuid, uuid) to msq_global;

-- -----------------------------------------------------------------------------------------------------
-- 5. The clean-up after 30 days (system connection)
-- -----------------------------------------------------------------------------------------------------
-- The stored files are deleted before this call: an account that is gone has no prefix to look for any more.
create function app.purge_account(p_account uuid, p_now timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.account a
    where a.id = p_account and a.state = 'deleting' and a.delete_after <= p_now for update;
  if not found then return false; end if;
  perform app.remove_account(p_account, p_now);
  return true;
end
$$;

-- RULE-109, EC-195: what a person who left kept for themselves. Shared knowledge stays with the organization.
create function app.purge_member_items(p_account uuid, p_user uuid, p_now timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.membership m
    where m.account_id = p_account and m.user_id = p_user and m.state <> 'active' and m.private_purge_at <= p_now for update;
  if not found then return false; end if;
  delete from public.notification x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.proposal x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.daily_report x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.reminder x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.task x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.note x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.scheduled_task x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.meeting x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.kb_item x where x.account_id = p_account and x.owner_user_id = p_user and x.share_scope = 'private';
  delete from public.document x where x.account_id = p_account and x.owner_user_id = p_user
    and (x.share_scope = 'private' or x.purpose = 'context');
  delete from public.thread x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.export_job x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.channel_link x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.link_code x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.member_settings x where x.account_id = p_account and x.user_id = p_user;
  update public.membership m set private_purge_at = null where m.account_id = p_account and m.user_id = p_user;
  return true;
end
$$;

-- The last step of a login, once its personal account and its private items are gone. The sign-in service deletes its own
-- user afterwards, and `identity.login` with it.
create function app.erase_login(p_user uuid, p_now timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_login identity.login;
begin
  select l.* into v_login from identity.login l
    where l.user_id = p_user and l.state = 'deleting' and l.delete_after <= p_now for update;
  if not found or exists (select 1 from public.membership m
                          where m.user_id = p_user and (m.state = 'active' or m.private_purge_at is not null)) then
    return false;
  end if;
  insert into platform.deletion_record (id, kind, requested_at, deleted_at)
    values (p_user, 'login', v_login.delete_after - interval '720 hours', p_now) on conflict (id) do nothing;
  delete from public.app_user u where u.id = p_user;
  return true;
end
$$;
revoke execute on function app.purge_account(uuid, timestamptz), app.purge_member_items(uuid, uuid, timestamptz),
  app.erase_login(uuid, timestamptz) from public;
grant execute on function app.purge_account(uuid, timestamptz), app.purge_member_items(uuid, uuid, timestamptz),
  app.erase_login(uuid, timestamptz) to msq_system;
