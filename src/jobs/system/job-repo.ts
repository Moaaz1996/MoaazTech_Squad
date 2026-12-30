import type { SystemDb as Db } from '@/lib/db/types';

/**
 * SQL of the job runner (ADR-007): claim with SKIP LOCKED, lock tokens, retry, dead letter, recurring jobs.
 * CR-020 C1 (ADR-022 §1): named platform steps on the system connection (`msq_system`); every job then runs on
 * the tenant connection in the account context of its own row (`account_id`, `user_id`).
 */

export interface ClaimedJob {
  id: string;
  /** CR-020 C2b: null for the sign-in work of a login without an account. */
  account_id: string | null;
  /** CR-020 C1: the member the job runs as (null only for rows of accounts removed meanwhile). */
  user_id: string | null;
  kind: string;
  lock_token: string;
}

export interface RunnableJob extends ClaimedJob {
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}

/**
 * CR-020 C3 (RULE-119, RULE-132, EC-209): work that an account without activation or with an ended plan must not do. These
 * jobs stay queued and go on when the account can act again. Everything else (messages to people, sign-in work, exports,
 * deletion, clean-up) runs in every state.
 */
export const HELD_JOB_KINDS = [
  'chat.run_thread',
  'document.extract',
  'document.replace',
  'document.copy_object',
  'kb.from_document',
  'kb.chat_check',
  'memory.learn',
  'reminder.fire',
  'meeting.idle_check',
  'meeting.split',
  'meeting.transcribe_chunk',
  'meeting.finalize',
  'report.daily',
  'scheduled_task.run',
  'telegram.kb_question',
] as const;

const CLAIM_RETURNING = 'returning j.id, j.account_id, j.user_id, j.kind, j.lock_token';

/**
 * Claims due jobs: queued with `run_at` reached, or running with an expired lock (crash or timeout), on
 * active accounts only (RULE-062; the delete-everything job itself runs while the account is `deleting`). Each claim gets a fresh lock token and counts as one attempt.
 */
export async function claimDue(db: Db, now: Date, limit: number, lockMs: number): Promise<ClaimedJob[]> {
  return db.query<ClaimedJob>(
    `update ops.job j
     set status = 'running', lock_token = gen_random_uuid(), attempts = j.attempts + 1,
         locked_until = $1::timestamptz + make_interval(secs => $3::double precision / 1000), updated_at = $1
     where j.id in (
       select q.id from ops.job q
       left join public.account a on a.id = q.account_id
       where (q.account_id is null or a.status = 'active' or q.kind = 'privacy.delete_everything')
         and (q.account_id is null or q.kind <> all ($4::text[]) or app.account_writable(q.account_id))
         and ((q.status = 'queued' and q.run_at <= $1) or (q.status = 'running' and q.locked_until < $1))
         and q.attempts < q.max_attempts
       order by q.run_at
       limit $2
       for update of q skip locked)
     ${CLAIM_RETURNING}`,
    [now, limit, lockMs, HELD_JOB_KINDS],
  );
}

/** Claims one queued job now (started right after the request that created it). */
export async function claimOne(
  db: Db,
  id: string,
  now: Date,
  lockMs: number,
): Promise<ClaimedJob | undefined> {
  const [row] = await db.query<ClaimedJob>(
    `update ops.job j
     set status = 'running', lock_token = gen_random_uuid(), attempts = j.attempts + 1,
         locked_until = $2::timestamptz + make_interval(secs => $3::double precision / 1000), updated_at = $2
     where j.id = $1 and j.status = 'queued' and j.run_at <= $2 and j.attempts < j.max_attempts
       and (j.account_id is null or exists (
         select 1 from public.account a where a.id = j.account_id
           and (a.status = 'active' or j.kind = 'privacy.delete_everything')
           and (j.kind <> all ($4::text[]) or app.account_writable(a.id))))
     ${CLAIM_RETURNING}`,
    [id, now, lockMs, HELD_JOB_KINDS],
  );
  return row;
}

/** Jobs whose lock expired after their last allowed attempt: dead (the owner is alerted). */
export async function deadExpired(db: Db, now: Date): Promise<ClaimedJob[]> {
  return db.query<ClaimedJob>(
    `update ops.job j set status = 'dead', last_error_code = 'LOCK_EXPIRED', lock_token = null,
       locked_until = null, updated_at = $1
     where j.status = 'running' and j.locked_until < $1 and j.attempts >= j.max_attempts
     returning j.id, j.account_id, j.user_id, j.kind, '' as lock_token`,
    [now],
  );
}

/** The job if this lock token still holds it (idempotent runs: a re-claimed job has a new token). */
export async function loadClaimed(db: Db, id: string, lockToken: string): Promise<RunnableJob | undefined> {
  const [row] = await db.query<RunnableJob>(
    `select id, account_id, user_id, kind, lock_token, payload, attempts, max_attempts from ops.job
     where id = $1 and status = 'running' and lock_token = $2`,
    [id, lockToken],
  );
  return row;
}

