-- DEF-043 (CR-020 rev 3c, RULE-136, FR-150, US-133; ADR-004 amendment, data-model.md 0.41): one-time backup codes for the
-- customer logins that use the authenticator app. Staff codes stay in platform.staff_backup_code (RULE-137). Only keyed
-- hashes are stored. No existing row changes: a login that already has the app on makes its first set in Settings.

create table identity.mfa_backup_code (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references identity.login (user_id) on delete cascade,
  set_id      uuid not null,
  code_hash   text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  constraint mfa_backup_code_uk unique (user_id, code_hash)
);

-- One set per login: the old rows are deleted first, in the transaction that makes the new set.
create function identity.mfa_backup_code_one_set() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from identity.mfa_backup_code b where b.user_id = new.user_id and b.set_id <> new.set_id) then
    raise exception 'BACKUP_CODE_SET_EXISTS' using errcode = 'P0001', hint = 'RULE-136';
  end if;
  return new;
end
$$;
revoke execute on function identity.mfa_backup_code_one_set() from public, anon, authenticated;
create trigger mfa_backup_code_one_set before insert on identity.mfa_backup_code
  for each row execute function identity.mfa_backup_code_one_set();

-- The sign-in connection only (the account connections, the staff and the Data API get nothing).
alter table identity.mfa_backup_code enable row level security;
grant select, insert, update, delete on identity.mfa_backup_code to msq_global;
create policy mfa_backup_code_global on identity.mfa_backup_code for all to msq_global using (true) with check (true);

-- Two more security events: a code was used, a new set was made (counts and reasons only, never a code).
alter table public.activity_log drop constraint activity_log_event_check;
alter table public.activity_log add constraint activity_log_event_check check (event in (
  'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed', 'channel_linked',
  'channel_unlinked', 'export_requested', 'export_downloaded', 'delete_everything', 'settings_changed', 'agent_deleted',
  'export_cancelled', 'mfa_disabled', 'password_changed', 'password_reset', 'member_invited', 'invitation_cancelled',
  'member_joined', 'member_role_changed', 'member_removed', 'member_left', 'ownership_offered', 'ownership_offer_ended',
  'ownership_transferred', 'place_changed', 'account_deleted', 'account_restored', 'mfa_backup_code_used',
  'mfa_backup_codes_created'));
alter table identity.login_activity drop constraint login_activity_event_check;
alter table identity.login_activity add constraint login_activity_event_check check (event in (
  'signed_up', 'account_created', 'account_opened', 'sign_in', 'sign_in_failed', 'lockout', 'sign_out', 'mfa_enrolled',
  'mfa_disabled', 'settings_changed', 'password_changed', 'password_reset', 'login_deleted', 'login_restored',
  'mfa_backup_code_used', 'mfa_backup_codes_created'));
