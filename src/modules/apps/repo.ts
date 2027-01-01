import { jsonParam, toBuffer, type Db } from '@/lib/db/types';
import type { Locale } from '@/lib/i18n/config';

import type {
  AppEvent,
  AppGuest,
  AppPart,
  AppProviderId,
  AppQuestion,
  EventDraft,
  MailDraft,
} from './provider';

/** SQL of `public.app_connection` and `public.app_action`. The row rules allow only the rows of the person (RULE-149). */
const MINE = `account_id = $1 and owner_user_id = (select app.current_user_id())`;

export type AppReason = 'not_open' | 'no_plan' | 'not_in_plan' | 'team_off';
export async function appStates(db: Db): Promise<{ app: string; reason: AppReason | null }[]> {
  return db.query(`select app, reason from app.app_links_state() order by app`);
}

export async function teamSwitch(db: Db, accountId: string): Promise<{ on: boolean; team: boolean }> {
  const [row] = await db.query<{ on: boolean; team: boolean }>(
    `select app_links_enabled as on, type = 'organization' as team from public.account where id = $1`,
    [accountId],
  );
  return row ?? { on: true, team: false };
}
export async function setTeamSwitch(db: Db, on: boolean): Promise<void> {
  await db.query(`select app.set_app_links($1)`, [on]);
}

export async function timeZone(db: Db): Promise<string> {
  const [row] = await db.query<{ zone: string }>(
    `select coalesce((select app.current_time_zone()), 'Asia/Riyadh') as zone`,
  );
  return row?.zone ?? 'Asia/Riyadh';
}

export interface ConnectionRow {
  id: string;
  provider: AppProviderId;
  external_id: string;
  address: string;
  parts: AppPart[];
  agent_ids: string[];
  in_today: boolean;
  in_report: boolean;
  state: 'active' | 'reconnect';
  secret_id: string;
  last_used_at: Date | null;
  created_at: Date;
}
const COLUMNS = `id, provider, external_id, address, parts, agent_ids, in_today, in_report, state, secret_id, last_used_at, created_at`;

