-- =====================================================================================================
-- Slice 6 (Coordinator: reminders, tasks, notes, agenda; meetings; voice input).
-- Design: ADR-006 (R2), ADR-007 (jobs), ADR-008 (speech, 5-minute chunks), API-068..093, RULE-010,
-- RULE-030..037, RULE-064, RULE-071. The reminder, task, note, meeting, meeting_chunk and mom tables already
-- exist in the initial schema (with RLS); this migration adds what the services need.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- Reminders (RULE-030, RULE-031)
-- -----------------------------------------------------------------------------------------------------
-- The chat message a reminder came from (API-070 `sourceMessageId`), and the time of the last delivery
-- (the 1-hour re-send is scheduled from it).
alter table public.reminder
  add column source_message_id uuid,
  add column last_fired_at timestamptz;
-- API-070 limits the text to 500 characters; the table allowed 1,000.
alter table public.reminder
  add constraint reminder_text_api_length check (char_length(text) <= 500);
create index reminder_list_idx on public.reminder (account_id, created_at desc);

-- -----------------------------------------------------------------------------------------------------
-- Tasks (RULE-037): the API limits titles to 300 characters.
-- -----------------------------------------------------------------------------------------------------
alter table public.task
  add constraint task_title_api_length check (char_length(title) <= 300);
create index task_list_idx on public.task (account_id, created_at desc) where trashed_at is null;
create index task_purge_idx on public.task (purge_at) where trashed_at is not null;
create index note_purge_idx on public.note (purge_at) where trashed_at is not null;
-- Substring search for notes in any language (the tsvector covers words).
create index note_body_trgm_idx on public.note using gin (body extensions.gin_trgm_ops);

-- -----------------------------------------------------------------------------------------------------
-- Meetings (RULE-033, RULE-034, RULE-035, RULE-036, RULE-071)
-- -----------------------------------------------------------------------------------------------------
alter table public.meeting
  add column started_at timestamptz,
  add column ended_at timestamptz,
  -- EC-040: the recording is finished by the server when no chunk arrives for 15 minutes.
  add column last_chunk_at timestamptz,
  -- Uploaded file (FR-039): kept only until it is split into chunks.
  add column upload_key text,
  add column upload_mime text check (upload_mime is null or upload_mime in
    ('audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm')),
  add column upload_size_bytes bigint check (upload_size_bytes is null or upload_size_bytes between 1 and 314572800),
  add column finish_reason text check (finish_reason is null or finish_reason in
    ('stopped', 'limit_reached', 'upload_complete', 'interrupted')),
  -- Why processing failed (FILE_TOO_LARGE, MEETING_LIMIT_REACHED, FILE_UNREADABLE, NO_SPEECH_CONNECTION …).
  add column failure_code text check (failure_code is null or char_length(failure_code) <= 64);
create index meeting_purge_idx on public.meeting (purge_at) where trashed_at is not null;
create index meeting_recording_idx on public.meeting (last_chunk_at) where status = 'recording';

alter table public.meeting_chunk
  add column size_bytes integer check (size_bytes is null or size_bytes > 0),
  add column mime_type text check (mime_type is null or char_length(mime_type) <= 100),
  add column error_code text check (error_code is null or char_length(error_code) <= 64);
