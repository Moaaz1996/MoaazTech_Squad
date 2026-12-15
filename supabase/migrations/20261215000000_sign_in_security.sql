-- =====================================================================================================
-- CR-017 slices B1 + B2: sign-in with a code every time (e-mailed code issued by the app, or the optional
-- authenticator app) and the authenticator on/off switch. RULE-089, RULE-090, RULE-091, RULE-094; FR-112,
-- FR-114; US-096, US-098; EC-110..EC-119, EC-130, EC-143, EC-144. Design: data-model.md §2.10, ADR-004,
-- ADR-011 and ADR-016 amendments (CR-017).
--
-- This file REPLACES the CR-016 slice A5 migration `20261215000000_optional_second_factor.sql`, which was never
-- applied to any database (CR-017 §3.4, §8 row B1: "rewrite the A5 migration (never applied)"). The CR-016
-- column `second_factor_enabled` and the challenge purpose `enable_second_factor` never existed anywhere.
--
-- Six changes, all safe on existing rows:
--   1. `app_user.totp_enabled boolean not null default false` (RULE-091: the authenticator app is optional and
--      off by default). Every user who already has a VERIFIED TOTP factor at Supabase Auth gets `true`, so the
--      staging owner keeps the app on (CR-017 Q-9, EC-130). `auth.mfa_factors` exists only on Supabase; the
--      update is dynamic SQL, skipped where the table does not exist (the PGlite test database). If the
--      migration role cannot read the table the migration FAILS (nothing is applied) instead of silently
--      leaving the app "off": the sign-in repair (EC-118) would otherwise remove the owner's factor.
--   2. The column is NOT writable through the Data API (kept from A5). `authenticated` had table-wide INSERT
--      and UPDATE on `app_user` (initial schema, section 15). A column privilege cannot be taken away while a
--      table privilege exists, so the table-wide INSERT and UPDATE are replaced by the same privileges on every
--      other column, exactly as before. Only the server (database owner / service role) sets the new column.
--      SELECT, DELETE, the RLS policies and `app_user_require_aal2` (CR-007) are untouched. A column added to
--      `app_user` later is not writable by `authenticated` unless a migration grants it (safer default).
--   3. `activity_log.event` gains `mfa_disabled` (B2 switch off and the EC-118 / EC-119 repair),
--      `password_changed` and `password_reset` (used by slice B3; added now so the check is widened once).
--      Every existing value is kept, including `export_cancelled` (20261214010000). Drop and add run in one
--      ALTER TABLE statement, so there is no moment without a check; the list only widens.
--   4. `ops.auth_challenge` gains `purpose`, `session_id` and `attempts`. `sign_in` (API-002, API-003,
--      API-120; no session) and `password_reset` (B3; no session); `authenticator_on` (API-118, API-119) and
--      `password_change` (B3) are bound to the signed-in session that opened them. `attempts` counts wrong
--      first app codes of an `authenticator_on` challenge (5 cancel it, EC-143; as-built addition, not in
--      data-model.md §2.10, reported in progress.md §4). `expires_at` may move forward with each new e-mailed
--      code but never beyond 30 minutes after the password (RULE-090, Q-5). Existing rows become `sign_in`
--      challenges without a session (the only kind that existed; they expired 5 minutes after creation).
--   5. New table `ops.auth_email_code` (RULE-090, RULE-094): one row per e-mailed code; only an HMAC-SHA-256
--      of the code (keyed with a server key that is never in the database) is stored; no column can hold the
--      code. Server only: RLS on, no grants to `anon` / `authenticated`.
--   6. `ops.mfa_recovery_code` is dropped with every row in it (CR-017 Q-7: recovery codes are removed; the
--      staging owner's 10 codes are deleted, Q-9).
--
-- Not changed (ADR-016 amendment CR-017): the restrictive `<table>_require_aal2` policies, the `msq_realtime`
-- role and its function. Not here (later slices): `ops.user_session.password_change_required` and the
-- password-change / reset columns of `ops.auth_challenge` (B3), `public.deletion_request.categories` (B4).
--
-- Designed, not applied to any database. Staging by hand with the owner's approval (CR-017 Q-24), BEFORE the
-- B1/B2 code is deployed there (SEC-025: the code reads `totp_enabled` at sign-in). Never edit this file after it
-- has been applied anywhere; add a new migration instead.
-- =====================================================================================================

-- 1. The setting (per person, ADR-016: a Wave C organisation rule can override it) -------------------------
alter table public.app_user
  add column totp_enabled boolean not null default false;

comment on column public.app_user.totp_enabled is
  'CR-017 RULE-091: true = the optional authenticator app is on (sign-in offers "E-mail me a code" or "Use my app"); false (default) = e-mailed codes only. Changed only by the server (API-117, API-119, the EC-118/EC-119 repair at sign-in); not writable through the Data API.';

do $$
begin
  if to_regclass('auth.mfa_factors') is not null then
    execute $sql$
      update public.app_user u set totp_enabled = true
      where exists (
        select 1 from auth.mfa_factors f
        where f.user_id = u.id and f.factor_type::text = 'totp' and f.status::text = 'verified'
      )
    $sql$;
  end if;
end
$$;

-- 2. Not writable through the Data API ---------------------------------------------------------------------
revoke insert, update on public.app_user from authenticated;
grant insert (id, account_id, email, role, created_at, updated_at, display_name)
  on public.app_user to authenticated;
grant update (id, account_id, email, role, created_at, updated_at, display_name)
  on public.app_user to authenticated;

-- 3. Activity events -----------------------------------------------------------------------------------------
alter table public.activity_log
  drop constraint activity_log_event_check,
  add constraint activity_log_event_check check (event in (
    'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
    'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded',
    'delete_everything', 'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled',
    'password_changed', 'password_reset'));

-- 4. Challenge purpose, owning session, wrong first app codes, 30-minute ceiling --------------------------------
alter table ops.auth_challenge
  add column purpose text not null default 'sign_in',
  add column session_id uuid references ops.user_session (id) on delete cascade,
  add column attempts smallint not null default 0,
  add constraint auth_challenge_purpose_check check (
    purpose in ('sign_in', 'authenticator_on', 'password_change', 'password_reset')
  ),
  add constraint auth_challenge_session_check check (
    (purpose in ('authenticator_on', 'password_change')) = (session_id is not null)
  ),
  add constraint auth_challenge_attempts_check check (attempts between 0 and 5),
  add constraint auth_challenge_max_window_check check (expires_at <= created_at + interval '30 minutes');

comment on column ops.auth_challenge.purpose is
  'CR-017: sign_in = API-002/API-003/API-120 (no session); authenticator_on = API-118/API-119 (bound to session_id); password_change and password_reset = slice B3.';
comment on column ops.auth_challenge.attempts is
  'CR-017 EC-143: wrong first app codes of an authenticator_on challenge; the 5th cancels the set-up.';

create index auth_challenge_user_open_idx on ops.auth_challenge (user_id) where used_at is null;

-- 5. E-mailed codes (only a keyed hash) ---------------------------------------------------------------------------
create table ops.auth_email_code (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.account (id) on delete cascade,
  user_id        uuid not null references public.app_user (id) on delete cascade,
  purpose        text not null
                   check (purpose in ('sign_in', 'reauthenticate', 'change_password', 'password_reset')),
  challenge_id   uuid references ops.auth_challenge (id) on delete cascade,
  session_id     uuid references ops.user_session (id) on delete cascade,
  -- HMAC-SHA-256 (hex) of the 6-digit code with a key held in the server environment (RULE-094).
  code_hash      text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  attempts       smallint not null default 0 check (attempts between 0 and 5),
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  used_at        timestamptz,
  superseded_at  timestamptz,
  -- Mail provider message id only; never the code or the message body.
  delivery_id    text check (delivery_id is null or char_length(delivery_id) <= 200),
  constraint auth_email_code_challenge_check check (
    (purpose in ('sign_in', 'change_password', 'password_reset')) = (challenge_id is not null)
  ),
  constraint auth_email_code_session_check check (
    (purpose in ('reauthenticate', 'change_password')) = (session_id is not null)
  ),
  constraint auth_email_code_expiry_check check (expires_at <= created_at + interval '10 minutes')
);

comment on table ops.auth_email_code is
  'CR-017 RULE-090/RULE-094: one row per e-mailed one-time code. Only a keyed HMAC of the code is stored; the code itself is never stored, logged or returned.';

create index auth_email_code_user_idx on ops.auth_email_code (user_id, purpose, created_at desc);
create index auth_email_code_account_time_idx on ops.auth_email_code (account_id, created_at);

alter table ops.auth_email_code enable row level security;
revoke all on ops.auth_email_code from anon, authenticated;
grant all on ops.auth_email_code to service_role;

-- 6. Recovery codes are removed (Q-7) -----------------------------------------------------------------------------
drop table ops.mfa_recovery_code;