export async function connections(db: Db, accountId: string): Promise<ConnectionRow[]> {
  return db.query<ConnectionRow>(
    `select ${COLUMNS} from public.app_connection where ${MINE} order by created_at, id`,
    [accountId],
  );
}
export async function connection(db: Db, accountId: string, id: string): Promise<ConnectionRow | undefined> {
  const [row] = await db.query<ConnectionRow>(
    `select ${COLUMNS} from public.app_connection where ${MINE} and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function agentsExist(db: Db, accountId: string, ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  const [row] = await db.query<{ n: number }>(
    `select count(*)::int as n from public.agent where account_id = $1 and id = any ($2::uuid[])`,
    [accountId, ids],
  );
  return row?.n === new Set(ids).size;
}

/** The same account at the provider is connected once; connecting it again renews it. Gives the secret that it replaced. */
export async function saveConnection(
  db: Db,
  args: {
    accountId: string;
    provider: AppProviderId;
    externalId: string;
    address: string;
    parts: AppPart[];
    agentIds: string[];
    secretId: string;
    consentVersion: string;
    now: Date;
  },
): Promise<{ id: string; oldSecretId: string | null }> {
  const [old] = await db.query<{ id: string; secret_id: string }>(
    `select id, secret_id from public.app_connection where ${MINE} and provider = $2 and external_id = $3 for update`,
    [args.accountId, args.provider, args.externalId],
  );
  const [row] = await db.query<{ id: string }>(
    `insert into public.app_connection (account_id, provider, external_id, address, parts, agent_ids, secret_id, consent_version, consent_at, created_at)
     values ($1, $2, $3, $4, $5::text[], $6::uuid[], $7, $8, $9, $9)
     on conflict on constraint app_connection_once_uk do update
       set address = excluded.address, parts = excluded.parts, agent_ids = excluded.agent_ids, secret_id = excluded.secret_id,
           consent_version = excluded.consent_version, consent_at = excluded.consent_at, state = 'active', paused_since = null
     returning id`,
    [
      args.accountId,
      args.provider,
      args.externalId,
      args.address,
      args.parts,
      args.agentIds,
      args.secretId,
      args.consentVersion,
      args.now,
    ],
  );
  return { id: (row as { id: string }).id, oldSecretId: old?.secret_id ?? null };
}

export async function patchConnection(
  db: Db,
  accountId: string,
  id: string,
  patch: { agentIds?: string[]; inToday?: boolean; inReport?: boolean },
): Promise<boolean> {
  const rows = await db.query(
    `update public.app_connection set agent_ids = coalesce($3::uuid[], agent_ids), in_today = coalesce($4, in_today),
            in_report = coalesce($5, in_report)
     where ${MINE} and id = $2 returning id`,
    [accountId, id, patch.agentIds ?? null, patch.inToday ?? null, patch.inReport ?? null],
  );
  return rows.length > 0;
}

export async function used(db: Db, accountId: string, id: string, now: Date): Promise<void> {
  await db.query(`update public.app_connection set last_used_at = $3 where ${MINE} and id = $2`, [
    accountId,
    id,
    now,
  ]);
}

/** False: another request already replaced the key; the caller throws its own away. */
export async function replaceSecret(
  db: Db,
  accountId: string,
  id: string,
  oldId: string,
  newId: string,
): Promise<boolean> {
  const rows = await db.query(
    `update public.app_connection set secret_id = $4 where ${MINE} and id = $2 and secret_id = $3 returning id`,
    [accountId, id, oldId, newId],
  );
  return rows.length > 0;
}

/** True only for the first one that sees it, so the person is told once (EC-292). */
export async function markReconnect(db: Db, accountId: string, id: string): Promise<boolean> {
  const rows = await db.query(
    `update public.app_connection set state = 'reconnect' where ${MINE} and id = $2 and state = 'active' returning id`,
    [accountId, id],
  );
  return rows.length > 0;
}

/** The cards go with it, the key too (a trigger of the database). */
export async function removeConnection(db: Db, accountId: string, id: string): Promise<void> {
  await db.query(`delete from public.app_connection where ${MINE} and id = $2`, [accountId, id]);
}

// --- Files ------------------------------------------------------------------------------------------------------------

export async function saveSource(
  db: Db,
  args: { accountId: string; documentId: string; connection: ConnectionRow; fileId: string },
): Promise<void> {
  await db.query(
    `insert into public.document_source (document_id, account_id, provider, external_account, file_id)
     values ($1, $2, $3, $4, $5)
     on conflict (document_id) do update
       set provider = excluded.provider, external_account = excluded.external_account, file_id = excluded.file_id`,
    [args.documentId, args.accountId, args.connection.provider, args.connection.external_id, args.fileId],
  );
}

/** Where a copy came from, with the connection of today for the same account at the provider. */
export async function source(
  db: Db,
  accountId: string,
  documentId: string,
): Promise<{ file_id: string; connection_id: string | null } | undefined> {
  const [row] = await db.query<{ file_id: string; connection_id: string | null }>(
    `select s.file_id, c.id as connection_id from public.document_source s
     left join public.app_connection c on c.account_id = s.account_id and c.owner_user_id = s.owner_user_id
       and c.provider = s.provider and c.external_id = s.external_account
     where s.account_id = $1 and s.owner_user_id = (select app.current_user_id()) and s.document_id = $2`,
    [accountId, documentId],
  );
  return row;
}

/** EC-348: the copies that go with a connection of Google. */
export async function googleCopies(
  db: Db,
  accountId: string,
): Promise<{ connection_id: string; storage_key: string; text_key: string | null }[]> {
  return db.query(
    `select c.id as connection_id, d.storage_key, d.text_key from public.app_connection c
     join public.document_source s on s.account_id = c.account_id and s.owner_user_id = c.owner_user_id
       and s.provider = c.provider and s.external_account = c.external_id
     join public.document d on d.id = s.document_id
     where c.account_id = $1 and c.owner_user_id = (select app.current_user_id()) and c.provider = 'google'`,
    [accountId],
  );
}

// --- The way back from the provider ------------------------------------------------------------------------------

export interface PendingLink {
  provider: AppProviderId;
  parts: AppPart[];
  agentIds: string[];
  consentVersion: string;
  locale: Locale;
  /** Set for the window to choose files: the connection and where the person came from. */
  pick?: { connectionId: string; place: string };
}

export async function insertPending(
  db: Db,
  args: {
    stateHash: string;
    accountId: string;
    sessionId: string;
    verifier: Buffer;
    request: PendingLink;
    expiresAt: Date;
    now: Date;
  },
): Promise<void> {
  await db.query(
    `insert into ops.oauth_pkce_state (state_hash, account_id, session_id, verifier_ciphertext, app_request, expires_at, created_at)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
    [
      args.stateHash,
      args.accountId,
      args.sessionId,
      args.verifier,
      jsonParam(args.request),
      args.expiresAt,
      args.now,
    ],
  );
}

