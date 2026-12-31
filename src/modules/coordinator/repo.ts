import type { Db } from '@/lib/db/types';

/** SQL for reminders, tasks and notes (parameterised; every statement is scoped to the account). */
export type ReminderStatus = 'scheduled' | 'delivered' | 'done' | 'cancelled';
export type Channel = 'in_app' | 'email' | 'telegram' | 'teams';

export interface ReminderRow {
  id: string;
  account_id: string;
  text: string;
  due_at: Date;
  time_zone: string;
  advance_notices: number[];
  channels: Channel[];
  status: ReminderStatus;
  snoozed_until: Date | null;
  resent: boolean;
  created_via: 'web' | 'telegram' | 'teams' | 'chat';
  last_fired_at: Date | null;
  created_at: Date;
}

const REMINDER_COLUMNS = `id, account_id, text, due_at, time_zone, advance_notices, channels, status, snoozed_until,
  resent, created_via, last_fired_at, created_at`;

export async function insertReminder(
  db: Db,
  r: {
    accountId: string;
    text: string;
    dueAt: Date;
    timeZone: string;
    advanceNotices: number[];
    channels: Channel[];
    createdVia: 'web' | 'chat' | 'telegram' | 'teams';
    sourceMessageId: string | null;
    now: Date;
  },
): Promise<ReminderRow> {
  const [row] = await db.query<ReminderRow>(
    `insert into public.reminder (account_id, text, due_at, time_zone, advance_notices, channels, created_via,
       source_message_id, created_at, updated_at)
     values ($1, $2, $3, $4, $5::int[], $6::text[], $7, $8, $9, $9)
     returning ${REMINDER_COLUMNS}`,
    [
      r.accountId,
      r.text,
      r.dueAt,
      r.timeZone,
      r.advanceNotices,
      r.channels,
      r.createdVia,
      r.sourceMessageId,
      r.now,
    ],
  );
  return row as ReminderRow;
}

