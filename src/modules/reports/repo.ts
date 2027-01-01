import { toNumber, type Db } from '@/lib/db/types';

/** SQL of the daily report (FR-025, FR-027). */

export interface ReportRow {
  id: string;
  account_id: string;
  report_date: string;
  kind: 'scheduled' | 'on_demand';
  covers_from: Date;
  covers_to: Date;
  ai_used: boolean;
  content: string;
  language: 'ar' | 'en';
  status: 'generated' | 'sent' | 'partially_sent';
  notification_id: string | null;
  created_at: Date;
  /** Only in lists: suggestions of this report that still wait for the person. */
  waiting?: unknown;
}

const COLUMNS = `r.id, r.account_id, to_char(r.report_date, 'YYYY-MM-DD') as report_date, r.kind, r.covers_from,
  r.covers_to, r.ai_used, r.content, r.language, r.status, r.notification_id, r.created_at`;

export interface DueAccount {
  account_id: string;
  time_zone: string;
  report_time: string;
}

/** Active accounts with the daily report switched on (RULE-021, RULE-062). */
export async function reportAccounts(db: Db): Promise<DueAccount[]> {
  return db.query<DueAccount>(
    `select s.account_id, coalesce((select app.current_time_zone()), s.time_zone) as time_zone, to_char(s.daily_report_time, 'HH24:MI') as report_time
     from public.owner_settings s join public.account a on a.id = s.account_id and a.status = 'active'
     where s.daily_report_enabled`,
  );
}

export async function settings(
  db: Db,
  accountId: string,
): Promise<{ enabled: boolean; zone: string; language: 'ar' | 'en' } | undefined> {
  const [row] = await db.query<{
    daily_report_enabled: boolean;
    time_zone: string;
    report_language: 'ar' | 'en';
  }>(
    `select daily_report_enabled, coalesce((select app.current_time_zone()), time_zone) as time_zone, report_language from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return row
    ? { enabled: row.daily_report_enabled, zone: row.time_zone, language: row.report_language }
    : undefined;
}

export async function scheduledExists(db: Db, accountId: string, localDate: string): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.daily_report where account_id = $1 and kind = 'scheduled' and report_date = $2::date`,
    [accountId, localDate],
  );
  return rows.length > 0;
}

/** End of the last report's period, of either kind (TC-085: a scheduled report covers since an on-demand one). */
export async function lastCoversTo(db: Db, accountId: string): Promise<Date | null> {
  const [row] = await db.query<{ covers_to: Date | null }>(
    `select max(covers_to) as covers_to from public.daily_report where account_id = $1`,
    [accountId],
  );
  return row?.covers_to ? new Date(row.covers_to) : null;
}

