-- =====================================================================================================
-- Slice 2 (agents), owner decision 2026-11-22 (OQ-5 extended): deleting a custom agent is written to the
-- activity log with the number of private KB items and the owner's choice (trash or transfer). Metadata holds
-- counts and codes only, never content (NFR-008).
-- =====================================================================================================
alter table public.activity_log drop constraint activity_log_event_check;
alter table public.activity_log add constraint activity_log_event_check check (event in (
  'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
  'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded',
  'delete_everything', 'settings_changed', 'agent_deleted'));
