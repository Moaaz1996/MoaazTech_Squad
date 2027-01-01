import type { Db } from '@/lib/db/types';
import type { AppProviderId } from '@/modules/apps';

/** SQL of `public.calendar_link` (RULE-190): the event that belongs to a task or reminder. The row rules allow only the person's own. */
const MINE = `l.account_id = $1 and l.owner_user_id = (select app.current_user_id())`;

export type EntryKind = 'task' | 'reminder';
export interface EntryRef {
  kind: EntryKind;
  id: string;
}
export type LinkState = 'pending' | 'ok' | 'ask';

/** A link together with its entry as it is now. */
export interface LinkRow {
  id: string;
  connection_id: string;
  provider: AppProviderId;
  address: string;
  kind: EntryKind;
  entry_id: string;
  event_id: string | null;
  event_version: string | null;
  state: LinkState;
  unlink: boolean;
  changed_at: Date;
  title: string;
  /** The time of the entry itself; snoozing does not move the event (RULE-190). */
  at: Date | null;
  done: boolean;
  /** In the Trash or cancelled. */
  gone: boolean;
}

const LINK = `select l.id, l.connection_id, c.provider, c.address, case when l.task_id is null then 'reminder' else 'task' end as kind,
    coalesce(l.task_id, l.reminder_id) as entry_id, l.event_id, l.event_version, l.state, l.unlink, l.changed_at,
    coalesce(t.title, r.text) as title, coalesce(t.due_at, r.due_at) as at,
    coalesce(t.status, r.status) = 'done' as done, t.trashed_at is not null or coalesce(r.status = 'cancelled', false) as gone
  from public.calendar_link l
  join public.app_connection c on c.id = l.connection_id and c.account_id = l.account_id
  left join public.task t on t.id = l.task_id and t.account_id = l.account_id
  left join public.reminder r on r.id = l.reminder_id and r.account_id = l.account_id
  where ${MINE}`;
const column = (kind: EntryKind) => (kind === 'task' ? 'task_id' : 'reminder_id');

export async function linkOf(db: Db, accountId: string, ref: EntryRef): Promise<LinkRow | undefined> {
  const [row] = await db.query<LinkRow>(`${LINK} and l.${column(ref.kind)} = $2`, [accountId, ref.id]);
  return row;
}
export async function linkById(db: Db, accountId: string, id: string): Promise<LinkRow | undefined> {
  const [row] = await db.query<LinkRow>(`${LINK} and l.id = $2`, [accountId, id]);
  return row;
}
export async function links(db: Db, accountId: string, connectionId?: string): Promise<LinkRow[]> {
  return db.query<LinkRow>(
    `${LINK} and ($2::uuid is null or l.connection_id = $2) order by at, l.id limit 500`,
    [accountId, connectionId ?? null],
  );
}

export async function insertLink(
  db: Db,
  accountId: string,
  ref: EntryRef,
  connectionId: string,
  now: Date,
): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.calendar_link (account_id, connection_id, ${column(ref.kind)}, changed_at, created_at)
     values ($1, $2, $3, $4, $4) on conflict do nothing returning id`,
    [accountId, connectionId, ref.id, now],
  );
  return row?.id ?? null;
}

/** Our entry changed: its event has to follow. */
export async function markChanged(
  db: Db,
  accountId: string,
  ref: EntryRef,
  now: Date,
  unlink = false,
): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    `update public.calendar_link l set state = 'pending', changed_at = $3, unlink = l.unlink or $4
     where ${MINE} and l.${column(ref.kind)} = $2 returning l.id`,
    [accountId, ref.id, now, unlink],
  );
  return row?.id ?? null;
}

/** One request at a time works on an event, so that it is not made twice. */
export async function claimLink(
  db: Db,
  accountId: string,
  id: string,
  now: Date,
  until: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update public.calendar_link l set busy_until = $4
     where ${MINE} and l.id = $2 and (l.busy_until is null or l.busy_until <= $3) returning l.id`,
    [accountId, id, now, until],
  );
  return rows.length > 0;
}
export async function releaseLink(db: Db, accountId: string, id: string): Promise<void> {
  await db.query(`update public.calendar_link l set busy_until = null where ${MINE} and l.id = $2`, [
    accountId,
    id,
  ]);
}

/** What the provider has now. False: the entry was changed again meanwhile; the event is known, but the change is still to send. */
export async function saveLink(
  db: Db,
  accountId: string,
  link: Pick<LinkRow, 'id' | 'changed_at'>,
  event: { id: string | null; version: string | null },
  state: LinkState = 'ok',
): Promise<boolean> {
  const [row] = await db.query<{ same: boolean }>(
    `update public.calendar_link l set event_id = $3, event_version = $4,
            state = case when l.changed_at = $5 then $6 else 'pending' end
     where ${MINE} and l.id = $2 returning l.changed_at = $5 as same`,
    [accountId, link.id, event.id, event.version?.slice(0, 500) ?? null, link.changed_at, state],
  );
  return row?.same ?? true;
}
export async function setLinkState(db: Db, accountId: string, id: string, state: LinkState): Promise<void> {
  await db.query(`update public.calendar_link l set state = $3 where ${MINE} and l.id = $2`, [
    accountId,
    id,
    state,
  ]);
}
export async function removeLink(db: Db, accountId: string, id: string): Promise<void> {
  await db.query(`delete from public.calendar_link l where ${MINE} and l.id = $2`, [accountId, id]);
}

export async function saveLooked(db: Db, accountId: string, connectionId: string, now: Date): Promise<void> {
  await db.query(`update public.app_connection l set looked_at = $3 where ${MINE} and l.id = $2`, [
    accountId,
    connectionId,
    now,
  ]);
}
export async function lookedAt(db: Db, accountId: string): Promise<Map<string, Date | null>> {
  const rows = await db.query<{ id: string; looked_at: Date | null }>(
    `select l.id, l.looked_at from public.app_connection l where ${MINE}`,
    [accountId],
  );
  return new Map(rows.map((r) => [r.id, r.looked_at]));
}
export async function lookMinutes(db: Db, provider: AppProviderId): Promise<number> {
  const [row] = await db.query<{ n: number | null }>(`select app.calendar_look_minutes($1) as n`, [provider]);
  return row?.n ?? 30;
}