/** Inserts a report; null when a scheduled report already exists for that date (RULE-021). */
export async function insertReport(
  db: Db,
  a: {
    accountId: string;
    reportDate: string;
    kind: ReportRow['kind'];
    coversFrom: Date;
    coversTo: Date;
    aiUsed: boolean;
    content: string;
    language: 'ar' | 'en';
    now: Date;
  },
): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.daily_report (account_id, report_date, kind, covers_from, covers_to, ai_used, content,
       language, created_at, updated_at)
     values ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $9)
     on conflict do nothing returning id`,
    [a.accountId, a.reportDate, a.kind, a.coversFrom, a.coversTo, a.aiUsed, a.content, a.language, a.now],
  );
  return row?.id ?? null;
}

export async function updateContent(db: Db, id: string, content: string, now: Date): Promise<void> {
  await db.query(`update public.daily_report set content = $2, updated_at = $3 where id = $1`, [
    id,
    content,
    now,
  ]);
}

export async function markSent(db: Db, id: string, notificationId: string | null, now: Date): Promise<void> {
  await db.query(
    `update public.daily_report set status = 'sent', notification_id = $2, updated_at = $3 where id = $1`,
    [id, notificationId, now],
  );
}

export async function find(db: Db, accountId: string, id: string): Promise<ReportRow | undefined> {
  const [row] = await db.query<ReportRow>(
    `select ${COLUMNS} from public.daily_report r where r.account_id = $1 and r.id = $2 and r.trashed_at is null`,
    [accountId, id],
  );
  return row;
}

export async function page(
  db: Db,
  a: { accountId: string; after: { at: string; id: string } | null; offset: number; limit: number },
): Promise<ReportRow[]> {
  return db.query<ReportRow>(
    `select ${COLUMNS}, (select count(*) from public.proposal p
         where p.daily_report_id = r.id and p.status = 'pending' and p.expires_at > now()) as waiting
     from public.daily_report r
     where r.account_id = $1 and r.trashed_at is null and ($2::timestamptz is null or (r.created_at, r.id) < ($2::timestamptz, $3::uuid))
     order by r.created_at desc, r.id desc limit $4 offset $5`,
    [a.accountId, a.after?.at ?? null, a.after?.id ?? null, a.limit, a.offset],
  );
}

export async function count(db: Db, accountId: string): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(
    `select count(*) as n from public.daily_report where account_id = $1 and trashed_at is null`,
    [accountId],
  );
  return toNumber(row?.n);
}

/** RULE-194: the chosen reports that are not in the Trash, the oldest first. */
export async function findMany(db: Db, accountId: string, ids: string[]): Promise<ReportRow[]> {
  return db.query<ReportRow>(
    `select ${COLUMNS} from public.daily_report r
     where r.account_id = $1 and r.id = any($2::uuid[]) and r.trashed_at is null order by r.created_at, r.id`,
    [accountId, ids],
  );
}

// --- Trash (RULE-195) ------------------------------------------------------------------------------------------

/** Ids that went to the Trash now. */
export async function trash(db: Db, accountId: string, ids: string[], now: Date): Promise<string[]> {
  const rows = await db.query<{ id: string }>(
    `update public.daily_report set trashed_at = $3, updated_at = $3
     where account_id = $1 and id = any($2::uuid[]) and trashed_at is null returning id`,
    [accountId, ids, now],
  );
  return rows.map((r) => r.id);
}

export async function restore(db: Db, accountId: string, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update public.daily_report set trashed_at = null, updated_at = $3
     where account_id = $1 and id = $2 and trashed_at is not null and erased_at is null and purge_at > $3 returning id`,
    [accountId, id, now],
  );
  return rows.length > 0;
}

/** Deletes the text for good; the emptied row keeps the day and the period (EC-390). One report, or all past their 30 days. */
export async function erase(db: Db, accountId: string, id: string | null, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update public.daily_report set content = '', erased_at = $3, updated_at = $3
     where account_id = $1 and trashed_at is not null and erased_at is null
       and (id = $2::uuid or ($2::uuid is null and purge_at <= $3)) returning id`,
    [accountId, id, now],
  );
  return rows.length > 0;
}

/** Emptied rows go when a later report says up to when everything was reported, and the day is over. */
export async function removeErased(db: Db, accountId: string, now: Date): Promise<void> {
  await db.query(
    `delete from public.daily_report r where r.account_id = $1 and r.erased_at is not null
       and r.covers_to < $2::timestamptz - interval '2 days'
       and exists (select 1 from public.daily_report l
                   where l.account_id = r.account_id and l.owner_user_id = r.owner_user_id and l.covers_to > r.covers_to)`,
    [accountId, now],
  );
}

/** Delivery status per channel of the reports' notifications. */
export async function deliveries(
  db: Db,
  notificationIds: string[],
): Promise<
  { notification_id: string; channel: 'in_app' | 'email' | 'telegram' | 'teams'; status: string }[]
> {
  if (notificationIds.length === 0) return [];
  return db.query(
    `select notification_id, channel, status from public.notification_delivery
     where notification_id = any($1::uuid[])`,
    [notificationIds],
  );
}
