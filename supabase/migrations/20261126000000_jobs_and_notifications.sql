-- =====================================================================================================
-- Slice 5 (notifications and the job runner).
-- Design: ADR-007 (Postgres job table + pg_cron 15 s tick), ADR-011 (Resend), ADR-015 (channel layer),
-- API-011/012, API-094..096, API-101, API-108/109, RULE-018, RULE-024, RULE-036, RULE-038, RULE-044,
-- RULE-046, RULE-054, RULE-064, RULE-072. The job, notification, delivery and preference tables already exist
-- in the initial schema; this migration adds what the runner and the notification service need.
-- =====================================================================================================

-- -----------------------------------------------------------------------------------------------------
-- Notifications
-- -----------------------------------------------------------------------------------------------------
-- One alert per event (budget threshold, connection problem, bounce, purge notice …), whoever raises it.
alter table public.notification
  add column dedupe_key text check (dedupe_key is null or char_length(dedupe_key) between 1 and 200);
create unique index notification_dedupe_uk on public.notification (account_id, dedupe_key)
  where dedupe_key is not null;

-- RULE-072: notification history (and its deliveries, by cascade) is deleted 90 days after creation.
create index notification_retention_idx on public.notification (created_at);

-- API-101: bounce events name the provider's message id.
create index notification_delivery_provider_idx on public.notification_delivery (provider_message_id)
  where provider_message_id is not null;

-- -----------------------------------------------------------------------------------------------------
-- Retention (RULE-072) and housekeeping (data-model.md §5)
-- -----------------------------------------------------------------------------------------------------
create index activity_log_retention_idx on public.activity_log (created_at);
create index proposal_decided_idx on public.proposal (decided_at) where status in ('accepted', 'rejected');
create index job_finished_idx on ops.job (updated_at)
  where status in ('succeeded', 'failed', 'cancelled', 'dead');
-- A job whose lock expired (crash or timeout) is claimed again by a later tick.
create index job_running_lock_idx on ops.job (locked_until) where status = 'running';
-- RULE-036: meeting audio past its deletion date.
create index meeting_audio_delete_idx on public.meeting (audio_delete_after) where audio_delete_after is not null;

-- -----------------------------------------------------------------------------------------------------
-- Scheduler tick (ADR-007, API-108). pg_cron runs every 15 seconds and posts a signed, empty JSON body to
-- the app through pg_net. The app URL and the HMAC secret are read from Supabase Vault (names
-- `msq_app_url` and `msq_job_hmac_secret`, created per environment in phase 09; never in a migration).
-- Signature: hex HMAC-SHA256(secret, timestamp || '.' || body), headers X-MSQ-Timestamp / X-MSQ-Signature.
-- Without both secrets the function does nothing, so a fresh database never calls anywhere.
-- -----------------------------------------------------------------------------------------------------
create function ops.jobs_tick() returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
  v_ts     text;
  v_body   text := '{}';
begin
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'msq_app_url';
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name = 'msq_job_hmac_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  v_ts := floor(extract(epoch from clock_timestamp()))::bigint::text;
  return net.http_post(
    url := rtrim(v_url, '/') || '/api/v1/internal/jobs/tick',
    body := v_body::jsonb,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-msq-timestamp', v_ts,
      'x-msq-signature', encode(extensions.hmac(v_ts || '.' || v_body, v_secret, 'sha256'), 'hex')),
    timeout_milliseconds := 10000);
end
$$;
revoke all on function ops.jobs_tick() from public;

-- pg_cron and pg_net exist on Supabase (local CLI stack, staging, production), not in the PGlite test
-- database: schedule the tick only where both extensions are available.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('msq-jobs-tick', '15 seconds', 'select ops.jobs_tick()');
  end if;
end
$$;
