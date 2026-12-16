-- =====================================================================================================
-- CR-018 (PR #92, slice B3b): a certain save result for a new password (RULE-099; owner decisions D-1..D-4 and
-- Q-6 option A, Q-7, Q-8 of 2026-12-16). FR-118, NFR-026, US-102, EC-164..EC-169, API-124, API-128, API-129.
-- Design: data-model.md §2.11, ADR-004 amendment CR-018 §3, CR-018 §3.6.
--
-- NOT APPLIED TO ANY DATABASE. Staging by hand with the owner's approval BEFORE PR #92 is merged and BEFORE the B3b
-- code is deployed there (SEC-025 deploy order: the B3b code reads and writes these columns in every password change
-- and reset, so code before migration is an outage of both). Apply it after `20261216000000_password_change.sql`.
-- Never edit this file after it has been applied anywhere; add a new migration instead. The applied migrations
-- `20261215000000_sign_in_security.sql` and `20261216000000_password_change.sql` are not changed.
--
-- One change, additive and safe on existing rows (every new column is null on them):
--   `ops.auth_challenge` gains the save columns of data-model.md §2.11, for `password_change` and `password_reset`:
--     - `save_state`: null until the app asks the identity provider to set the new password; then `pending`, finally
--       `saved` or `not_saved`. The final transaction moves it with `where save_state = 'pending'`, so exactly one of
--       the request and the job runs finishes it (EC-169);
--     - `save_token_hash`: SHA-256 (64 hex) of the `saveToken` returned with `202` (API-129 reads the result with it);
--     - `save_deadline`: end of the keep window (24 h after the save started, Q-7);
--     - `pending_password`: the new password sealed with the key-encryption key (AES-256-GCM envelope of ADR-014,
--       additional data bound to the attempt and the person), present only while `save_state = 'pending'` and
--       deleted in the same transaction as the result or at the deadline (Q-6 option A, R-25). Never logged, never
--       in a job payload, never returned;
--   and one as-built column (not in data-model.md §2.11; progress.md §3al, DEV-173):
--     - `save_finished_at`: when the result was written; API-129 answers the result until 10 minutes after it (P).
--   Indexes: the token is unique; pending saves are found per person (409 PASSWORD_SAVE_PENDING, Me.passwordSavePending,
--   the hourly resume of the background check).
--
-- No password and no password length is stored in clear. RLS, grants (ops tables stay server-only), the restrictive
-- `<table>_require_aal2` policies and the activity event list are not changed. The job `auth.password_save_check`
-- uses the existing `ops.job` table (payload: the attempt id only).
-- =====================================================================================================

alter table ops.auth_challenge
  add column save_state text,
  add column save_token_hash text,
  add column save_deadline timestamptz,
  add column pending_password bytea,
  add column save_finished_at timestamptz,
  add constraint auth_challenge_save_state_check check (
    save_state is null
    or (save_state in ('pending', 'saved', 'not_saved') and purpose in ('password_change', 'password_reset'))
  ),
  add constraint auth_challenge_pending_password_check check (
    pending_password is null or save_state is not distinct from 'pending'
  ),
  add constraint auth_challenge_save_pending_check check (
    save_state is distinct from 'pending'
    or (pending_password is not null and save_token_hash is not null and save_deadline is not null)
  ),
  add constraint auth_challenge_save_token_check check (
    save_token_hash is null or (save_state is not null and save_token_hash ~ '^[0-9a-f]{64}$')
  ),
  add constraint auth_challenge_save_finished_check check (
    save_finished_at is null or coalesce(save_state in ('saved', 'not_saved'), false)
  );

create unique index auth_challenge_save_token_uk on ops.auth_challenge (save_token_hash)
  where save_token_hash is not null;
create index auth_challenge_save_pending_idx on ops.auth_challenge (user_id)
  where save_state = 'pending';

comment on column ops.auth_challenge.save_state is
  'CR-018 RULE-099 (password_change, password_reset): null before the identity provider is asked; pending while the result is not certain; saved or not_saved once the provider answered (exactly once).';
comment on column ops.auth_challenge.save_token_hash is
  'CR-018 RULE-099: SHA-256 of the saveToken of API-124 / API-128 (202); API-129 answers pending, saved or not_saved for it until 10 minutes after the result.';
comment on column ops.auth_challenge.save_deadline is
  'CR-018 RULE-099 / Q-7: end of the 24-hour keep window; then the sealed copy is deleted, the save is recorded as not saved, every session ends and the owner is e-mailed to reset the password.';
comment on column ops.auth_challenge.pending_password is
  'CR-018 RULE-099 / Q-6 option A (R-25): the new password sealed with the key-encryption key (envelope encryption, additional data bound to the attempt and the person), only while save_state = pending. Never in clear, never logged, never returned.';
comment on column ops.auth_challenge.save_finished_at is
  'CR-018 RULE-099 (as built, DEV-173): when save_state became saved or not_saved.';
