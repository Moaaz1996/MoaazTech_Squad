import { withAccountContext } from '@/lib/db/context';
import type { Db, SystemDb } from '@/lib/db/types';
import { recordError } from '@/lib/error-log';
import { errorReference } from '@/lib/error-reference';
import { AppError } from '@/lib/errors';
import { enqueueJob, type JobKind, type JobQueue, type NewJob } from '@/lib/jobs';
import { logger } from '@/lib/logger';
import type { Clock } from '@/lib/time/clock';

import * as repo from './system/job-repo';

/**
 * Job runner (ADR-007, API-108/109). The tick claims due jobs (`FOR UPDATE SKIP LOCKED`, lock 6 minutes) and
 * dispatches each to its own invocation; a run executes the handler for its kind with that kind's retry
 * policy. A job whose lock token no longer matches is not run (idempotent runs); a job whose lock expired is
 * claimed again by a later tick; a job out of attempts is dead and the owner is alerted.
 */

/** A failure worth retrying (provider down, rate limit …). */
export class RetryableJobError extends Error {
  constructor(
    readonly code: string,
    readonly delayMs?: number,
  ) {
    super(code);
    this.name = 'RetryableJobError';
  }
}

/** A failure that retrying cannot fix: the job ends as failed (no alert; the handler reported it). */
export class PermanentJobError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'PermanentJobError';
  }
}

export interface JobRunContext {
  jobId: string;
  accountId: string;
  /** CR-020 C1: the member the job runs as; every tenant query of the handler runs in this account context. */
  userId: string;
  kind: JobKind;
  payload: Record<string, unknown>;
  /** 1-based attempt number of this run. */
  attempt: number;
  maxAttempts: number;
  lastAttempt: boolean;
  /** performance.now() time by which the handler should hand over remaining work (≤ 300 s functions). */
  deadline: number;
  /** Queues follow-up work and dispatches it to a new invocation (e.g. the rest of a long discussion). */
  followUp(job: NewJob): Promise<void>;
}

export interface JobHandler {
  /** Delay before retry n (index 0 = before the 2nd attempt). The last value repeats. */
  retryDelaysMs: number[];
  run(ctx: JobRunContext): Promise<void>;
  /** Sign-in work of a login that has no account (CR-020 C2b): runs without an account context. */
  runWithoutAccount?(ctx: Pick<JobRunContext, 'jobId' | 'userId' | 'payload'>): Promise<void>;
  /** Alert the owner when the job dies (default true). */
  alertWhenDead?: boolean;
}

export type JobHandlers = Partial<Record<JobKind, JobHandler>>;

export interface JobRunResult {
  jobId: string;
  status: 'succeeded' | 'retry_scheduled' | 'failed' | 'cancelled';
  nextRunAt: string | null;
}

export interface RunnerDeps {
  /** The tenant connection (follow-up jobs are queued in the job's own account context). */
  db: Db;
  /** CR-020 C1 (ADR-022 §1): claims, locks and the recurring sweeps run on the system connection. */
  system: SystemDb;
  clock: Clock;
  handlers: JobHandlers;
  /** Runs a claimed job in its own invocation (HTTP to API-109 in production; in-process in tests). */
  dispatch: (claim: { jobId: string; lockToken: string }) => void;
  /** Starts a job created by a request, right after the response (`after()` in the app). */
  start: (jobId: string) => void;
  /**
   * Recurring work materialised by every tick before claiming (daily report, tracking runs): each creates the
   * jobs that are due now (idempotent by dedupe key). A failing one never stops the tick.
   */
  recurring?: { name: string; run: () => Promise<unknown> }[];
  /** Owner alert for a dead job (NotificationService). */
  onDead?: (job: { id: string; accountId: string; kind: string; code: string }) => Promise<void>;
  options?: Partial<RunnerOptions>;
}

export interface RunnerOptions {
  /** Jobs claimed per tick (ADR-007: 20). */
  batch: number;
  /** Lock per claim; a crashed run is claimed again after it (ADR-007: 6 minutes). */
  lockMs: number;
  /** Time a run may use before handing over (Vercel functions stop at 300 s). */
  runBudgetMs: number;
  /** Chat turns with no heartbeat for this long are taken over by the sweep (seconds). */
  chatStaleSeconds: number;
  /**
   * DEF-017: a run still going after this long is recorded as failed (`RUN_TIMEOUT`, retried or dead) while
   * the function can still write it, instead of being killed at 300 s and expiring silently (LOCK_EXPIRED).
   */
  runTimeoutMs: number;
}