export async function exists(db: Db, id: string): Promise<boolean> {
  return (await db.query(`select 1 from ops.job where id = $1`, [id])).length > 0;
}

export async function finish(
  db: Db,
  id: string,
  lockToken: string,
  status: 'succeeded' | 'failed' | 'dead' | 'cancelled',
  code: string | null,
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update ops.job set status = $3, last_error_code = $4, lock_token = null, locked_until = null, updated_at = $5
     where id = $1 and lock_token = $2 returning id`,
    [id, lockToken, status, code, now],
  );
  return rows.length > 0;
}

export async function reschedule(
  db: Db,
  id: string,
  lockToken: string,
  runAt: Date,
  code: string,
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update ops.job set status = 'queued', run_at = $3, last_error_code = $4, lock_token = null,
       locked_until = null, updated_at = $5
     where id = $1 and lock_token = $2 returning id`,
    [id, lockToken, runAt, code, now],
  );
  return rows.length > 0;
}

/**
 * Recurring work, created by the tick (idempotent by dedupe key): the nightly retention job per account at
 * 03:00 in the owner's time zone (one per local day), and the hourly job (one per UTC hour).
 */
export async function ensureRecurring(db: Db, now: Date): Promise<void> {
  await db.query(
    `insert into ops.job (account_id, user_id, kind, payload, run_at, dedupe_key, max_attempts, created_at, updated_at)
     select a.id, app.account_owner(a.id), 'maintenance.nightly', '{}'::jsonb,
            ((($1::timestamptz at time zone s.time_zone)::date + time '03:00') at time zone s.time_zone),
            'nightly:' || a.id || ':' || to_char(($1::timestamptz at time zone s.time_zone)::date, 'YYYY-MM-DD'),
            3, $1, $1
     from public.account a join public.owner_settings s on s.account_id = a.id
     where a.status = 'active' and app.account_owner(a.id) is not null
     union all
     select a.id, app.account_owner(a.id), 'maintenance.hourly', '{}'::jsonb, $1,
            'hourly:' || a.id || ':' || to_char($1::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24'), 3, $1, $1
     from public.account a where a.status = 'active' and app.account_owner(a.id) is not null
     union all
     -- CR-020 C2b: the other members' own items, which only their own run can see.
     select m.account_id, m.user_id, 'maintenance.nightly', '{}'::jsonb,
            ((($1::timestamptz at time zone s.time_zone)::date + time '03:00') at time zone s.time_zone),
            'nightly:' || m.account_id || ':' || m.user_id || ':'
              || to_char(($1::timestamptz at time zone s.time_zone)::date, 'YYYY-MM-DD'),
            3, $1, $1
     from public.membership m join public.account a on a.id = m.account_id and a.status = 'active'
     join public.owner_settings s on s.account_id = m.account_id
     where m.state = 'active' and m.role <> 'owner'
     union all
     select m.account_id, m.user_id, 'maintenance.hourly', '{}'::jsonb, $1,
            'hourly:' || m.account_id || ':' || m.user_id || ':'
              || to_char($1::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24'), 3, $1, $1
     from public.membership m join public.account a on a.id = m.account_id and a.status = 'active'
     where m.state = 'active' and m.role <> 'owner'
     on conflict do nothing`,
    [now],
  );
}

/**
 * Safety net for chat (TD-016): a thread with a queued turn and no runner (or a runner that died) gets a
 * `chat.run_thread` job — once per turn.
 */
export async function sweepChatQueues(db: Db, now: Date, staleSeconds: number): Promise<number> {
  const rows = await db.query(
    `insert into ops.job (account_id, user_id, kind, payload, run_at, dedupe_key, created_at, updated_at)
     select t.account_id, t.owner_user_id, 'chat.run_thread', jsonb_build_object('threadId', t.thread_id), $1,
            'chat-sweep:' || t.id, $1, $1
     from public.chat_turn t
     where (t.status = 'queued' and t.created_at < now() - interval '30 seconds'
            or t.status in ('running', 'stopping') and t.updated_at < now() - make_interval(secs => $2))
       and not exists (select 1 from ops.job j
                       where j.kind = 'chat.run_thread' and j.status in ('queued', 'running')
                         and j.payload ->> 'threadId' = t.thread_id::text)
     on conflict do nothing
     returning id`,
    [now, staleSeconds],
  );
  return rows.length;
}

/** CR-020 C1: the account owner, for a job row without a user (queued before M3 for an account still present). */
export async function accountOwner(db: Db, accountId: string): Promise<string | null> {
  const [row] = await db.query<{ user_id: string | null }>(`select app.account_owner($1) as user_id`, [
    accountId,
  ]);
  return row?.user_id ?? null;
}
