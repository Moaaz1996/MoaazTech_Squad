-- =====================================================================================================
-- CR-016 slice A5: optional second factor (ENH-009; RULE-088, FR-112, US-096, UC-025; EC-103..EC-106;
-- API-002, API-007, API-117..API-119). Design: data-model.md §2.9, ADR-004 and ADR-016 amendments (CR-016).
--
-- Four changes, all safe on existing rows:
--   1. `app_user.second_factor_enabled boolean not null default true`: every existing owner keeps the second
--      factor (Q-11). Adding a column with a constant default does not rewrite the table.
--   2. The column is NOT writable through the Data API (CR-016 §3.5 (a)). `authenticated` had table-wide
--      INSERT and UPDATE on `app_user` (initial schema, section 15). A column privilege cannot be taken away
--      while a table privilege exists, so the table-wide INSERT and UPDATE are replaced by the same privileges
--      on every other column, exactly as before. Only the server (database owner / service role) sets the new
--      column. SELECT, DELETE, the RLS policies and the restrictive `app_user_require_aal2` policy (CR-007) are
--      untouched. A column added to `app_user` later is not writable by `authenticated` unless a migration
--      grants it (safer default).
--   3. `activity_log.event` gains `mfa_disabled` (turning the factor off). Turning it on writes the existing
--      `mfa_enrolled`. Every existing value is kept, including `export_cancelled`
--      (20261214010000_activity_export_cancelled.sql). Drop and add run in one ALTER TABLE statement, so there
--      is no moment without a check; the list only widens, so existing rows stay valid.
--   4. `ops.auth_challenge` gains `purpose` and `session_id`. The challenge that turns the factor on (API-118,
--      API-119) is bound to the signed-in session that started it and can never be used by the public sign-in
--      endpoints (API-003..API-005), and a sign-in challenge can never turn the factor on. Existing rows become
--      `sign_in` challenges without a session (the only kind that existed). `ops` has no grants for client roles.
--
-- Not changed (CR-016 §3.5, ADR-016 amendment CR-016): the restrictive `<table>_require_aal2` policies, the
-- `msq_realtime` role and its function, `ops.mfa_recovery_code`.
--
-- Designed, not applied to any database. Staging by hand with the owner's approval (CR-016 Q-17). Never edit
-- this file after it has been applied anywhere; add a new migration instead.
-- =====================================================================================================

-- 1. The setting (per person, ADR-016: a Wave C organisation rule can override it) -------------------------
alter table public.app_user
  add column second_factor_enabled boolean not null default true;

comment on column public.app_user.second_factor_enabled is
  'CR-016 RULE-088: true (default) = sign-in and re-authentication need the password and a TOTP code; false = the owner turned it off (API-117). Changed only by the server (API-117, API-119, delete everything); not writable through the Data API.';

-- 2. Not writable through the Data API ---------------------------------------------------------------------
revoke insert, update on public.app_user from authenticated;
grant insert (id, account_id, email, role, created_at, updated_at, display_name)
  on public.app_user to authenticated;
grant update (id, account_id, email, role, created_at, updated_at, display_name)
  on public.app_user to authenticated;

-- 3. Activity event -----------------------------------------------------------------------------------------
alter table public.activity_log
  drop constraint activity_log_event_check,
  add constraint activity_log_event_check check (event in (
    'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
    'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded',
    'delete_everything', 'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled'));

-- 4. Challenge purpose ----------------------------------------------------------------------------------------
alter table ops.auth_challenge
  add column purpose text not null default 'sign_in',
  add column session_id uuid references ops.user_session (id) on delete cascade,
  add constraint auth_challenge_purpose_check check (
    (purpose = 'sign_in' and session_id is null)
    or (purpose = 'enable_second_factor' and session_id is not null)
  );

comment on column ops.auth_challenge.purpose is
  'CR-016: sign_in = API-002..API-005 (no session yet); enable_second_factor = API-118/API-119, bound to session_id.';