/** Single use, and only for this session (SEC-103). */
export async function takePending(
  db: Db,
  args: { stateHash: string; accountId: string; sessionId: string; now: Date },
): Promise<{ verifier: Buffer; request: PendingLink } | undefined> {
  const [row] = await db.query<{ verifier_ciphertext: unknown; app_request: PendingLink; expires_at: Date }>(
    `delete from ops.oauth_pkce_state
     where state_hash = $1 and account_id = $2 and session_id = $3 and app_request is not null
     returning verifier_ciphertext, app_request, expires_at`,
    [args.stateHash, args.accountId, args.sessionId],
  );
  if (!row || new Date(row.expires_at) <= args.now) return undefined;
  return { verifier: toBuffer(row.verifier_ciphertext), request: row.app_request };
}

// --- Cards ----------------------------------------------------------------------------------------------------------

export type ActionKind = 'event_create' | 'event_update' | 'event_cancel' | 'mail' | 'reply';
export type ActionState =
  'open' | 'sending' | 'done' | 'failed' | 'unclear' | 'changed' | 'discarded' | 'expired';
export interface EventPayload {
  /** The whole event as it will be; for a cancellation as it is. */
  event: EventDraft;
  scope: 'one' | 'all';
  /** DEF-055: what Google asks the person before it does this. A change of the card takes it away. */
  ask?: AppQuestion;
  /** EC-299: the event is not there any more. */
  gone?: boolean;
}
export interface MailPayload {
  /** The whole mail as it will be sent. */
  mail: MailDraft;
  /** The mail that is answered is not there any more. */
  gone?: boolean;
}
export type ActionPayload = EventPayload | MailPayload;
/** The mail that a reply answers. */
export interface MailBefore {
  mail: { id: string; from: AppGuest | null; subject: string; at: string };
}
export type ActionBefore = AppEvent | MailBefore;
export interface NewCard {
  connectionId: string;
  kind: ActionKind;
  payload: ActionPayload;
  before: ActionBefore | null;
}
export interface ActionRow {
  id: string;
  connection_id: string;
  /** Null for a change that the person makes on the page My day (RULE-190). */
  message_id: string | null;
  kind: ActionKind;
  payload: ActionPayload | Record<string, never>;
  before: ActionBefore | null;
  version: number;
  state: ActionState;
  expires_at: Date;
  confirmed_at: Date | null;
  provider: AppProviderId;
  address: string;
}
const ACTION = `select a.id, a.connection_id, a.message_id, a.kind, a.payload, a.before, a.version, a.state, a.expires_at,
  a.confirmed_at, c.provider, c.address
  from public.app_action a join public.app_connection c on c.id = a.connection_id and c.account_id = a.account_id
  where a.account_id = $1 and a.owner_user_id = (select app.current_user_id())`;

export async function insertAction(
  db: Db,
  args: NewCard & { accountId: string; messageId: string | null; expiresAt: Date; now: Date },
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.app_action (account_id, connection_id, message_id, kind, payload, before, expires_at, created_at)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8) returning id`,
    [
      args.accountId,
      args.connectionId,
      args.messageId,
      args.kind,
      jsonParam(args.payload),
      args.before === null ? null : jsonParam(args.before),
      args.expiresAt,
      args.now,
    ],
  );
  return (row as { id: string }).id;
}

/** An answer that is written again starts without the cards of its first try. */
export async function clearOpen(db: Db, accountId: string, messageId: string): Promise<void> {
  await db.query(`delete from public.app_action where ${MINE} and message_id = $2 and state = 'open'`, [
    accountId,
    messageId,
  ]);
}

export async function action(db: Db, accountId: string, id: string): Promise<ActionRow | undefined> {
  const [row] = await db.query<ActionRow>(`${ACTION} and a.id = $2`, [accountId, id]);
  return row;
}
export async function threadActions(db: Db, accountId: string, threadId: string): Promise<ActionRow[]> {
  return db.query<ActionRow>(
    `${ACTION} and a.message_id in (select m.id from public.message m where m.account_id = $1 and m.thread_id = $2)
     order by a.created_at, a.id limit 200`,
    [accountId, threadId],
  );
}

export async function changeAction(
  db: Db,
  accountId: string,
  id: string,
  version: number,
  payload: ActionPayload,
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update public.app_action set payload = $4::jsonb, version = version + 1
     where ${MINE} and id = $2 and state = 'open' and version = $3 and expires_at > $5 returning id`,
    [accountId, id, version, jsonParam(payload), now],
  );
  return rows.length > 0;
}

