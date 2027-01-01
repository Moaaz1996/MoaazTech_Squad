import type { Db } from '@/lib/db/types';
import { one, toNumber } from '@/lib/db/types';

/** SQL of the scheduler (FR-028..FR-031): tracking tasks, runs, reported items. */

export type TaskStatus = 'active' | 'paused';
export type RunStatus = 'pending' | 'running' | 'succeeded' | 'retrying' | 'failed' | 'skipped';
export type Channel = 'in_app' | 'email' | 'telegram' | 'teams';

export interface TaskRow {
  id: string;
  account_id: string;
  agent_id: string;
  topic: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  local_time: string;
  weekdays: number[];
  month_day: number | null;
  channels: Channel[];
  status: TaskStatus;
  paused_reason: 'owner' | 'agent_disabled' | null;
  next_run_at: Date | null;
  created_at: Date;
}

export interface RunRow {
  id: string;
  scheduled_task_id: string;
  local_date: string;
  scheduled_for: Date;
  attempt: number;
  status: RunStatus;
  error_code: string | null;
  new_items: number | null;
  finished_at: Date | null;
  created_at: Date;
}

const TASK_COLUMNS = `t.id, t.account_id, t.agent_id, t.topic, t.frequency, to_char(t.local_time, 'HH24:MI') as local_time,
  t.weekdays, t.month_day, t.channels, t.status, t.paused_reason, t.next_run_at, t.created_at`;
const RUN_COLUMNS = `r.id, r.scheduled_task_id, to_char(r.local_date, 'YYYY-MM-DD') as local_date, r.scheduled_for,
  r.attempt, r.status, r.error_code, r.new_items, r.finished_at, r.created_at`;

function task(row: TaskRow): TaskRow {
  return {
    ...row,
    weekdays: row.weekdays.map(Number),
    month_day: row.month_day === null ? null : Number(row.month_day),
  };
}

export interface TaskValues {
  agentId: string;
  topic: string;
  frequency: TaskRow['frequency'];
  localTime: string;
  weekdays: number[];
  monthDay: number | null;
  channels: Channel[];
  status: TaskStatus;
  pausedReason: TaskRow['paused_reason'];
  nextRunAt: Date | null;
}

export async function insertTask(db: Db, accountId: string, v: TaskValues, now: Date): Promise<TaskRow> {
  const rows = await db.query<TaskRow>(
    `insert into public.scheduled_task as t (account_id, agent_id, topic, frequency, local_time, weekdays, month_day,
       channels, status, paused_reason, next_run_at, created_at, updated_at)
     values ($1, $2, $3, $4, $5::time, $6::smallint[], $7, $8::text[], $9, $10, $11, $12, $12)
     returning ${TASK_COLUMNS}`,
    [
      accountId,
      v.agentId,
      v.topic,
      v.frequency,
      v.localTime,
      v.weekdays,
      v.monthDay,
      v.channels,
      v.status,
      v.pausedReason,
      v.nextRunAt,
      now,
    ],
  );
  return task(one(rows));
}

export async function updateTask(
  db: Db,
  accountId: string,
  id: string,
  v: TaskValues,
  now: Date,
): Promise<TaskRow> {
  const rows = await db.query<TaskRow>(
    `update public.scheduled_task as t set topic = $3, frequency = $4, local_time = $5::time, weekdays = $6::smallint[],
       month_day = $7, channels = $8::text[], status = $9, paused_reason = $10, next_run_at = $11, updated_at = $12
     where t.account_id = $1 and t.id = $2
     returning ${TASK_COLUMNS}`,
    [
      accountId,
      id,
      v.topic,
      v.frequency,
      v.localTime,
      v.weekdays,
      v.monthDay,
      v.channels,
      v.status,
      v.pausedReason,
      v.nextRunAt,
      now,
    ],
  );
  return task(one(rows));
}

export async function findTask(db: Db, accountId: string, id: string): Promise<TaskRow | undefined> {
  const [row] = await db.query<TaskRow>(
    `select ${TASK_COLUMNS} from public.scheduled_task t where t.account_id = $1 and t.id = $2 and t.status <> 'deleted'`,
    [accountId, id],
  );
  return row ? task(row) : undefined;
}

export async function listTasks(db: Db, accountId: string): Promise<TaskRow[]> {
  const rows = await db.query<TaskRow>(
    `select ${TASK_COLUMNS} from public.scheduled_task t
     where t.account_id = $1 and t.status <> 'deleted' order by t.created_at, t.id`,
    [accountId],
  );
  return rows.map(task);
}

export async function deleteTask(db: Db, accountId: string, id: string): Promise<boolean> {
  const rows = await db.query(
    `delete from public.scheduled_task where account_id = $1 and id = $2 returning id`,
    [accountId, id],
  );
  return rows.length > 0;
}

