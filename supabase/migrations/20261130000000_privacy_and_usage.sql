-- Slice 9: privacy, usage and phase 05 completion (US-006, US-049, US-055, US-056, US-057; FR-052, FR-056,
-- FR-064, FR-065, FR-067; RULE-054, RULE-062, RULE-063, RULE-072) and owner decision DEV-59 (b).
-- export_job, deletion_request, ai_usage, budget_alert and ops.model_price exist since the initial schema; this
-- migration adds what the slice needs on them. New columns only; existing rows stay valid.

-- DEV-59 (b): a task can name who owns it ("Sara"), set from the minutes' action items or by the owner. Tasks
-- created before this slice keep the owner in their title; nothing is rewritten.
alter table public.task
  add column assignee text check (assignee is null or char_length(assignee) between 1 and 200);

-- TD-033: speech-to-text is metered by audio seconds (tokens stay 0 for those rows), so voice input and meeting
-- transcription count in the usage dashboard and, through their estimated cost, in a USD budget.
alter table public.ai_usage
  add column audio_seconds integer not null default 0 check (audio_seconds >= 0);

-- Dashboard "per day" in the owner's time zone reads by account and time.
create index ai_usage_created_idx on public.ai_usage (account_id, created_at);

-- API-025: a price can apply to a model on every connection (connectionId omitted) or on one connection; speech
-- models are priced per audio minute (TD-033). The composite primary key could not hold a null connection.
alter table ops.model_price drop constraint model_price_pkey;
alter table ops.model_price alter column connection_id drop not null;
alter table ops.model_price
  add column id uuid not null default gen_random_uuid() primary key,
  add column micros_per_audio_minute bigint check (micros_per_audio_minute is null or micros_per_audio_minute >= 0),
  add constraint model_price_account_fk foreign key (account_id) references public.account (id) on delete cascade;
create unique index model_price_model_uk
  on ops.model_price (account_id, coalesce(connection_id, '00000000-0000-0000-0000-000000000000'::uuid), model_id);

-- RULE-063: the export job records its size, the reason of a failure and when its download link was first given
-- (activity log `export_downloaded` once per export).
alter table public.export_job
  add column size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  add column error_code text check (error_code is null or char_length(error_code) <= 64),
  add column downloaded_at timestamptz;
create index export_job_list_idx on public.export_job (account_id, created_at desc);