/** Google asks first (DEF-055): the card is open again, with its question. */
export async function askAction(db: Db, accountId: string, id: string, ask: AppQuestion): Promise<boolean> {
  const rows = await db.query(
    `update public.app_action set state = 'open', version = version + 1, payload = payload || jsonb_build_object('ask', $3::jsonb)
     where ${MINE} and id = $2 and state = 'sending' returning id`,
    [accountId, id, jsonParam(ask)],
  );
  return rows.length > 0;
}

/** EC-297: only one press gets the card. */
export async function claimAction(
  db: Db,
  accountId: string,
  id: string,
  version: number,
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update public.app_action set state = 'sending', confirmed_at = $4
     where ${MINE} and id = $2 and state = 'open' and version = $3 and expires_at > $4 returning id`,
    [accountId, id, version, now],
  );
  return rows.length > 0;
}

export async function endAction(
  db: Db,
  accountId: string,
  id: string,
  from: 'open' | 'sending',
  to: ActionState,
  change: { before?: AppEvent; gone?: boolean } = {},
): Promise<boolean> {
  const rows = await db.query(
    `update public.app_action set state = $4, before = coalesce($5::jsonb, before),
            payload = case when $6 then payload || '{"gone": true}'::jsonb else payload end
     where ${MINE} and id = $2 and state = $3 returning id`,
    [accountId, id, from, to, change.before ? jsonParam(change.before) : null, change.gone ?? false],
  );
  return rows.length > 0;
}

// --- My day (RULE-190) ------------------------------------------------------------------------------------------------

/** `connection:event` of every event that belongs to a task or reminder; the entry is shown instead of it. */
export async function linkedEvents(db: Db, accountId: string): Promise<Set<string>> {
  const rows = await db.query<{ key: string }>(
    `select connection_id || ':' || event_id as key from public.calendar_link where ${MINE} and event_id is not null`,
    [accountId],
  );
  return new Set(rows.map((r) => r.key));
}

// --- Mail -------------------------------------------------------------------------------------------------------------

/**
 * RULE-153: the mails that this person confirmed since `since`. The lock lasts until the end of the transaction, so two presses
 * at the same moment are counted one after the other.
 */
export async function confirmedMails(tx: Db, accountId: string, since: Date): Promise<number> {
  await tx.query(
    `select pg_advisory_xact_lock(hashtext('app-mail'), hashtext((select app.current_user_id())::text))`,
  );
  const [row] = await tx.query<{ n: number }>(
    `select count(*)::int as n from public.app_action
     where ${MINE} and kind in ('mail', 'reply') and state in ('sending', 'done', 'unclear') and confirmed_at > $2`,
    [accountId, since],
  );
  return row?.n ?? 0;
}

/** Those of the hashes that this person already confirmed a mail to. */
export async function knownRecipients(db: Db, accountId: string, hashes: string[]): Promise<Set<string>> {
  if (hashes.length === 0) return new Set();
  const rows = await db.query<{ address_hash: string }>(
    `select address_hash from public.app_recipient where ${MINE} and address_hash = any ($2::text[])`,
    [accountId, hashes],
  );
  return new Set(rows.map((r) => r.address_hash));
}
export async function rememberRecipients(
  db: Db,
  accountId: string,
  hashes: string[],
  now: Date,
): Promise<void> {
  await db.query(
    `insert into public.app_recipient (account_id, address_hash, created_at)
     select $1, h, $3 from unnest($2::text[]) h on conflict do nothing`,
    [accountId, hashes, now],
  );
}
