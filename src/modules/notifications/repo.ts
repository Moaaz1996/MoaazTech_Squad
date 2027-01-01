import { toNumber, type Db, type GlobalDb } from '@/lib/db/types';

import type { Channel, ExternalChannel, NotificationType } from './schemas';

export type DeliveryStatus = 'pending' | 'sent' | 'retrying' | 'failed' | 'fallback_used';

export interface NotificationRow {
  id: string;
  account_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  source_type?: string | null;
  source_id?: string | null;
  read_at: Date | null;
  created_at: Date;
}

export interface DeliveryRow {
  id: string;
  account_id: string;
  notification_id: string;
  channel: Channel;
  status: DeliveryStatus;
  attempts: number;
  last_error_code: string | null;
  provider_message_id: string | null;
}

/** Owner contact and language for notifications (RULE-046, RULE-055). */
export interface Recipient {
  email: string | null;
  emailVerified: boolean;
  language: 'ar' | 'en';
  telegramLinked: boolean;
  teamsLinked: boolean;
  /** CR-028: the platform owner in the workspace; links open the portal and mails go to the staff address. */
  workspace: boolean;
}

export async function recipient(db: Db, accountId: string): Promise<Recipient | undefined> {
  const [row] = await db.query<{
    email: string | null;
    email_confirmed_at: Date | null;
    report_language: 'ar' | 'en';
    telegram: boolean;
    teams: boolean;
    workspace_email: string | null;
  }>(
    `select u.email, case when app.current_user_email_verified() then now() end as email_confirmed_at,
       app.workspace_email() as workspace_email,
       case when app.current_member_role() = 'owner' then s.report_language
         else coalesce(app.current_ui_language(), s.report_language) end as report_language,
       exists (select 1 from public.channel_link l
               where l.account_id = s.account_id and l.channel = 'telegram' and l.status = 'active') as telegram,
       exists (select 1 from public.channel_link l where l.account_id = s.account_id and l.channel = 'teams'
               and l.status = 'active' and app.teams_channel_open()) as teams
     from public.owner_settings s
     left join public.app_user u on u.id = app.current_user_id()
     where s.account_id = $1
     limit 1`,
    [accountId],
  );
  if (!row) return undefined;
  return {
    email: row.workspace_email ?? row.email,
    // The staff member confirmed the address when the portal was set up (RULE-134).
    emailVerified: row.workspace_email !== null || (row.email !== null && row.email_confirmed_at !== null),
    language: row.report_language,
    telegramLinked: row.telegram,
    teamsLinked: row.teams,
    workspace: row.workspace_email !== null,
  };
}

/** External channels the owner turned on for a notification type (RULE-038). */
export async function enabledChannels(
  db: Db,
  accountId: string,
  type: NotificationType,
): Promise<ExternalChannel[]> {
  const rows = await db.query<{ channel: ExternalChannel }>(
    `select channel from public.notification_preference
     where account_id = $1 and type = $2 and channel <> 'in_app' and enabled order by channel`,
    [accountId, type],
  );
  return rows.map((r) => r.channel);
}

export async function insertNotification(
  db: Db,
  args: {
    accountId: string;
    type: NotificationType;
    title: string;
    body: string | null;
    link: string | null;
    sourceType: string | null;
    sourceId: string | null;
    dedupeKey: string | null;
    now: Date;
  },
): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `insert into public.notification (account_id, type, title, body, link, source_type, source_id, dedupe_key, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (account_id, dedupe_key) where dedupe_key is not null do nothing
     returning id`,
    [
      args.accountId,
      args.type,
      args.title,
      args.body,
      args.link,
      args.sourceType,
      args.sourceId,
      args.dedupeKey,
      args.now,
    ],
  );
  return rows[0]?.id ?? null;
}

/** One delivery row per channel; returns null when the channel already has one (unique per notification). */
export async function insertDelivery(
  db: Db,
  args: {
    accountId: string;
    notificationId: string;
    channel: Channel;
    status: DeliveryStatus;
    attempts?: number;
    errorCode?: string | null;
    now: Date;
  },
): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `insert into public.notification_delivery
       (account_id, notification_id, channel, status, attempts, last_error_code, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $7)
     on conflict (notification_id, channel) do nothing
     returning id`,
    [
      args.accountId,
      args.notificationId,
      args.channel,
      args.status,
      args.attempts ?? 0,
      args.errorCode ?? null,
      args.now,
    ],
  );
  return rows[0]?.id ?? null;
}

