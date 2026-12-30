import { jsonParam, type Db, type GlobalDb } from '@/lib/db/types';

import type { ChatChannel } from './types';

/** SQL of the channels module (ADR-016: every function takes the account explicitly where there is one). */

export interface LinkRow {
  id: string;
  account_id: string;
  channel: ChatChannel;
  external_user_id: string;
  chat_secret_id: string | null;
  display_name: string | null;
  status: 'active' | 'unlinked';
  thread_id: string | null;
  linked_at: Date;
  /** EC-352: since when the channel refuses our messages (the app was removed or blocked). */
  blocked_at: Date | null;
}

const LINK_COLUMNS = `id, account_id, channel, external_user_id, chat_secret_id, display_name, status, thread_id, linked_at, blocked_at`;

export async function listLinks(db: Db, accountId: string): Promise<LinkRow[]> {
  return db.query<LinkRow>(
    `select ${LINK_COLUMNS} from public.channel_link
     where account_id = $1 and status = 'active' order by linked_at desc`,
    [accountId],
  );
}

export async function activeLink(
  db: Db,
  accountId: string,
  channel: ChatChannel,
): Promise<LinkRow | undefined> {
  const [row] = await db.query<LinkRow>(
    `select ${LINK_COLUMNS} from public.channel_link
     where account_id = $1 and channel = $2 and status = 'active' limit 1`,
    [accountId, channel],
  );
  return row;
}

/** Inbound lookup: the active link of a Telegram user (unique per external user, any account). */
export interface ExternalLink {
  link_id: string;
  account_id: string;
  user_id: string;
}

/** The active link of a Telegram user (login-level connection, ids only; US-119). */
export async function linkByExternal(
  db: GlobalDb,
  externalUserId: string,
): Promise<ExternalLink | undefined> {
  const [row] = await db.query<ExternalLink>(
    `select link_id, account_id, user_id from app.channel_link_by_external($1)`,
    [externalUserId],
  );
  return row;
}

/** EC-210: the account this Telegram user is linked to is deactivated. */
export async function linkedAccountDeactivated(db: GlobalDb, externalUserId: string): Promise<boolean> {
  const [row] = await db.query<{ yes: boolean }>(`select app.channel_account_deactivated($1) as yes`, [
    externalUserId,
  ]);
  return row?.yes ?? false;
}

/** Ends the Telegram user's links in other accounts and deletes their chat ids (v1: one active link each). */
export async function endExternalLinks(
  db: GlobalDb | Db,
  externalUserId: string,
  keepAccountId: string,
  now: Date,
): Promise<number> {
  const [row] = await db.query<{ n: number }>(`select app.channel_end_external_links($1, $2, $3) as n`, [
    externalUserId,
    keepAccountId,
    now,
  ]);
  return Number(row?.n ?? 0);
}

/** FR-175 (RULE-105): a place of the person, an account the login can open now. */
export interface Place {
  account_id: string;
  account_type: 'individual' | 'organization';
  name: string | null;
}

/** The places of the person behind a Telegram account (login-level look-up); none for a stranger or after unlinking. */
export async function channelPlaces(
  db: GlobalDb,
  externalUserId: string,
): Promise<(Place & { user_id: string; is_current: boolean })[]> {
  return db.query(`select user_id, account_id, account_type, name, is_current from app.channel_places($1)`, [
    externalUserId,
  ]);
}

/** The places of the person of the request. */
export async function myPlaces(db: Db): Promise<Place[]> {
  return db.query<Place>(`select account_id, account_type, name from app.my_places()`);
}

/** "Switch": the links of this Telegram account in the person's other places end (checked in the database). */
export async function leaveOtherPlaces(db: Db, externalUserId: string, now: Date): Promise<void> {
  await db.query(`select app.channel_leave_other_places($1, $2)`, [externalUserId, now]);
}

