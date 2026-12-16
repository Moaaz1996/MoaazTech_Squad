-- =====================================================================================================
-- CR-017 slice B3: change password, forgot password and the forced change of a password shorter than 8
-- characters. RULE-092, RULE-095, RULE-096 (and RULE-089, RULE-090, RULE-094); FR-115, FR-116; US-099, US-100;
-- EC-120..EC-126, EC-133..EC-142, EC-152. Design: data-model.md §2.10 (rows "ops.auth_challenge.purpose",
-- "ops.user_session.password_change_required" and "Password change and reset"), ADR-004 amendment CR-017.
--
-- NOT APPLIED TO ANY DATABASE. Staging by hand with the owner's approval BEFORE this PR is merged and BEFORE the
-- B3 code is deployed there (CR-017 Q-24; SEC-025 deploy order: the code reads
-- `ops.user_session.password_change_required` on every signed-in request, so code before migration is an outage).
-- Never edit this file after it has been applied anywhere; add a new migration instead. The B1/B2 migration
-- `20261215000000_sign_in_security.sql` (already applied to staging) is not changed.
--
-- Two changes, both additive and safe on existing rows:
--   1. `ops.user_session.password_change_required boolean not null default false` (RULE-096). Copied from the
--      sign-in challenge when the session is created; read by the route guard that answers
--      `403 PASSWORD_CHANGE_REQUIRED`. Existing sessions get `false` (their owners signed in before the rule; the
--      next sign-in with a short password marks the new session). The password length itself is never stored.
--   2. `ops.auth_challenge` gains the nullable B3 columns of data-model.md §2.10:
--        - `password_change_required` (sign_in only): the yes/no result of the length check done in memory at the
--          password step (RULE-096);
--        - `new_password_hmac` (password_change only): keyed HMAC-SHA-256 (64 hex) that binds the new password of
--          API-124 to the one checked at API-122 (EC-142); the password itself is never stored;
--        - `email_verified_at`, `totp_verified_at` (password_reset only): the reset code (API-126) and, when the
--          authenticator app is on, the app code (API-127) were accepted;
--      and two as-built columns (not in data-model.md §2.10; reported in progress.md §3al and §4, DEV-167):
--        - `password_set_at` (password_change, password_reset): set in the same transaction that claims the
--          attempt, just BEFORE the identity provider is asked to set the new password. The Send Email Hook uses it
--          to recognise the provider's "password changed" notification caused by the app itself (DEV-160);
--        - `completed_at` (password_change, password_reset): set in the transaction that ends every session, writes
--          the activity entry and the alert. Makes that step run exactly once, whether it runs in the request or
--          in the retried job `auth.revoke_sessions` (EC-124).
--      `used_at` (existing) marks the attempt claimed or closed; `expires_at` keeps its 30-minute ceiling.
--
-- Not changed: RLS, grants (ops tables stay server-only), the restrictive `<table>_require_aal2` policies, the
-- activity event list (`password_changed` and `password_reset` were added by 20261215000000).
-- =====================================================================================================

-- 1. Forced change flag on the session (RULE-096) ------------------------------------------------------------
alter table ops.user_session
  add column password_change_required boolean not null default false;

comment on column ops.user_session.password_change_required is
  'CR-017 RULE-096: true when this session was opened with a password shorter than 8 characters (counted in memory at sign-in; the length is never stored). Every web request except API-008, API-006, API-121 (change_password), API-122 and API-124 answers 403 PASSWORD_CHANGE_REQUIRED. Telegram and background jobs are not sessions and are not affected.';

-- 2. Change and reset attempts -----------------------------------------------------------------------------------
alter table ops.auth_challenge
  add column password_change_required boolean,
  add column new_password_hmac text,
  add column email_verified_at timestamptz,
  add column totp_verified_at timestamptz,
  add column password_set_at timestamptz,
  add column completed_at timestamptz,
  add constraint auth_challenge_change_required_check check (
    password_change_required is null or purpose = 'sign_in'
  ),
  add constraint auth_challenge_new_password_check check (
    (purpose = 'password_change') = (new_password_hmac is not null)
    and (new_password_hmac is null or new_password_hmac ~ '^[0-9a-f]{64}$')
  ),
  add constraint auth_challenge_reset_steps_check check (
    (email_verified_at is null and totp_verified_at is null) or purpose = 'password_reset'
  ),
  add constraint auth_challenge_password_set_check check (
    (password_set_at is null and completed_at is null) or purpose in ('password_change', 'password_reset')
  );

comment on column ops.auth_challenge.password_change_required is
  'CR-017 RULE-096 (sign_in only): the typed password had fewer than 8 characters; copied to the session.';
comment on column ops.auth_challenge.new_password_hmac is
  'CR-017 RULE-092 (password_change only): keyed HMAC of the new password checked at API-122; API-124 must send the same one (EC-142). Never the password.';
comment on column ops.auth_challenge.email_verified_at is
  'CR-017 RULE-095 (password_reset only): the e-mailed reset code was accepted (API-126).';
comment on column ops.auth_challenge.totp_verified_at is
  'CR-017 RULE-095 (password_reset only): the authenticator app code was accepted (API-127); required when the app is on.';
comment on column ops.auth_challenge.password_set_at is
  'CR-017 (password_change, password_reset): the attempt was claimed and the identity provider asked to set the new password at this time.';
comment on column ops.auth_challenge.completed_at is
  'CR-017 EC-124 (password_change, password_reset): every session ended, activity entry and alert written (exactly once: in the request or in the job auth.revoke_sessions).';

-- 3. Security review CR-017 B3 (SEC-033): `attempts` also caps app codes (no schema change; the 0..5 check stays) ------
comment on column ops.auth_challenge.attempts is
  'CR-017: authenticator_on = wrong first app codes (EC-143, the 5th cancels the set-up); sign_in, password_change, password_reset = app codes claimed before the identity provider compares them (SEC-033: at most 5 per challenge, whatever the concurrency).';