export async function findDelivery(
  db: Db,
  accountId: string,
  id: string,
): Promise<(DeliveryRow & { notification: NotificationRow }) | undefined> {
  const [row] = await db.query<DeliveryRow & { n: NotificationRow }>(
    `select d.id, d.account_id, d.notification_id, d.channel, d.status, d.attempts, d.last_error_code,
       d.provider_message_id, to_jsonb(n) as n
     from public.notification_delivery d
     join public.notification n on n.id = d.notification_id and n.account_id = d.account_id
     where d.account_id = $1 and d.id = $2`,
    [accountId, id],
  );
  if (!row) return undefined;
  const { n, ...delivery } = row;
  return { ...delivery, notification: n };
}

export async function updateDelivery(
  db: Db,
  accountId: string,
  id: string,
  values: {
    status: DeliveryStatus;
    attempts?: number;
    errorCode?: string | null;
    providerMessageId?: string | null;
    nextAttemptAt?: Date | null;
    now: Date;
  },
): Promise<void> {
  await db.query(
    `update public.notification_delivery
     set status = $3, attempts = coalesce($4, attempts), last_error_code = $5,
         provider_message_id = coalesce($6, provider_message_id), next_attempt_at = $7, updated_at = $8
     where account_id = $1 and id = $2`,
    [
      accountId,
      id,
      values.status,
      values.attempts ?? null,
      values.errorCode ?? null,
      values.providerMessageId ?? null,
      values.nextAttemptAt ?? null,
      values.now,
    ],
  );
}

/** API-101: the delivery an e-mail provider event is about (any account: the webhook has no session). */
/** The delivery of a provider message id: ids only, before the account is known (login-level look-up). */
export async function deliveryByProviderId(
  db: GlobalDb,
  providerMessageId: string,
): Promise<{ delivery_id: string; account_id: string; user_id: string } | undefined> {
  const [row] = await db.query<{ delivery_id: string; account_id: string; user_id: string }>(
    `select delivery_id, account_id, user_id from app.notification_delivery_by_provider_id($1)`,
    [providerMessageId],
  );
  return row;
}

export async function listNotifications(
  db: Db,
  args: {
    accountId: string;
    unread: boolean;
    since: Date;
    after: { at: string; id: string } | null;
    limit: number;
    offset?: number;
  },
): Promise<(NotificationRow & { deliveries: DeliveryRow[] })[]> {
  return db.query(
    `select n.id, n.account_id, n.type, n.title, n.body, n.link, n.read_at, n.created_at,
       coalesce((select jsonb_agg(jsonb_build_object('channel', d.channel, 'status', d.status,
                  'attempts', d.attempts, 'last_error_code', d.last_error_code) order by d.channel)
                 from public.notification_delivery d
                 where d.notification_id = n.id and d.account_id = n.account_id), '[]'::jsonb) as deliveries
     from public.notification n
     where n.account_id = $1 and n.created_at > $2
       and ($3::boolean = false or n.read_at is null)
       and ($4::timestamptz is null or (n.created_at, n.id) < ($4::timestamptz, $5::uuid))
     order by n.created_at desc, n.id desc
     limit $6 offset $7`,
    [
      args.accountId,
      args.since,
      args.unread,
      args.after?.at ?? null,
      args.after?.id ?? null,
      args.limit,
      args.offset ?? 0,
    ],
  );
}

export async function countNotifications(
  db: Db,
  args: { accountId: string; unread: boolean; since: Date },
): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(
    `select count(*) as n from public.notification
     where account_id = $1 and created_at > $2 and ($3::boolean = false or read_at is null)`,
    [args.accountId, args.since, args.unread],
  );
  return toNumber(row?.n);
}

export async function unreadCount(db: Db, accountId: string, since: Date): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(
    `select count(*) as n from public.notification where account_id = $1 and read_at is null and created_at > $2`,
    [accountId, since],
  );
  return row ? toNumber(row.n) : 0;
}

export async function markRead(db: Db, accountId: string, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update public.notification set read_at = coalesce(read_at, $3) where account_id = $1 and id = $2
     returning id`,
    [accountId, id, now],
  );
  return rows.length > 0;
}

/** EC-107: only what existed when the request was made; a notification created after it stays unread. */
export async function markAllRead(db: Db, accountId: string, now: Date): Promise<void> {
  await db.query(
    `update public.notification set read_at = $2 where account_id = $1 and read_at is null and created_at <= $2`,
    [accountId, now],
  );
}

/** RULE-072: notifications and (by cascade) their deliveries are deleted 90 days after creation. */
export async function purgeOld(db: Db, accountId: string, before: Date): Promise<number> {
  const rows = await db.query(
    `delete from public.notification where account_id = $1 and created_at <= $2 returning id`,
    [accountId, before],
  );
  return rows.length;
}
