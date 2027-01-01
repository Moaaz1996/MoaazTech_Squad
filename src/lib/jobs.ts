import { jsonParam, type Db } from './db/types';

/**
 * Job queue port (ADR-007). Modules enqueue background work as rows in `ops.job` (payload: ids only) inside
 * their own transactions, then ask the runner to start it at once. The runner (src/jobs) claims, runs,
 * retries and dead-letters jobs; pg_cron's 15-second tick picks up anything a start did not finish.
 */
export const JOB_KINDS = [
  'notification.deliver',
  'email.lockout',
  'auth.revoke_sessions',
  'auth.password_save_check',
  'chat.run_thread',
  'document.extract',
  'document.replace',
  'document.copy_object',
  'kb.from_document',
  'kb.chat_check',
  'memory.learn',
  'maintenance.nightly',
  'maintenance.hourly',
  'reminder.fire',
  'calendar.look',
  'meeting.idle_check',
  'meeting.split',
  'meeting.transcribe_chunk',
  'meeting.finalize',
  'report.daily',
  'scheduled_task.run',
  'telegram.inbound',
  'telegram.reply',
  'telegram.kb_question',
  'privacy.export',
  'privacy.delete_everything',
] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export interface NewJob {
  /** Null only for the sign-in work of a login that has no account (CR-020 C2b; the database checks the kind). */
  accountId: string | null;
  kind: JobKind;
  /** Ids and small enums only (data-model.md §6: job payloads hold no content). */
  payload?: Record<string, unknown>;
  runAt?: Date;
  /** Unique forever (ops.job keeps rows 30 days): a second enqueue with the same key does nothing. */
  dedupeKey?: string;
  maxAttempts?: number;
  /**
   * CR-020 C1 (ADR-022 §3, SEC-057): the member the job runs as. Default: the user of the current account context
   * (a request may queue work only for itself). The sign-in service, which has no account context, passes it.
   */
  userId?: string;
}

/**
 * Inserts a queued job; returns its id, or null when a job with the same dedupe key already exists.
 * `now` comes from the injected Clock (never the database clock), so due times are consistent in tests.
 */
export async function enqueueJob(db: Db, job: NewJob, now: Date): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `insert into ops.job (account_id, kind, payload, run_at, dedupe_key, max_attempts, created_at, updated_at, user_id)
     values ($1, $2, $3::jsonb, $4, $5, coalesce($6::int, 4), $7, $7, coalesce($8::uuid, app.current_user_id()))
     on conflict do nothing
     returning id`,
    [
      job.accountId,
      job.kind,
      jsonParam(job.payload ?? {}),
      job.runAt ?? now,
      job.dedupeKey ?? null,
      job.maxAttempts ?? null,
      now,
      job.userId ?? null,
    ],
  );
  return rows[0]?.id ?? null;
}

/**
 * What modules depend on: enqueue (inside the caller's transaction when given one) and start (run as soon as
 * possible, after the HTTP response; the tick is the safety net).
 */
export interface JobQueue {
  enqueue(db: Db, job: NewJob): Promise<string | null>;
  start(jobId: string): void;
}
