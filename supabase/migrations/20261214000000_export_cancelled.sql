-- =====================================================================================================
-- CR-016: cancel a pending data export (ENH-003; RULE-086; EC-099, EC-100; API-116). Design: data-model.md §2.9,
-- ADR-007 amendment (CR-016).
--
-- One change: the status check of `export_job` gains `cancelled`. It only widens the list of allowed values, so
-- every existing row (queued, building, ready, expired, failed) stays valid and no data is rewritten. No new
-- column (the data model adds none: `updated_at` records when the export was cancelled). Nothing else changes:
-- - the partial unique index `export_job_one_in_progress` stays on ('queued', 'building'), so a cancelled
--   export frees "Request export" at once (RULE-086);
-- - the RLS policies (`account_id = app.current_account()`), the restrictive `export_job_require_aal2` policy
--   (CR-007) and the grants are untouched, so nothing new becomes readable or writable through the Data API;
-- - the expiry trigger (RULE-063) reacts to `ready_at` only and never fires for a cancelled export.
--
-- Drop and add run in one ALTER TABLE statement, so there is no moment without a status check. The table is
-- small (at most 3 exports per account per day), so the short lock and the check of existing rows are cheap.
-- The constraint keeps its name (`export_job_status_check`, Postgres' name for the inline check of the initial
-- schema); if that name is missing the migration fails instead of leaving two checks.
--
-- Applied to staging by hand with the owner's approval (CR-016 Q-17). Never edit this file after it has been
-- applied anywhere; add a new migration instead.
-- =====================================================================================================

alter table public.export_job
  drop constraint export_job_status_check,
  add constraint export_job_status_check check (
    status in ('queued', 'building', 'ready', 'expired', 'failed', 'cancelled')
  );

comment on column public.export_job.status is
  'RULE-063 RULE-086: queued | building | ready | expired | failed | cancelled. One export queued or building per account (export_job_one_in_progress); cancelled (CR-016) frees the account at once.';