export const DEFAULT_RUNNER_OPTIONS: RunnerOptions = {
  batch: 20,
  lockMs: 6 * 60_000,
  runBudgetMs: 200_000,
  chatStaleSeconds: 360,
  runTimeoutMs: 270_000,
};

export class JobRunner implements JobQueue {
  readonly options: RunnerOptions;

  constructor(private readonly deps: RunnerDeps) {
    this.options = { ...DEFAULT_RUNNER_OPTIONS, ...deps.options };
  }

  enqueue(db: Db, job: NewJob): Promise<string | null> {
    return enqueueJob(db, job, this.deps.clock.now());
  }

  start(jobId: string): void {
    this.deps.start(jobId);
  }

  /** API-108: recurring jobs, the chat safety net, dead locks, then claim and dispatch due jobs. */
  async tick(): Promise<{ claimed: number }> {
    const { system: db, clock } = this.deps;
    const now = clock.now();
    await repo.ensureRecurring(db, now);
    for (const step of this.deps.recurring ?? []) {
      try {
        await step.run();
      } catch (error) {
        logger.error({ event: 'jobs.recurring_failed', step: step.name, errorType: errorName(error) });
      }
    }
    await repo.sweepChatQueues(db, now, this.options.chatStaleSeconds);
    for (const job of await repo.deadExpired(db, now)) {
      await logJobError(
        { id: job.id, accountId: job.account_id, kind: job.kind, code: 'LOCK_EXPIRED' },
        job.user_id,
      );
      await this.alertDead(
        { id: job.id, accountId: job.account_id, kind: job.kind, code: 'LOCK_EXPIRED' },
        job.user_id,
      );
    }
    const claimed = await repo.claimDue(db, now, this.options.batch, this.options.lockMs);
    for (const job of claimed) this.deps.dispatch({ jobId: job.id, lockToken: job.lock_token });
    if (claimed.length > 0) logger.info({ event: 'jobs.tick', claimed: claimed.length });
    return { claimed: claimed.length };
  }

  /** Claims one queued job and runs it here (a job started by a request). */
  async runNow(jobId: string): Promise<JobRunResult | null> {
    const claim = await repo.claimOne(this.deps.system, jobId, this.deps.clock.now(), this.options.lockMs);
    return claim ? this.run(claim.id, claim.lock_token) : null;
  }

  /** Claims one queued job and dispatches it to a new invocation. */
  private async claimAndDispatch(jobId: string): Promise<void> {
    const claim = await repo.claimOne(this.deps.system, jobId, this.deps.clock.now(), this.options.lockMs);
    if (claim) this.deps.dispatch({ jobId: claim.id, lockToken: claim.lock_token });
  }

