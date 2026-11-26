-- Slice 7: daily report and scheduled tracking (US-026..US-031; FR-025..FR-031; ADR-007).
-- The tables exist since the initial schema (daily_report, proposal, scheduled_task, task_run, reported_item);
-- this migration adds what the run history and report view need. RLS is already on for every table here.

-- Tracking run history (API-067): when a run ended and the report it delivered. The report is also the body
-- of the in-app notification, which is deleted after 90 days (RULE-072); the run keeps it for the daily report.
alter table public.task_run
  add column finished_at timestamptz,
  add column report text check (report is null or char_length(report) <= 40000);

create index task_run_history_idx on public.task_run (scheduled_task_id, scheduled_for desc);
-- Daily report: "results of scheduled tasks since the last report" (RULE-022).
create index task_run_finished_idx on public.task_run (account_id, finished_at) where finished_at is not null;

-- The in-app notification of a daily report: delivered channels and partial failures are read from its
-- deliveries (API-060/061 `deliveredChannels`, `partially_sent`).
alter table public.daily_report
  add column notification_id uuid references public.notification (id) on delete set null;

create index daily_report_list_idx on public.daily_report (account_id, created_at desc, id desc);
create index proposal_report_idx on public.proposal (daily_report_id, number) where daily_report_id is not null;

-- Active tasks per account (RULE-026 limit) and per agent (RULE-068 pause).
create index scheduled_task_account_idx on public.scheduled_task (account_id, status, created_at);