export async function findReminder(db: Db, accountId: string, id: string): Promise<ReminderRow | undefined> {
  const [row] = await db.query<ReminderRow>(
    `select ${REMINDER_COLUMNS} from public.reminder where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function listReminders(
  db: Db,
  q: { accountId: string; status?: ReminderStatus; offset: number; limit: number },
): Promise<ReminderRow[]> {
  return db.query<ReminderRow>(
    `select ${REMINDER_COLUMNS} from public.reminder
     where account_id = $1 and ($2::text is null or status = $2)
     order by coalesce(snoozed_until, due_at), id
     offset $3 limit $4`,
    [q.accountId, q.status ?? null, q.offset, q.limit],
  );
}

export async function updateReminder(
  db: Db,
  accountId: string,
  id: string,
  set: Partial<{
    text: string;
    dueAt: Date;
    advanceNotices: number[];
    channels: Channel[];
    status: ReminderStatus;
    snoozedUntil: Date | null;
    resent: boolean;
    lastFiredAt: Date;
  }>,
  now: Date,
): Promise<ReminderRow | undefined> {
  const [row] = await db.query<ReminderRow>(
    `update public.reminder set
       text = coalesce($3, text),
       due_at = coalesce($4, due_at),
       advance_notices = coalesce($5::int[], advance_notices),
       channels = coalesce($6::text[], channels),
       status = coalesce($7, status),
       snoozed_until = case when $8::boolean then $9::timestamptz else snoozed_until end,
       resent = coalesce($10, resent),
       last_fired_at = coalesce($11, last_fired_at),
       updated_at = $12
     where account_id = $1 and id = $2
     returning ${REMINDER_COLUMNS}`,
    [
      accountId,
      id,
      set.text ?? null,
      set.dueAt ?? null,
      set.advanceNotices ?? null,
      set.channels ?? null,
      set.status ?? null,
      set.snoozedUntil !== undefined,
      set.snoozedUntil ?? null,
      set.resent ?? null,
      set.lastFiredAt ?? null,
      now,
    ],
  );
  return row;
}

/** Moves a reminder from `from` to `to` only when it is still in that state for the same due time. */
export async function transitionReminder(
  db: Db,
  accountId: string,
  id: string,
  args: { from: ReminderStatus; dueAt: Date; to: ReminderStatus; resent?: boolean; firedAt: Date },
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `update public.reminder set status = $4, resent = coalesce($6, resent), last_fired_at = $5, updated_at = $5
     where account_id = $1 and id = $2 and status = $3 and coalesce(snoozed_until, due_at) = $7
       and ($6::boolean is null or not resent)
     returning id`,
    [accountId, id, args.from, args.to, args.firedAt, args.resent ?? null, args.dueAt],
  );
  return rows.length > 0;
}

/** Queued fire jobs of a reminder are cancelled when it is edited, snoozed, done or cancelled. */
export async function cancelReminderJobs(db: Db, accountId: string, id: string, now: Date): Promise<void> {
  await db.query(
    `update ops.job set status = 'cancelled', updated_at = $3
     where account_id = $1 and kind = 'reminder.fire' and status = 'queued' and payload->>'reminderId' = $2`,
    [accountId, id, now],
  );
}

/** External channels the owner chose for reminders (RULE-038), used when a reminder names none. */
export async function reminderChannels(db: Db, accountId: string): Promise<Channel[]> {
  const rows = await db.query<{ channel: Channel }>(
    `select channel from public.notification_preference
     where account_id = $1 and type = 'reminder' and channel <> 'in_app' and enabled order by channel`,
    [accountId],
  );
  return rows.map((r) => r.channel);
}

export async function ownerZone(db: Db, accountId: string): Promise<{ zone: string; language: 'ar' | 'en' }> {
  const [row] = await db.query<{ time_zone: string; ui_language: 'ar' | 'en' }>(
    `select coalesce((select app.current_time_zone()), time_zone) as time_zone, coalesce((select app.current_ui_language()), ui_language) as ui_language
     from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return { zone: row?.time_zone ?? 'Asia/Riyadh', language: row?.ui_language ?? 'ar' };
}

/** Reminders whose (snoozed) due time falls in [start, end), for the agenda. */
export async function remindersBetween(
  db: Db,
  accountId: string,
  start: Date,
  end: Date,
): Promise<ReminderRow[]> {
  return db.query<ReminderRow>(
    `select ${REMINDER_COLUMNS} from public.reminder
     where account_id = $1 and status in ('scheduled', 'delivered')
       and coalesce(snoozed_until, due_at) >= $2 and coalesce(snoozed_until, due_at) < $3
     order by coalesce(snoozed_until, due_at), id`,
    [accountId, start, end],
  );
}

// ---------------------------------------------------------------------------------------------------
// Tasks (RULE-037)
// ---------------------------------------------------------------------------------------------------
export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'done';

export interface TaskRow {
  id: string;
  title: string;
  assignee: string | null;
  due_at: Date | null;
  priority: TaskPriority;
  status: TaskStatus;
  source_meeting_id: string | null;
  trashed_at: Date | null;
  purge_at: Date | null;
  created_at: Date;
}

const TASK_COLUMNS = `id, title, assignee, due_at, priority, status, source_meeting_id, trashed_at, purge_at, created_at`;

export async function insertTask(
  db: Db,
  t: {
    accountId: string;
    title: string;
    assignee: string | null;
    dueAt: Date | null;
    priority: TaskPriority;
    status: TaskStatus;
    sourceMeetingId: string | null;
    now: Date;
  },
): Promise<TaskRow> {
  const [row] = await db.query<TaskRow>(
    `insert into public.task (account_id, title, due_at, priority, status, source_meeting_id, assignee, created_at,
       updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $8) returning ${TASK_COLUMNS}`,
    [t.accountId, t.title, t.dueAt, t.priority, t.status, t.sourceMeetingId, t.assignee, t.now],
  );
  return row as TaskRow;
}

export async function findTask(db: Db, accountId: string, id: string): Promise<TaskRow | undefined> {
  const [row] = await db.query<TaskRow>(
    `select ${TASK_COLUMNS} from public.task where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function listTasks(
  db: Db,
  q: { accountId: string; status?: TaskStatus; overdue?: boolean; now: Date; offset: number; limit: number },
): Promise<TaskRow[]> {
  return db.query<TaskRow>(
    `select ${TASK_COLUMNS} from public.task
     where account_id = $1 and trashed_at is null and ($2::text is null or status = $2)
       and ($3::boolean is null
            or $3 = (due_at is not null and due_at < $4 and status <> 'done'))
     order by (status = 'done'), due_at nulls last, created_at desc, id
     offset $5 limit $6`,
    [q.accountId, q.status ?? null, q.overdue ?? null, q.now, q.offset, q.limit],
  );
}

export async function updateTask(
  db: Db,
  accountId: string,
  id: string,
  set: {
    title?: string;
    assignee?: string | null;
    dueAt?: Date | null;
    priority?: TaskPriority;
    status?: TaskStatus;
  },
  now: Date,
): Promise<TaskRow | undefined> {
  const [row] = await db.query<TaskRow>(
    `update public.task set
       title = coalesce($3, title),
       due_at = case when $4::boolean then $5::timestamptz else due_at end,
       priority = coalesce($6, priority),
       status = coalesce($7, status),
       assignee = case when $9::boolean then $10::text else assignee end,
       updated_at = $8
     where account_id = $1 and id = $2 and trashed_at is null
     returning ${TASK_COLUMNS}`,
    [
      accountId,
      id,
      set.title ?? null,
      set.dueAt !== undefined,
      set.dueAt ?? null,
      set.priority ?? null,
      set.status ?? null,
      now,
      set.assignee !== undefined,
      set.assignee ?? null,
    ],
  );
  return row;
}

export async function setTaskTrashed(db: Db, accountId: string, id: string, at: Date | null): Promise<void> {
  await db.query(
    `update public.task set trashed_at = $3, updated_at = now() where account_id = $1 and id = $2`,
    [accountId, id, at],
  );
}

/** Tasks due in [start, end) and overdue open tasks, for the agenda. */
export async function agendaTasks(db: Db, accountId: string, start: Date, end: Date): Promise<TaskRow[]> {
  return db.query<TaskRow>(
    `select ${TASK_COLUMNS} from public.task
     where account_id = $1 and trashed_at is null and due_at is not null
       and ((due_at >= $2 and due_at < $3) or (due_at < $2 and status <> 'done'))
     order by due_at, id`,
    [accountId, start, end],
  );
}

// ---------------------------------------------------------------------------------------------------
// Notes (FR-032)
// ---------------------------------------------------------------------------------------------------
export interface NoteRow {
  id: string;
  body: string;
  created_via: 'web' | 'telegram' | 'teams' | 'voice' | 'chat';
  trashed_at: Date | null;
  purge_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

const NOTE_COLUMNS = `id, body, created_via, trashed_at, purge_at, created_at, updated_at`;

export async function insertNote(
  db: Db,
  n: { accountId: string; body: string; createdVia: NoteRow['created_via']; now: Date },
): Promise<NoteRow> {
  const [row] = await db.query<NoteRow>(
    `insert into public.note (account_id, body, created_via, created_at, updated_at)
     values ($1, $2, $3, $4, $4) returning ${NOTE_COLUMNS}`,
    [n.accountId, n.body, n.createdVia, n.now],
  );
  return row as NoteRow;
}

export async function findNote(db: Db, accountId: string, id: string): Promise<NoteRow | undefined> {
  const [row] = await db.query<NoteRow>(
    `select ${NOTE_COLUMNS} from public.note where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

/** Live notes, newest first; `q` matches words (Arabic, English, simple) or any part of the text. */
export async function listNotes(
  db: Db,
  q: { accountId: string; query?: string; after: { at: string; id: string } | null; limit: number },
): Promise<NoteRow[]> {
  const like = q.query ? `%${q.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return db.query<NoteRow>(
    `select ${NOTE_COLUMNS} from public.note
     where account_id = $1 and trashed_at is null
       and ($2::text is null
            or tsv @@ (plainto_tsquery('simple', $2) || plainto_tsquery('arabic', $2) || plainto_tsquery('english', $2))
            or body ilike $3)
       and ($4::timestamptz is null or (created_at, id) < ($4::timestamptz, $5::uuid))
     order by created_at desc, id desc limit $6`,
    [q.accountId, q.query ?? null, like, q.after?.at ?? null, q.after?.id ?? null, q.limit],
  );
}

export async function updateNote(
  db: Db,
  accountId: string,
  id: string,
  body: string,
  now: Date,
): Promise<NoteRow | undefined> {
  const [row] = await db.query<NoteRow>(
    `update public.note set body = $3, updated_at = $4 where account_id = $1 and id = $2 and trashed_at is null
     returning ${NOTE_COLUMNS}`,
    [accountId, id, body, now],
  );
  return row;
}

export async function setNoteTrashed(db: Db, accountId: string, id: string, at: Date | null): Promise<void> {
  await db.query(
    `update public.note set trashed_at = $3, updated_at = now() where account_id = $1 and id = $2`,
    [accountId, id, at],
  );
}

/** RULE-064: notes and tasks 30 days in the Trash are deleted for good. */
export async function purgeExpired(db: Db, accountId: string, now: Date): Promise<void> {
  await db.query(
    `delete from public.note where account_id = $1 and trashed_at is not null and purge_at <= $2`,
    [accountId, now],
  );
  await db.query(
    `delete from public.task where account_id = $1 and trashed_at is not null and purge_at <= $2`,
    [accountId, now],
  );
}

/** RULE-181: one note or task of the Trash, at once. False: it is not in the Trash. */
export async function deleteTrashed(
  db: Db,
  accountId: string,
  table: 'note' | 'task',
  id: string,
): Promise<boolean> {
  const rows = await db.query(
    `delete from public.${table} where account_id = $1 and id = $2 and trashed_at is not null returning id`,
    [accountId, id],
  );
  return rows.length > 0;
}

// ---------------------------------------------------------------------------------------------------
// Daily report (RULE-022, TC-112)
// ---------------------------------------------------------------------------------------------------

/** Open tasks: overdue (due passed, not done: RULE-037) and due in [start, end). */
export async function reportTasks(
  db: Db,
  accountId: string,
  now: Date,
  start: Date,
  end: Date,
): Promise<TaskRow[]> {
  return db.query<TaskRow>(
    `select ${TASK_COLUMNS} from public.task
     where account_id = $1 and trashed_at is null and due_at is not null and status <> 'done'
       and (due_at < $2 or (due_at >= $3 and due_at < $4))
     order by due_at, id limit 50`,
    [accountId, now, start, end],
  );
}

/** Reminders delivered and not marked done (they count as overdue in the daily report). */
export async function openReminders(db: Db, accountId: string): Promise<ReminderRow[]> {
  return db.query<ReminderRow>(
    `select ${REMINDER_COLUMNS} from public.reminder
     where account_id = $1 and status = 'delivered' order by coalesce(snoozed_until, due_at), id limit 50`,
    [accountId],
  );
}

/** Scheduled reminders whose zone differs from the owner's new zone (RULE-027, EC-027). */
export async function remindersInOtherZone(db: Db, accountId: string, zone: string): Promise<ReminderRow[]> {
  return db.query<ReminderRow>(
    `select ${REMINDER_COLUMNS} from public.reminder
     where account_id = $1 and status = 'scheduled' and time_zone <> $2`,
    [accountId, zone],
  );
}

export async function moveReminder(
  db: Db,
  accountId: string,
  id: string,
  dueAt: Date,
  zone: string,
  now: Date,
): Promise<ReminderRow | undefined> {
  const [row] = await db.query<ReminderRow>(
    `update public.reminder set due_at = $3, time_zone = $4, updated_at = $5
     where account_id = $1 and id = $2 and status = 'scheduled'
     returning ${REMINDER_COLUMNS}`,
    [accountId, id, dueAt, zone, now],
  );
  return row;
}