  /** API-109: runs a claimed job if `lockToken` still holds it. */
  async run(jobId: string, lockToken: string): Promise<JobRunResult> {
    const { system: db, clock } = this.deps;
    const job = await repo.loadClaimed(db, jobId, lockToken);
    if (!job) throw new AppError((await repo.exists(db, jobId)) ? 'CONFLICT' : 'NOT_FOUND');
    const kind = job.kind as JobKind;
    const handler = this.deps.handlers[kind];
    const started = performance.now();
    if (!handler) {
      await repo.finish(db, jobId, lockToken, 'failed', 'UNKNOWN_JOB_KIND', clock.now());
      logger.error({ event: 'jobs.unknown_kind', jobId, kind });
      return { jobId, status: 'failed', nextRunAt: null };
    }
    // CR-020 C1 (ADR-022 §3): the context comes from the job row, never from the payload.
    const accountId = job.account_id;
    const userId = job.user_id ?? (accountId ? await repo.accountOwner(db, accountId) : null);
    if (!userId || (!accountId && !handler.runWithoutAccount)) {
      await repo.finish(db, jobId, lockToken, 'failed', 'ACCOUNT_NOT_ACTIVE', clock.now());
      logger.warn({ event: 'jobs.no_account_user', jobId, kind });
      return { jobId, status: 'failed', nextRunAt: null };
    }
    const ctx: JobRunContext = {
      jobId,
      accountId: accountId ?? '',
      userId,
      kind,
      payload: job.payload,
      attempt: job.attempts,
      maxAttempts: job.max_attempts,
      lastAttempt: job.attempts >= job.max_attempts,
      deadline: started + this.options.runBudgetMs,
      followUp: async (next) => {
        const id = await this.enqueue(this.deps.db, next);
        if (id) await this.claimAndDispatch(id);
      },
    };
    try {
      if (accountId) {
        await withAccountContext({ accountId, userId, actor: 'job' }, () =>
          withRunTimeout(handler.run(ctx), this.options.runTimeoutMs),
        );
      } else {
        await withRunTimeout(
          handler.runWithoutAccount?.({ jobId, userId, payload: job.payload }) ?? Promise.resolve(),
          this.options.runTimeoutMs,
        );
      }
      await repo.finish(db, jobId, lockToken, 'succeeded', null, clock.now());
      logger.info({
        event: 'jobs.succeeded',
        jobId,
        kind,
        durationMs: Math.round(performance.now() - started),
      });
      return { jobId, status: 'succeeded', nextRunAt: null };
    } catch (error) {
      const code =
        error instanceof RetryableJobError || error instanceof PermanentJobError || error instanceof AppError
          ? error.code
          : 'INTERNAL_ERROR';
      logger.warn({
        event: 'jobs.failed',
        jobId,
        kind,
        code,
        attempt: job.attempts,
        errorType: errorName(error),
        reason: failureReason(error),
      });
      if (error instanceof PermanentJobError) {
        await repo.finish(db, jobId, lockToken, 'failed', code, clock.now());
        await logJobError({ id: jobId, accountId: job.account_id, kind, code }, userId);
        return { jobId, status: 'failed', nextRunAt: null };
      }
      if (!ctx.lastAttempt) {
        const delays = handler.retryDelaysMs;
        const policy = delays[Math.min(job.attempts - 1, delays.length - 1)] ?? 60_000;
        const delay = Math.max(policy, error instanceof RetryableJobError ? (error.delayMs ?? 0) : 0);
        const runAt = new Date(clock.now().getTime() + delay);
        await repo.reschedule(db, jobId, lockToken, runAt, code, clock.now());
        return { jobId, status: 'retry_scheduled', nextRunAt: runAt.toISOString() };
      }
      await repo.finish(db, jobId, lockToken, 'dead', code, clock.now());
      await logJobError({ id: jobId, accountId: job.account_id, kind, code }, userId);
      if (handler.alertWhenDead !== false) {
        await this.alertDead({ id: jobId, accountId: job.account_id, kind, code }, userId);
      }
      return { jobId, status: 'failed', nextRunAt: null };
    }
  }

  private async alertDead(
    job: { id: string; accountId: string | null; kind: string; code: string },
    userId: string | null,
  ): Promise<void> {
    logger.error({ event: 'jobs.dead', jobId: job.id, kind: job.kind, code: job.code });
    if (job.kind === 'notification.deliver') return; // the delivery fallback is the alert (RULE-044)
    const { accountId } = job;
    if (!accountId) return; // a login without an account has no notification centre
    // CR-020 C1: the alert is written in the job's own account context (the member it ran for).
    const user = userId ?? (await repo.accountOwner(this.deps.system, accountId));
    if (!user) return;
    await withAccountContext({ accountId, userId: user, actor: 'job' }, async () => {
      await this.deps.onDead?.({ ...job, accountId });
    }).catch(() => undefined);
  }
}

/** RULE-125: a job that will not run again is on the Logs page. */
function logJobError(
  job: { id: string; accountId: string | null; kind: string; code: string },
  userId: string | null,
): Promise<void> {
  return recordError({
    action: `job:${job.kind}`,
    code: job.code,
    httpStatus: null,
    reference: errorReference(job.id),
    accountId: job.accountId,
    userId,
  });
}

/** Rejects with RetryableJobError('RUN_TIMEOUT') when `work` takes longer than `ms`. */
export async function withRunTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RetryableJobError('RUN_TIMEOUT')), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

const SAFE_REASON = /^[A-Z][A-Z0-9_]{2,63}$/;

/**
 * DEF-026: the reason of an unexpected failure, logged only when the message is an internal code such as
 * `STORAGE_PUT_FAILED_403`. Any other message is left out: it could hold file names, keys or user content.
 */
export function failureReason(error: unknown): string | undefined {
  return error instanceof Error && SAFE_REASON.test(error.message) ? error.message : undefined;
}