/** RULE-026, RULE-139: the plan of a personal account or its own override; in an organization the place of the person. */
export async function activeLimit(db: Db): Promise<number> {
  const [row] = await db.query<{ n: number }>(`select app.current_active_task_limit() as n`);
  return row?.n ?? 0;
}

/** RULE-157: all tasks of the team are used, also when this person's own part has room. */
export async function teamTasksUsed(db: Db): Promise<boolean> {
  const [row] = await db.query<{ used: boolean }>(`select app.current_team_tasks_used() as used`);
  return row?.used ?? false;
}

export async function countActive(db: Db, accountId: string, exceptId: string | null): Promise<number> {
  const [row] = await db.query<{ n: number | string }>(
    `select count(*) as n from public.scheduled_task
     where account_id = $1 and status = 'active' and ($2::uuid is null or id <> $2)`,
    [accountId, exceptId],
  );
  return toNumber(row?.n ?? 0);
}

/** Queued runs of a task are cancelled (pause, edit, delete: API-065/066). */
export async function cancelQueuedRuns(db: Db, accountId: string, taskId: string, now: Date): Promise<void> {
  await db.query(
    `update ops.job set status = 'cancelled', updated_at = $3
     where account_id = $1 and status = 'queued' and kind = 'scheduled_task.run' and payload ->> 'taskId' = $2::text`,
    [accountId, taskId, now],
  );
}

export async function agentState(
  db: Db,
  accountId: string,
  agentId: string,
): Promise<{ enabled: boolean } | undefined> {
  const [row] = await db.query<{ enabled: boolean }>(
    `select enabled and app.agent_available(id) as enabled from public.agent where account_id = $1 and id = $2`,
    [accountId, agentId],
  );
  return row;
}

