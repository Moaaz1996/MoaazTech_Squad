-- CR-044 (US-186; RULE-195; FR-211): daily reports can go to the Trash and be deleted for good.
--   trashed_at, purge_at  as on the other tables of the Trash (RULE-064); purge_at is set by app.set_purge_at()
--   erased_at             deleted for good: the text is gone at once, the row without text only keeps which day and period were
--                         reported, so that neither comes back (EC-390); the nightly job removes it once it is not needed any more
-- Only new columns without a default, so the deployed code keeps working with them.
-- Rollback: drop the index, the trigger and the columns.

alter table public.daily_report
  add column trashed_at timestamptz,
  add column purge_at timestamptz,
  add column erased_at timestamptz,
  add constraint daily_report_erased check (erased_at is null or (content = '' and trashed_at is not null));

create trigger daily_report_set_purge_at before insert or update of trashed_at on public.daily_report
  for each row execute function app.set_purge_at();

create index daily_report_purge_idx on public.daily_report (purge_at) where trashed_at is not null;
