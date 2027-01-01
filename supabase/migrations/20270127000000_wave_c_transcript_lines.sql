-- CR-041 (US-180; RULE-184; FR-201): the transcript of a part with a time for every minute.
--   transcript_lines  {"lines": [{"at": seconds from the start of the part, "text": "..."}]}; an empty text: no speech was understood there.
--                     null: a part from before this change, or a speech service that gives no times (EC-372)
-- Only a new column without a default, so the deployed code keeps working with it.
-- Rollback: drop the column.

alter table public.meeting_chunk
  add column transcript_lines jsonb check (jsonb_typeof(transcript_lines) = 'object');