export async function ownerSettings(
  db: Db,
  accountId: string,
): Promise<{ zone: string; language: 'ar' | 'en' }> {
  const [row] = await db.query<{ time_zone: string; report_language: 'ar' | 'en' }>(
    `select coalesce((select app.current_time_zone()), time_zone) as time_zone, report_language
     from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return { zone: row?.time_zone ?? 'Asia/Riyadh', language: row?.report_language ?? 'ar' };
}

export async function activeTasks(db: Db, accountId: string): Promise<TaskRow[]> {
  const rows = await db.query<TaskRow>(
    `select ${TASK_COLUMNS} from public.scheduled_task t where t.account_id = $1 and t.status = 'active'`,
    [accountId],
  );
  return rows.map(task);
}

export async function setNextRun(db: Db, id: string, nextRunAt: Date | null, now: Date): Promise<void> {
  await db.query(`update public.scheduled_task set next_run_at = $2, updated_at = $3 where id = $1`, [
    id,
    nextRunAt,
    now,
  ]);
}

export interface DueTask extends TaskRow {
  time_zone: string;
}

/** Active tasks whose next run has come, on active accounts (RULE-062). */
export async function dueTasks(db: Db, now: Date, limit: number): Promise<DueTask[]> {
  const rows = await db.query<DueTask>(
    `select ${TASK_COLUMNS}, coalesce((select app.current_time_zone()), s.time_zone) as time_zone from public.scheduled_task t
     join public.account a on a.id = t.account_id and a.status = 'active'
     join public.owner_settings s on s.account_id = t.account_id
     where t.status = 'active' and t.next_run_at <= $1
     order by t.next_run_at limit $2`,
    [now, limit],
  );
  return rows.map((r) => ({ ...task(r), time_zone: r.time_zone }));
}

// --- Runs ----------------------------------------------------------------------------------------------------

/** A run that was missed by more than 24 hours: recorded as skipped (RULE-028), never run. */
export async function insertSkippedRun(
  db: Db,
  a: { accountId: string; taskId: string; localDate: string; scheduledFor: Date; code: string; now: Date },
): Promise<void> {
  await db.query(
    `insert into public.task_run (account_id, scheduled_task_id, local_date, scheduled_for, status, error_code,
       new_items, finished_at, created_at, updated_at)
     values ($1, $2, $3::date, $4, 'skipped', $5, 0, $6, $6, $6)
     on conflict (scheduled_task_id, local_date) do nothing`,
    [a.accountId, a.taskId, a.localDate, a.scheduledFor, a.code, a.now],
  );
}

/**
 * Starts (or resumes, for a retry) the run of a task for a local date. Returns null when that date's run has
 * already ended (RULE-026: once per day; idempotent job runs).
 */
export async function startRun(
  db: Db,
  a: { accountId: string; taskId: string; localDate: string; scheduledFor: Date; attempt: number; now: Date },
): Promise<RunRow | null> {
  const [row] = await db.query<RunRow>(
    `insert into public.task_run as r (account_id, scheduled_task_id, local_date, scheduled_for, attempt, status,
       created_at, updated_at)
     values ($1, $2, $3::date, $4, $5, 'running', $6, $6)
     on conflict (scheduled_task_id, local_date) do update set status = 'running', attempt = excluded.attempt,
       updated_at = excluded.updated_at
     where r.status in ('pending', 'running', 'retrying')
     returning ${RUN_COLUMNS}`,
    [a.accountId, a.taskId, a.localDate, a.scheduledFor, Math.min(Math.max(a.attempt, 1), 4), a.now],
  );
  return row ?? null;
}

export async function markRetrying(db: Db, id: string, code: string, now: Date): Promise<void> {
  await db.query(
    `update public.task_run set status = 'retrying', error_code = $2, updated_at = $3 where id = $1`,
    [id, code, now],
  );
}

export async function finishRun(
  db: Db,
  a: {
    id: string;
    status: 'succeeded' | 'failed' | 'skipped';
    code: string | null;
    newItems: number;
    report: string | null;
    notificationId: string | null;
    now: Date;
  },
): Promise<void> {
  await db.query(
    `update public.task_run set status = $2, error_code = $3, new_items = $4, report = $5, notification_id = $6,
       finished_at = $7, updated_at = $7
     where id = $1`,
    [a.id, a.status, a.code, a.newItems, a.report, a.notificationId, a.now],
  );
}

export async function lastRuns(db: Db, accountId: string, taskIds: string[]): Promise<Map<string, RunRow>> {
  if (taskIds.length === 0) return new Map();
  const rows = await db.query<RunRow>(
    `select distinct on (r.scheduled_task_id) ${RUN_COLUMNS} from public.task_run r
     where r.account_id = $1 and r.scheduled_task_id = any($2::uuid[])
     order by r.scheduled_task_id, r.scheduled_for desc, r.created_at desc`,
    [accountId, taskIds],
  );
  return new Map(rows.map((r) => [r.scheduled_task_id, r]));
}

export async function runsPage(
  db: Db,
  a: {
    accountId: string;
    taskId: string;
    after: { at: string; id: string } | null;
    limit: number;
    offset: number;
  },
): Promise<RunRow[]> {
  return db.query<RunRow>(
    `select ${RUN_COLUMNS} from public.task_run r
     where r.account_id = $1 and r.scheduled_task_id = $2
       and ($3::timestamptz is null or (r.scheduled_for, r.id) < ($3::timestamptz, $4::uuid))
     order by r.scheduled_for desc, r.id desc limit $5 offset $6`,
    [a.accountId, a.taskId, a.after?.at ?? null, a.after?.id ?? null, a.limit, a.offset],
  );
}

export async function countRuns(db: Db, accountId: string, taskId: string): Promise<number> {
  const [row] = await db.query<{ n: number }>(
    `select count(*)::int as n from public.task_run where account_id = $1 and scheduled_task_id = $2`,
    [accountId, taskId],
  );
  return row?.n ?? 0;
}

/** The scheduled time of the task's last successful run (for "No new items since <date>"). */
export async function lastSuccess(db: Db, taskId: string, beforeId: string): Promise<Date | null> {
  const [row] = await db.query<{ scheduled_for: Date }>(
    `select scheduled_for from public.task_run
     where scheduled_task_id = $1 and status = 'succeeded' and id <> $2
     order by scheduled_for desc limit 1`,
    [taskId, beforeId],
  );
  return row ? new Date(row.scheduled_for) : null;
}

// --- Reported items (RULE-029) ---------------------------------------------------------------------------------

export async function seenKeys(db: Db, taskId: string, keys: string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const rows = await db.query<{ item_key: string }>(
    `select item_key from public.reported_item where scheduled_task_id = $1 and item_key = any($2::text[])`,
    [taskId, keys],
  );
  return new Set(rows.map((r) => r.item_key));
}

export async function insertKeys(
  db: Db,
  accountId: string,
  taskId: string,
  keys: string[],
  now: Date,
): Promise<void> {
  if (keys.length === 0) return;
  await db.query(
    `insert into public.reported_item (account_id, scheduled_task_id, item_key, first_reported_at)
     select $1, $2, k, $4 from unnest($3::text[]) as k
     on conflict do nothing`,
    [accountId, taskId, keys, now],
  );
}

// --- Daily report source (RULE-022) ----------------------------------------------------------------------------

export interface FinishedRun {
  id: string;
  topic: string;
  status: RunStatus;
  error_code: string | null;
  new_items: number | null;
  finished_at: Date;
}

/** Runs that ended in a period, with their task topic (scheduled results in the daily report). */
export async function finishedRuns(db: Db, accountId: string, from: Date, to: Date): Promise<FinishedRun[]> {
  return db.query<FinishedRun>(
    `select r.id, t.topic, r.status, r.error_code, r.new_items, r.finished_at
     from public.task_run r join public.scheduled_task t on t.id = r.scheduled_task_id
     where r.account_id = $1 and r.finished_at > $2 and r.finished_at <= $3
     order by r.finished_at, r.id`,
    [accountId, from, to],
  );
}
