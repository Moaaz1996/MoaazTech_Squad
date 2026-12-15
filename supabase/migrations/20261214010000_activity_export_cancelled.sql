-- =====================================================================================================
-- CR-016 (ENH-003, RULE-086, API-116): cancelling a data export is written to the activity log as
-- `export_cancelled` (FR-067). The event column has a check list (initial schema, extended by
-- 20261123020000_agent_deleted_activity.sql), so the new event must be allowed here. Same pattern as that
-- migration: drop and add in one ALTER TABLE statement, so there is no moment without a check. It only widens
-- the list: every existing row stays valid, no data is rewritten, grants and policies are untouched.
--
-- Found during the A4 build: data-model.md §2.9 says the event column "is text"; it also has this check, so
-- a small migration is needed (reported as a deviation, same slice).
--
-- Applied to staging by hand with the owner's approval (with 20261214000000_export_cancelled.sql). Never edit
-- this file after it has been applied anywhere; add a new migration instead.
-- =====================================================================================================
alter table public.activity_log
  drop constraint activity_log_event_check,
  add constraint activity_log_event_check check (event in (
    'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
    'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded',
    'delete_everything', 'settings_changed', 'agent_deleted', 'export_cancelled'));