/** Coming back to a place: the earlier link and its conversation go on. Nothing when it was never linked here. */
export async function reopenLink(
  db: Db,
  args: {
    accountId: string;
    externalUserId: string;
    chatSecretId: string;
    displayName: string | null;
    now: Date;
  },
): Promise<LinkRow | undefined> {
  const [row] = await db.query<LinkRow>(
    `update public.channel_link set status = 'active', ended_with_place = false, blocked_at = null, chat_secret_id = $3,
       display_name = $4, linked_at = $5, updated_at = $5
     where id = (select id from public.channel_link
                 where account_id = $1 and external_user_id = $2
                 order by linked_at desc, id limit 1)
     returning ${LINK_COLUMNS}`,
    [args.accountId, args.externalUserId, args.chatSecretId, args.displayName, args.now],
  );
  return row;
}

export async function findLink(db: Db, accountId: string, id: string): Promise<LinkRow | undefined> {
  const [row] = await db.query<LinkRow>(
    `select ${LINK_COLUMNS} from public.channel_link where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

/** Ends the person's active links of one channel in the account. */
export async function endLinks(
  db: Db,
  accountId: string,
  channel: ChatChannel,
  now: Date,
): Promise<string[]> {
  const rows = await db.query<{ id: string; chat_secret_id: string | null; account_id: string }>(
    `update public.channel_link set status = 'unlinked', updated_at = $3
     where channel = $2 and status = 'active' and account_id = $1
     returning id, chat_secret_id, account_id`,
    [accountId, channel, now],
  );
  return rows.map((r) => r.id);
}

export async function unlink(db: Db, accountId: string, id: string, now: Date): Promise<LinkRow | undefined> {
  const [row] = await db.query<LinkRow>(
    `update public.channel_link set status = 'unlinked', updated_at = $3
     where account_id = $1 and id = $2 and status = 'active' returning ${LINK_COLUMNS}`,
    [accountId, id, now],
  );
  return row;
}

export async function insertLink(
  db: Db,
  args: {
    accountId: string;
    channel: ChatChannel;
    externalUserId: string;
    chatSecretId: string;
    displayName: string | null;
    now: Date;
  },
): Promise<LinkRow> {
  const [row] = await db.query<LinkRow>(
    `insert into public.channel_link (account_id, channel, external_user_id, chat_secret_id, display_name, status,
       linked_at, created_at, updated_at)
     values ($1, $6, $2, $3, $4, 'active', $5, $5, $5) returning ${LINK_COLUMNS}`,
    [args.accountId, args.externalUserId, args.chatSecretId, args.displayName, args.now, args.channel],
  );
  return row as LinkRow;
}

/** EC-352: remembers when the channel began to refuse our messages; `null` when it takes them again. */
export async function setBlocked(db: Db, accountId: string, id: string, at: Date | null): Promise<void> {
  await db.query(
    `update public.channel_link set blocked_at = $3 where account_id = $1 and id = $2
       and (blocked_at is null) <> ($3::timestamptz is null)`,
    [accountId, id, at],
  );
}

export async function setLinkThread(db: Db, accountId: string, id: string, threadId: string): Promise<void> {
  await db.query(`update public.channel_link set thread_id = $3 where account_id = $1 and id = $2`, [
    accountId,
    id,
    threadId,
  ]);
}

/** Secrets of links that are no longer active (deleted after unlinking). */
export async function detachSecret(db: Db, accountId: string, id: string): Promise<string | null> {
  const [row] = await db.query<{ chat_secret_id: string | null }>(
    `with old as (select chat_secret_id from public.channel_link where account_id = $1 and id = $2)
     update public.channel_link l set chat_secret_id = null from old
     where l.account_id = $1 and l.id = $2 returning old.chat_secret_id`,
    [accountId, id],
  );
  return row?.chat_secret_id ?? null;
}

// --- Link codes (RULE-042) ---------------------------------------------------------------------------------

/** A new code invalidates the account's earlier unused codes of the channel (API-098, API-271). */
export async function replaceCode(
  db: Db,
  args: { accountId: string; channel: ChatChannel; codeHash: string; expiresAt: Date; now: Date },
): Promise<void> {
  await db.query(
    `update public.link_code set used_at = $2 where account_id = $1 and channel = $3 and used_at is null`,
    [args.accountId, args.now, args.channel],
  );
  await db.query(
    `insert into public.link_code (account_id, channel, code_hash, expires_at, created_at)
     values ($1, $5, $2, $3, $4)`,
    [args.accountId, args.codeHash, args.expiresAt, args.now, args.channel],
  );
}

/** Single use within 10 minutes (data-model.md §3, RULE-042): returns the account, or nothing. */
/** RULE-042: uses the code once; the account and the member who created it (login-level look-up, US-119). */
export async function claimCode(
  db: GlobalDb | Db,
  codeHash: string,
  now: Date,
): Promise<{ accountId: string; userId: string } | null> {
  const [row] = await db.query<{ account_id: string; user_id: string }>(
    `select account_id, user_id from app.channel_claim_link_code($1, $2)`,
    [codeHash, now],
  );
  return row ? { accountId: row.account_id, userId: row.user_id } : null;
}

// --- Inbound (API-100) -------------------------------------------------------------------------------------

/** De-duplication by the channel's own id: false when the update was seen before. */
export async function recordEvent(
  db: GlobalDb,
  channel: ChatChannel,
  eventId: string,
  now: Date,
): Promise<boolean> {
  const rows = await db.query<{ external_event_id: string }>(
    `insert into public.inbound_event (channel, external_event_id, received_at) values ($3, $1, $2)
     on conflict do nothing returning external_event_id`,
    [eventId, now, channel],
  );
  return rows.length > 0;
}

/** RULE-042: true when a generic reply may be sent now (none in the last 24 hours), and records it. */
export async function claimGenericReply(
  db: GlobalDb,
  channel: ChatChannel,
  userHash: string,
  now: Date,
): Promise<boolean> {
  const rows = await db.query<{ channel: string }>(
    `insert into public.unlinked_contact (channel, external_user_hash, last_generic_reply_at)
     values ($3, $1, $2)
     on conflict (channel, external_user_hash) do update set last_generic_reply_at = excluded.last_generic_reply_at
       where public.unlinked_contact.last_generic_reply_at <= $2::timestamptz - interval '24 hours'
     returning channel`,
    [userHash, now, channel],
  );
  return rows.length > 0;
}

export interface InboundRow {
  id: string;
  account_id: string;
  link_id: string;
  kind: 'message' | 'callback';
  text: string | null;
  callback_id: string | null;
  callback_data: string | null;
  message_ref: string | null;
}

export async function insertInbound(
  db: Db,
  args: {
    accountId: string;
    linkId: string;
    kind: 'message' | 'callback';
    text: string | null;
    callbackId: string | null;
    callbackData: string | null;
    messageRef: string | null;
    now: Date;
  },
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into ops.channel_inbound (account_id, link_id, kind, text, callback_id, callback_data,
       message_ref, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [
      args.accountId,
      args.linkId,
      args.kind,
      args.text,
      args.callbackId,
      args.callbackData,
      args.messageRef,
      args.now,
    ],
  );
  return (row as { id: string }).id;
}

export async function findInbound(db: Db, accountId: string, id: string): Promise<InboundRow | undefined> {
  const [row] = await db.query<InboundRow>(
    `select id, account_id, link_id, kind, text, callback_id, callback_data,
       coalesce(message_ref, telegram_message_id::text) as message_ref
     from ops.channel_inbound where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function deleteInbound(db: Db, accountId: string, id: string): Promise<void> {
  await db.query(`delete from ops.channel_inbound where account_id = $1 and id = $2`, [accountId, id]);
}

/** Nightly: inbound rows a dead job left behind, used or expired confirmations, old update ids. */
export async function purgeOld(db: Db, accountId: string, now: Date): Promise<void> {
  // Telegram update ids (login-level, no account) are purged by the nightly system housekeeping (C1).
  await db.query(
    `delete from ops.channel_inbound where account_id = $1 and created_at < $2::timestamptz - interval '1 day'`,
    [accountId, now],
  );
  await db.query(
    `delete from ops.channel_action where account_id = $1 and expires_at < $2::timestamptz - interval '1 day'`,
    [accountId, now],
  );
  await db.query(
    `delete from public.link_code where account_id = $1 and expires_at < $2::timestamptz - interval '1 day'`,
    [accountId, now],
  );
}

// --- Pending confirmations (buttons) -----------------------------------------------------------------------

export async function insertAction(
  db: Db,
  args: {
    accountId: string;
    linkId: string;
    kind: 'reminder' | 'tracking';
    payload: object;
    expiresAt: Date;
    now: Date;
  },
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into ops.channel_action (account_id, link_id, kind, payload, expires_at, created_at)
     values ($1, $2, $3, $4::jsonb, $5, $6) returning id`,
    [
      args.accountId,
      args.linkId,
      args.kind,
      jsonParam(args.payload as Record<string, unknown>),
      args.expiresAt,
      args.now,
    ],
  );
  return (row as { id: string }).id;
}

/** Uses a pending confirmation once, while it is valid. */
export async function claimAction(
  db: Db,
  accountId: string,
  id: string,
  now: Date,
): Promise<{ kind: 'reminder' | 'tracking'; payload: Record<string, unknown> } | undefined> {
  const [row] = await db.query<{ kind: 'reminder' | 'tracking'; payload: Record<string, unknown> }>(
    `update ops.channel_action set used_at = $3
     where account_id = $1 and id = $2 and kind in ('reminder', 'tracking') and used_at is null and expires_at > $3
     returning kind, payload`,
    [accountId, id, now],
  );
  return row;
}

// --- Knowledge question cards (CR-009, RULE-078; ADR-012 amendment) ---------------------------------------------

/** The Telegram card of one agent reply's questions: its lines and the Telegram message that shows them. */
export interface KnowledgeCardAction {
  id: string;
  link_id: string;
  expires_at: Date;
  payload: {
    answerMessageId: string;
    threadId: string;
    proposalIds: string[];
    /** The message of the channel that shows the card (a number in cards from before CR-036). */
    telegramMessageId: number | string;
    /** TD-067: the lines the Telegram message already shows as expired (set after a successful edit). */
    expiredShown?: string[];
  };
}

/**
 * Records a sent card (`kind = kb_question`). Its id is chosen before sending (it is in the button data). Valid
 * as long as its questions (7 days, RULE-024); a card is pressed many times (once per line), so it is never
 * "used" like a confirmation.
 */
export async function insertCard(
  db: Db,
  args: {
    id: string;
    accountId: string;
    linkId: string;
    payload: KnowledgeCardAction['payload'];
    expiresAt: Date;
    now: Date;
  },
): Promise<void> {
  await db.query(
    `insert into ops.channel_action (id, account_id, link_id, kind, payload, expires_at, created_at)
     values ($1, $2, $3, 'kb_question', $4::jsonb, $5, $6) on conflict (id) do nothing`,
    [args.id, args.accountId, args.linkId, jsonParam(args.payload), args.expiresAt, args.now],
  );
}

export async function findCard(
  db: Db,
  accountId: string,
  id: string,
): Promise<KnowledgeCardAction | undefined> {
  const [row] = await db.query<KnowledgeCardAction>(
    `select id, link_id, expires_at, payload from ops.channel_action
     where account_id = $1 and id = $2 and kind = 'kb_question'`,
    [accountId, id],
  );
  return row;
}

/** The card sent for an agent reply, if any (a repeated send does nothing). */
export async function cardForMessage(
  db: Db,
  accountId: string,
  channel: ChatChannel,
  answerMessageId: string,
): Promise<KnowledgeCardAction | undefined> {
  const [row] = await db.query<KnowledgeCardAction>(
    `select id, link_id, expires_at, payload from ops.channel_action
     where account_id = $1 and kind = 'kb_question' and payload->>'answerMessageId' = $2
       and link_id in (select l.id from public.channel_link l where l.account_id = $1 and l.channel = $3)
     order by created_at desc limit 1`,
    [accountId, answerMessageId, channel],
  );
  return row;
}

/**
 * TD-067 (RULE-024): the cards with a line whose question expired (or is past its 7 days) that the Telegram
 * message does not show as expired yet. Oldest first; at most `limit`.
 */
export async function cardsWithNewlyExpiredLines(
  db: Db,
  accountId: string,
  channel: ChatChannel,
  now: Date,
  limit: number,
): Promise<KnowledgeCardAction[]> {
  return db.query<KnowledgeCardAction>(
    `select a.id, a.link_id, a.expires_at, a.payload from ops.channel_action a
     where a.account_id = $1 and a.kind = 'kb_question'
       and a.link_id in (select l.id from public.channel_link l where l.account_id = $1 and l.channel = $4)
       and exists (
         select 1 from public.proposal p
         where p.account_id = a.account_id
           and p.id::text in (select jsonb_array_elements_text(a.payload->'proposalIds'))
           and (p.status = 'expired' or (p.status = 'pending' and p.expires_at <= $2))
           and not coalesce(a.payload->'expiredShown', '[]'::jsonb) ? p.id::text)
     order by a.created_at, a.id
     limit $3`,
    [accountId, now, limit, channel],
  );
}

/** TD-067: records which lines the Telegram message now shows as expired. */
export async function markCardExpiredShown(
  db: Db,
  accountId: string,
  id: string,
  proposalIds: string[],
): Promise<void> {
  await db.query(
    `update ops.channel_action set payload = jsonb_set(payload, '{expiredShown}', $3::jsonb)
     where account_id = $1 and id = $2 and kind = 'kb_question'`,
    [accountId, id, JSON.stringify(proposalIds)],
  );
}

/** Whether the reply is still waiting to be delivered to Telegram (the card follows the reply). */
export async function replyPending(db: Db, accountId: string, messageId: string): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `select id from ops.job
     where account_id = $1 and kind = 'telegram.reply' and status in ('queued', 'running')
       and payload->>'messageId' = $2 limit 1`,
    [accountId, messageId],
  );
  return rows.length > 0;
}

// --- Owner settings and report proposals (read only) -------------------------------------------------------

export interface ChannelSettings {
  expertAccess: boolean;
  uiLanguage: 'ar' | 'en';
  answerLanguage: 'auto' | 'ar' | 'en';
  reportLanguage: 'ar' | 'en';
  timeZone: string;
}

export async function settings(
  db: Db,
  accountId: string,
  channel: ChatChannel,
): Promise<ChannelSettings | undefined> {
  const [row] = await db.query<{
    expert_access: boolean;
    ui_language: 'ar' | 'en';
    answer_language: 'auto' | 'ar' | 'en';
    report_language: 'ar' | 'en';
    time_zone: string;
  }>(
    `select ${channel === 'teams' ? 'teams_expert_access' : 'telegram_expert_access'} as expert_access, answer_language, report_language, coalesce((select app.current_ui_language()), ui_language) as ui_language,
            coalesce((select app.current_time_zone()), time_zone) as time_zone
     from public.owner_settings where account_id = $1`,
    [accountId],
  );
  if (!row) return undefined;
  return {
    expertAccess: row.expert_access,
    uiLanguage: row.ui_language,
    answerLanguage: row.answer_language,
    reportLanguage: row.report_language,
    timeZone: row.time_zone,
  };
}

/** The latest daily report that has proposals ("accept 1,3" refers to it). */
export async function latestReportWithProposals(db: Db, accountId: string): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    `select r.id from public.daily_report r
     where r.account_id = $1 and exists (select 1 from public.proposal p where p.daily_report_id = r.id)
     order by r.created_at desc, r.id desc limit 1`,
    [accountId],
  );
  return row?.id ?? null;
}

/** RULE-173: the platform owner opened Microsoft Teams (the switch in the portal). */
export async function teamsOpen(db: Db | GlobalDb): Promise<boolean> {
  const [row] = await db.query<{ open: boolean }>(`select app.teams_channel_open() as open`);
  return row?.open ?? false;
}
