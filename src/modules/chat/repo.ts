import type { Db } from '@/lib/db/types';
import { one, toNumber } from '@/lib/db/types';

export type ThreadStatus = 'active' | 'archived';
export type MessageStatus = 'queued' | 'streaming' | 'complete' | 'incomplete' | 'stopped' | 'failed';
export type MessageMode = 'single' | 'multi' | 'review' | 'consolidated';
export type TurnStatus = 'queued' | 'running' | 'stopping' | 'stopped' | 'completed' | 'failed';

export interface ThreadRow {
  id: string;
  account_id: string;
  title: string | null;
  status: ThreadStatus;
  pinned: boolean;
  pinned_at: Date | null;
  last_addressees: string[];
  running_summary: string | null;
  summary_upto_message_id: string | null;
  last_message_at: Date | null;
  trashed_at: Date | null;
  purge_at: Date | null;
  created_at: Date;
}

/** The names stay when the skill is gone; null: it was already gone when the message was sent (EC-328). */
export interface MessageSkill {
  agentId: string;
  key: string;
  nameEn: string | null;
  nameAr: string | null;
}

export interface MessageRow {
  id: string;
  account_id: string;
  thread_id: string;
  turn_id: string | null;
  author_type: 'owner' | 'agent' | 'system';
  agent_id: string | null;
  channel: 'web' | 'telegram' | 'teams';
  content: string;
  status: MessageStatus;
  mode: MessageMode | null;
  round: number | null;
  system_code: string | null;
  created_at: Date;
  /** RULE-164: the skill this message asked for. */
  skill: MessageSkill | null;
  rating: 'good' | 'needs_correction' | null;
  document_ids: string[] | null;
  citations: CitationRow[] | null;
}

export interface CitationRow {
  kind: 'web' | 'kb' | 'document' | 'expertise' | 'mail' | 'meeting';
  title: string | null;
  url: string | null;
  accessedAt: string | null;
  kbItemId: string | null;
  documentId: string | null;
  stale: boolean;
}

export interface TurnRow {
  id: string;
  account_id: string;
  thread_id: string;
  owner_message_id: string | null;
  addressees: string[];
  discuss: boolean;
  current_round: number;
  status: TurnStatus;
  stop_requested: boolean;
  retry_message_id: string | null;
  created_at: Date;
}

const THREAD_COLUMNS = `t.id, t.account_id, t.title, t.status, t.pinned, t.pinned_at, t.last_addressees, t.running_summary,
  t.summary_upto_message_id, t.last_message_at, t.trashed_at, t.purge_at, t.created_at`;

const MESSAGE_COLUMNS = `m.id, m.account_id, m.thread_id, m.turn_id, m.author_type, m.agent_id, m.channel, m.content,
  m.status, m.mode, m.round, m.system_code, m.created_at, m.skill,
  (select r.rating from public.answer_rating r where r.message_id = m.id) as rating,
  (select coalesce(array_agg(md.document_id), '{}') from public.message_document md where md.message_id = m.id)
    as document_ids,
  (select coalesce(json_agg(json_build_object('kind', c.kind, 'title', c.title, 'url', c.url,
      'accessedAt', c.accessed_at, 'kbItemId', c.kb_item_id, 'documentId', c.document_id, 'stale', c.stale)
      order by c.created_at, c.id), '[]'::json)
   from public.message_citation c where c.message_id = m.id) as citations`;

const TURN_COLUMNS = `id, account_id, thread_id, owner_message_id, addressees, discuss, current_round, status,
  stop_requested, retry_message_id, created_at`;

// --- Threads ---------------------------------------------------------------------------------------------

export async function insertThread(db: Db, accountId: string, title: string | null): Promise<ThreadRow> {
  const rows = await db.query<ThreadRow>(
    `insert into public.thread as t (account_id, title) values ($1, $2) returning ${THREAD_COLUMNS}`,
    [accountId, title],
  );
  return one(rows);
}

export async function findThread(
  db: Db,
  accountId: string,
  id: string,
  options: { forUpdate?: boolean } = {},
): Promise<ThreadRow | undefined> {
  const [row] = await db.query<ThreadRow>(
    `select ${THREAD_COLUMNS} from public.thread t where t.account_id = $1 and t.id = $2${options.forUpdate ? ' for update' : ''}`,
    [accountId, id],
  );
  return row;
}

export interface ThreadListArgs {
  accountId: string;
  status: 'active' | 'archived' | 'trashed';
  q: string | null;
  now: Date;
  after: { at: string; id: string } | null;
  limit: number;
  /**
   * CR-012 (RULE-080, D-9): `only` lists the pinned threads, most recently pinned first; `exclude` leaves them out
   * (the rest of the list after the pinned section); `any` (search, Trash) keeps the order by last activity.
   */
  pinned?: 'only' | 'exclude' | 'any';
  /** RULE-188: how many to skip, for a numbered page. */
  offset?: number;
}

/** What `listThreads` and `countThreads` look for; parameters $1 to $5. */
const threadSearch = (args: Pick<ThreadListArgs, 'status'>) => `with q as (
       select $4::text as raw,
              case when $4::text is null then null
                   else websearch_to_tsquery('simple', $4) || websearch_to_tsquery('english', $4)
                        || websearch_to_tsquery('arabic', $4) end as tsq),
     found as (
     select t.* from public.thread t, q
     where t.account_id = $1 and ${
       args.status === 'trashed'
         ? `t.trashed_at is not null and t.purge_at > $2 and $3::text is not null`
         : `t.trashed_at is null and t.status = $3 and $2::timestamptz is not null`
     }
       and (q.raw is null
            or t.title_tsv @@ q.tsq
            or t.title ilike '%' || q.raw || '%'
            or exists (select 1 from public.message m
                       where m.thread_id = t.id and m.account_id = t.account_id
                         and (m.tsv @@ q.tsq or m.content ilike '%' || q.raw || '%')))
       and ($5::text = 'any' or t.pinned = ($5::text = 'only')))`;

const threadSearchValues = (args: Pick<ThreadListArgs, 'accountId' | 'now' | 'status' | 'q' | 'pinned'>) => [
  args.accountId,
  args.now,
  args.status === 'trashed' ? 'active' : args.status,
  args.q,
  args.pinned ?? 'any',
];

/**
 * Newest activity first (pinned ones by pin time with `pinned: 'only'`); `q` matches titles and message content
 * (FTS in simple/English/Arabic + substring).
 */
export async function listThreads(db: Db, args: ThreadListArgs): Promise<ThreadRow[]> {
  return db.query<ThreadRow>(
    `${threadSearch(args)}
     select ${THREAD_COLUMNS} from found t
     where $6::timestamptz is null or (coalesce(t.last_message_at, t.created_at), t.id) < ($6::timestamptz, $7::uuid)
     order by ${args.pinned === 'only' ? 't.pinned_at desc, ' : ''}coalesce(t.last_message_at, t.created_at) desc, t.id desc
     limit $8 offset $9`,
    [
      ...threadSearchValues(args),
      args.after?.at ?? null,
      args.after?.id ?? null,
      args.limit,
      args.offset ?? 0,
    ],
  );
}

export async function countThreads(
  db: Db,
  args: Pick<ThreadListArgs, 'accountId' | 'now' | 'status' | 'q' | 'pinned'>,
): Promise<number> {
  const rows = await db.query<{ n: unknown }>(
    `${threadSearch(args)} select count(*) as n from found`,
    threadSearchValues(args),
  );
  return toNumber(rows[0]?.n);
}

/** RULE-187: the agents that answered in each conversation, in the order of their first answer; `null` is an agent that was deleted. */
export async function answeredBy(
  db: Db,
  accountId: string,
  threadIds: string[],
): Promise<{ thread_id: string; agent_id: string | null }[]> {
  if (threadIds.length === 0) return [];
  return db.query(
    `select thread_id, agent_id from public.message
     where account_id = $1 and thread_id = any($2::uuid[]) and author_type = 'agent'
     group by thread_id, agent_id order by min(created_at), agent_id`,
    [accountId, threadIds],
  );
}

export async function updateThread(
  db: Db,
  accountId: string,
  id: string,
  values: { title?: string; status?: ThreadStatus; pinned?: boolean },
): Promise<void> {
  await db.query(
    // CR-012 (data-model.md §2.8): `pinned_at` goes with `pinned` (check thread_pinned_at_matches); pinning an
    // already pinned thread keeps its pin time. The deferred trigger `thread_pinned_limit` refuses an 11th pin
    // at commit with PIN_LIMIT_REACHED (RULE-080); the service maps it.
    `update public.thread set title = coalesce($3, title), status = coalesce($4, status), pinned = coalesce($5, pinned),
       pinned_at = case when $5::boolean is null then pinned_at
                        when $5::boolean then coalesce(pinned_at, now()) else null end
     where account_id = $1 and id = $2`,
    [accountId, id, values.title ?? null, values.status ?? null, values.pinned ?? null],
  );
}

/**
 * RULE-008 / RULE-075: the thread and its chat attachments move to (or out of) the Trash together, in the
 * caller's transaction; an attachment never moves alone (a database trigger checks it). CR-012 (RULE-080,
 * data-model.md §2.8): moving to the Trash removes the pin in the same `update`, so a restored thread comes back
 * unpinned.
 */
export async function setTrashed(db: Db, accountId: string, id: string, at: Date | null): Promise<void> {
  await db.query(
    `update public.thread set trashed_at = $3,
       pinned = case when $3::timestamptz is null then pinned else false end,
       pinned_at = case when $3::timestamptz is null then pinned_at else null end
     where account_id = $1 and id = $2`,
    [accountId, id, at],
  );
  await db.query(
    `update public.document set trashed_at = $3
     where account_id = $1 and thread_id = $2 and purpose = 'context' and trashed_at is distinct from $3`,
    [accountId, id, at],
  );
}

/** Stored objects of attachments deleted with their conversation (RULE-075). */
export interface AttachmentKeys {
  storage_key: string;
  text_key: string | null;
}

/**
 * RULE-075: deletes the chat attachments of the given threads (database rows; the caller deletes their stored
 * objects) and returns their storage keys. Chunks and message links cascade.
 */
async function deleteAttachments(db: Db, accountId: string, threadIds: string[]): Promise<AttachmentKeys[]> {
  if (threadIds.length === 0) return [];
  return db.query<AttachmentKeys>(
    `delete from public.document
     where account_id = $1 and purpose = 'context' and thread_id = any($2::uuid[])
     returning storage_key, text_key`,
    [accountId, threadIds],
  );
}

/**
 * RULE-008: threads 30 days in the Trash are deleted permanently (KB items keep, EC-035), with their chat
 * attachments (RULE-075). Returns the attachments' storage keys.
 */
export async function purgeExpiredThreads(
  db: Db,
  accountId: string,
  now: Date,
): Promise<{ threads: number; attachments: AttachmentKeys[] }> {
  return db.transaction(async (tx) => {
    const due = await tx.query<{ id: string }>(
      `select id from public.thread where account_id = $1 and trashed_at is not null and purge_at <= $2
       for update`,
      [accountId, now],
    );
    const ids = due.map((r) => r.id);
    const attachments = await deleteAttachments(tx, accountId, ids);
    if (ids.length > 0) {
      await tx.query(`delete from public.thread where account_id = $1 and id = any($2::uuid[])`, [
        accountId,
        ids,
      ]);
    }
    return { threads: ids.length, attachments };
  });
}

/**
 * RULE-181: one conversation of the Trash at once, with its attachments (RULE-075). Their files are deleted before the transaction ends, so
 * an error of the storage keeps everything. False: it is not in the Trash.
 */
export async function deleteTrashedThread(
  db: Db,
  accountId: string,
  id: string,
  deleteFiles: (attachments: AttachmentKeys[]) => Promise<void>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const found = await tx.query(
      `select id from public.thread where account_id = $1 and id = $2 and trashed_at is not null for update`,
      [accountId, id],
    );
    if (found.length === 0) return false;
    await deleteFiles(await deleteAttachments(tx, accountId, [id]));
    await tx.query(`delete from public.thread where account_id = $1 and id = $2`, [accountId, id]);
    return true;
  });
}

/**
 * RULE-018: threads idle longer than the retention period (not pinned, not in the Trash) are deleted with their
 * chat attachments (RULE-075, TC-219). Returns how many threads and the attachments' storage keys.
 */
export async function purgeRetainedThreads(
  db: Db,
  accountId: string,
  args: { now: Date; days: number },
): Promise<{ threads: number; attachments: AttachmentKeys[] }> {
  return db.transaction(async (tx) => {
    const due = await tx.query<{ id: string }>(
      `select id from public.thread
       where account_id = $1 and trashed_at is null and not pinned
         and coalesce(last_message_at, created_at) <= $2::timestamptz - make_interval(days => $3)
       for update`,
      [accountId, args.now, args.days],
    );
    const ids = due.map((r) => r.id);
    const attachments = await deleteAttachments(tx, accountId, ids);
    if (ids.length > 0) {
      await tx.query(`delete from public.thread where account_id = $1 and id = any($2::uuid[])`, [
        accountId,
        ids,
      ]);
    }
    return { threads: ids.length, attachments };
  });
}

export async function touchThread(
  db: Db,
  accountId: string,
  id: string,
  values: { title?: string | null; lastAddressees?: string[] },
): Promise<void> {
  await db.query(
    `update public.thread set last_message_at = clock_timestamp(),
       title = coalesce(title, $3), last_addressees = coalesce($4::uuid[], last_addressees)
     where account_id = $1 and id = $2`,
    [accountId, id, values.title ?? null, values.lastAddressees ?? null],
  );
}

export async function setSummary(
  db: Db,
  accountId: string,
  id: string,
  summary: string,
  uptoMessageId: string,
): Promise<void> {
  await db.query(
    `update public.thread set running_summary = $3, summary_upto_message_id = $4 where account_id = $1 and id = $2`,
    [accountId, id, summary, uptoMessageId],
  );
}

// --- Agents (names for labels and mentions) ------------------------------------------------------------------

export interface AgentLite {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  /** On, and this person may use it (RULE-068, RULE-114). */
  enabled: boolean;
  available: boolean;
  is_builtin: boolean;
  disclaimer: 'legal' | 'finance' | 'hr' | null;
  model_connection_id: string | null;
  model_id: string | null;
  norms: string[];
}

export async function listAgentsLite(db: Db, accountId: string): Promise<AgentLite[]> {
  return db.query<AgentLite>(
    `select a.id, a.slug, a.name_en, a.name_ar, a.enabled and v.available as enabled, v.available, a.is_builtin,
       a.disclaimer, a.model_connection_id, a.model_id,
       -- RULE-146: an agent that is not chosen is as unknown in a mention as one that does not exist.
       (select coalesce(array_agg(al.alias_norm), '{}') from public.agent_alias al
        where al.agent_id = a.id and a.chosen_at is not null) as norms
     from public.agent a cross join lateral (select app.agent_available(a.id) as available) v
     where a.account_id = $1 order by a.created_at, a.name_en`,
    [accountId],
  );
}

/** Database normalisation of names/aliases (RULE-006), in input order. */
export async function normalizeAll(db: Db, values: string[]): Promise<string[]> {
  if (values.length === 0) return [];
  const rows = await db.query<{ n: string }>(
    `select app.normalize_alias(v) as n from unnest($1::text[]) with ordinality as t(v, i) order by i`,
    [values],
  );
  return rows.map((r) => r.n);
}

// --- Messages ----------------------------------------------------------------------------------------------

/** Agent replies of a turn whose owner message came from a channel, oldest first. */
export async function channelReplies(
  db: Db,
  accountId: string,
  turnId: string,
  channel: 'telegram' | 'teams',
): Promise<string[]> {
  const rows = await db.query<{ id: string }>(
    `select r.id from public.message r
     join public.chat_turn t on t.id = r.turn_id and t.account_id = r.account_id
     join public.message o on o.id = t.owner_message_id and o.account_id = t.account_id
     where r.account_id = $1 and r.turn_id = $2 and r.author_type = 'agent' and o.channel = $3
       and r.status <> 'streaming'
     order by r.created_at, r.id`,
    [accountId, turnId, channel],
  );
  return rows.map((r) => r.id);
}

export async function insertMessage(
  db: Db,
  args: {
    accountId: string;
    threadId: string;
    turnId: string | null;
    authorType: 'owner' | 'agent' | 'system';
    agentId: string | null;
    content: string;
    status: MessageStatus;
    mode: MessageMode | null;
    round: number | null;
    systemCode?: string | null;
    /** Where the owner wrote (US-043: Telegram messages are saved in a web thread); replies follow it. */
    channel?: 'web' | 'telegram' | 'teams';
    skill?: MessageSkill | null;
  },
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into public.message (account_id, thread_id, turn_id, author_type, agent_id, content, status, mode, round,
       system_code, channel, skill, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, clock_timestamp()) returning id`,
    [
      args.accountId,
      args.threadId,
      args.turnId,
      args.authorType,
      args.agentId,
      args.content,
      args.status,
      args.mode,
      args.round,
      args.systemCode ?? null,
      args.channel ?? 'web',
      args.skill ?? null,
    ],
  );
  return one(rows).id;
}

/** RULE-074: only live chat attachments of this conversation can be attached to its messages. */
export async function linkDocuments(
  db: Db,
  args: { accountId: string; threadId: string; messageId: string; documentIds: string[] },
): Promise<number> {
  if (args.documentIds.length === 0) return 0;
  const rows = await db.query(
    `insert into public.message_document (account_id, message_id, document_id)
     select $1, $2, d.id from public.document d
     where d.account_id = $1 and d.id = any($3::uuid[]) and d.trashed_at is null
       and d.purpose = 'context' and d.thread_id = $4
     returning document_id`,
    [args.accountId, args.messageId, args.documentIds, args.threadId],
  );
  return rows.length;
}

export async function findMessage(db: Db, accountId: string, id: string): Promise<MessageRow | undefined> {
  const [row] = await db.query<MessageRow>(
    `select ${MESSAGE_COLUMNS} from public.message m where m.account_id = $1 and m.id = $2`,
    [accountId, id],
  );
  return row;
}

export async function listMessages(
  db: Db,
  args: { accountId: string; threadId: string; after: { at: string; id: string } | null; limit: number },
): Promise<MessageRow[]> {
  return db.query<MessageRow>(
    `select ${MESSAGE_COLUMNS} from public.message m
     where m.account_id = $1 and m.thread_id = $2
       and ($3::timestamptz is null or (m.created_at, m.id) < ($3::timestamptz, $4::uuid))
     order by m.created_at desc, m.id desc limit $5`,
    [args.accountId, args.threadId, args.after?.at ?? null, args.after?.id ?? null, args.limit],
  );
}

/**
 * Context for a reply (RULE-070): the last `limit` finished messages with text, oldest first, without the
 * message being answered. `before` limits it to messages older than a point (retries); queued owner
 * messages that wait for later turns are never included.
 */
export async function history(
  db: Db,
  args: { accountId: string; threadId: string; excludeId: string; before: Date | null; limit: number },
): Promise<MessageRow[]> {
  const rows = await db.query<MessageRow>(
    `select ${MESSAGE_COLUMNS} from public.message m
     where m.account_id = $1 and m.thread_id = $2 and m.id <> $3
       and ($4::timestamptz is null or m.created_at < $4) and m.author_type in ('owner', 'agent')
       and m.content <> '' and m.status in ('complete', 'incomplete', 'stopped')
     order by m.created_at desc, m.id desc limit $5`,
    [args.accountId, args.threadId, args.excludeId, args.before, args.limit],
  );
  return rows.reverse();
}

/** Messages with text after the running summary, oldest first (for summary refresh). */
export async function messagesAfterSummary(
  db: Db,
  accountId: string,
  threadId: string,
  uptoId: string | null,
): Promise<MessageRow[]> {
  return db.query<MessageRow>(
    `select ${MESSAGE_COLUMNS} from public.message m
     where m.account_id = $1 and m.thread_id = $2 and m.author_type in ('owner', 'agent') and m.content <> ''
       and m.status in ('complete', 'incomplete', 'stopped')
       and ($3::uuid is null or m.created_at > (select s.created_at from public.message s where s.id = $3))
     order by m.created_at, m.id`,
    [accountId, threadId, uptoId],
  );
}

export async function updateMessage(
  db: Db,
  accountId: string,
  id: string,
  values: {
    content?: string;
    status?: MessageStatus;
    systemCode?: string | null;
    tokensIn?: number;
    tokensOut?: number;
  },
): Promise<void> {
  await db.query(
    `update public.message set content = coalesce($3, content), status = coalesce($4, status),
       system_code = case when $5::boolean then $6 else system_code end,
       tokens_in = coalesce($7, tokens_in), tokens_out = coalesce($8, tokens_out)
     where account_id = $1 and id = $2`,
    [
      accountId,
      id,
      values.content ?? null,
      values.status ?? null,
      values.systemCode !== undefined,
      values.systemCode ?? null,
      values.tokensIn ?? null,
      values.tokensOut ?? null,
    ],
  );
}

// --- Turns -------------------------------------------------------------------------------------------------

export async function insertTurn(
  db: Db,
  args: {
    accountId: string;
    threadId: string;
    ownerMessageId: string | null;
    addressees: string[];
    discuss: boolean;
    retryMessageId?: string | null;
  },
): Promise<TurnRow> {
  const rows = await db.query<TurnRow>(
    `insert into public.chat_turn (account_id, thread_id, owner_message_id, addressees, discuss, retry_message_id, created_at)
     values ($1, $2, $3, $4::uuid[], $5, $6, clock_timestamp()) returning ${TURN_COLUMNS}`,
    [
      args.accountId,
      args.threadId,
      args.ownerMessageId,
      args.addressees,
      args.discuss,
      args.retryMessageId ?? null,
    ],
  );
  return one(rows);
}

export async function setMessageTurn(
  db: Db,
  accountId: string,
  messageId: string,
  turnId: string,
): Promise<void> {
  await db.query(`update public.message set turn_id = $3 where account_id = $1 and id = $2`, [
    accountId,
    messageId,
    turnId,
  ]);
}

export async function findTurn(db: Db, accountId: string, id: string): Promise<TurnRow | undefined> {
  const [row] = await db.query<TurnRow>(
    `select ${TURN_COLUMNS} from public.chat_turn where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function activeTurns(db: Db, accountId: string, threadId: string): Promise<TurnRow[]> {
  return db.query<TurnRow>(
    `select ${TURN_COLUMNS} from public.chat_turn
     where account_id = $1 and thread_id = $2 and status in ('queued', 'running', 'stopping') order by created_at`,
    [accountId, threadId],
  );
}

/**
 * A turn left running by a process that died (no update for `staleSeconds`) is closed as failed and its
 * streaming replies are kept as incomplete, so the thread's queue moves on.
 */
export async function closeStaleTurns(db: Db, threadId: string, staleSeconds: number): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `update public.chat_turn set status = 'failed'
     where thread_id = $1 and status in ('running', 'stopping')
       and updated_at < now() - make_interval(secs => $2)
     returning id`,
    [threadId, staleSeconds],
  );
  if (rows.length > 0) {
    await db.query(
      `update public.message set status = case when content = '' then 'failed' else 'incomplete' end,
         system_code = case when content = '' then 'AI_BUSY' else 'AI_REPLY_INCOMPLETE' end
       where turn_id = any($1::uuid[]) and status = 'streaming'`,
      [rows.map((r) => r.id)],
    );
  }
  return rows.length;
}

/** Claims the oldest queued turn of a thread when none is running (call inside a transaction). */
export async function claimNextTurn(
  db: Db,
  accountId: string,
  threadId: string,
): Promise<TurnRow | undefined> {
  const running = await db.query(
    `select 1 from public.chat_turn where thread_id = $1 and status in ('running', 'stopping')`,
    [threadId],
  );
  if (running.length > 0) return undefined;
  const [row] = await db.query<TurnRow>(
    `update public.chat_turn set status = 'running'
     where id = (select id from public.chat_turn where account_id = $1 and thread_id = $2 and status = 'queued'
                 order by created_at limit 1)
     returning ${TURN_COLUMNS}`,
    [accountId, threadId],
  );
  return row;
}

export async function setTurn(
  db: Db,
  accountId: string,
  id: string,
  values: { status?: TurnStatus; currentRound?: number; stopRequested?: boolean },
): Promise<void> {
  await db.query(
    `update public.chat_turn set status = coalesce($3, status), current_round = coalesce($4, current_round),
       stop_requested = coalesce($5, stop_requested)
     where account_id = $1 and id = $2`,
    [accountId, id, values.status ?? null, values.currentRound ?? null, values.stopRequested ?? null],
  );
}

/** Heartbeat + stop flag in one round trip (running turns only). */
export async function heartbeat(db: Db, accountId: string, id: string): Promise<boolean> {
  const [row] = await db.query<{ stop_requested: boolean }>(
    `update public.chat_turn set updated_at = now() where account_id = $1 and id = $2 returning stop_requested`,
    [accountId, id],
  );
  return row?.stop_requested ?? true;
}

export async function setOwnerMessageStatus(
  db: Db,
  accountId: string,
  messageId: string,
  status: MessageStatus,
): Promise<void> {
  await db.query(
    `update public.message set status = $3 where account_id = $1 and id = $2 and author_type = 'owner'`,
    [accountId, messageId, status],
  );
}

// --- Settings used by chat ----------------------------------------------------------------------------------

export async function languageSettings(
  db: Db,
  accountId: string,
): Promise<{ ui_language: 'ar' | 'en'; answer_language: 'auto' | 'ar' | 'en' }> {
  const [row] = await db.query<{ ui_language: 'ar' | 'en'; answer_language: 'auto' | 'ar' | 'en' }>(
    `select coalesce((select app.current_ui_language()), ui_language) as ui_language, answer_language
     from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return row ?? { ui_language: 'ar', answer_language: 'auto' };
}

// --- Citations (RULE-014, FR-021) ------------------------------------------------------------------------------

export async function insertCitations(
  db: Db,
  accountId: string,
  messageId: string,
  citations: {
    kind: 'web' | 'kb' | 'document' | 'expertise' | 'mail' | 'meeting';
    title: string;
    url: string | null;
    accessedAt: Date | null;
    kbItemId: string | null;
    documentId: string | null;
    stale: boolean;
  }[],
): Promise<void> {
  for (const c of citations) {
    await db.query(
      `insert into public.message_citation (account_id, message_id, kind, title, url, accessed_at, kb_item_id,
         document_id, stale, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, clock_timestamp())`,
      [
        accountId,
        messageId,
        c.kind,
        Array.from(c.title).slice(0, 500).join(''),
        c.url && /^https?:\/\//u.test(c.url) ? c.url : null,
        c.accessedAt,
        c.kbItemId,
        c.documentId,
        c.stale,
      ],
    );
  }
}

export async function deleteCitations(db: Db, accountId: string, messageId: string): Promise<void> {
  await db.query(`delete from public.message_citation where account_id = $1 and message_id = $2`, [
    accountId,
    messageId,
  ]);
}

/**
 * Agent replies a turn already has (TD-016: a continuation skips them). Replies left `streaming` by an
 * invocation that ended are kept as incomplete first (EC-017), so they are never asked twice.
 */
/**
 * CR-009 (RULE-078): finished replies of a turn (complete or incomplete, with text) in the order they were
 * written, the first of each agent; for a retry, the retried reply.
 */
export async function checkableReplies(
  db: Db,
  accountId: string,
  turnId: string,
  retryMessageId: string | null,
): Promise<{ id: string; agent_id: string }[]> {
  return db.query<{ id: string; agent_id: string }>(
    `select id, agent_id from (
       select distinct on (m.agent_id) m.id, m.agent_id, m.created_at from public.message m
       where m.account_id = $1 and (m.turn_id = $2 or m.id = $3) and m.author_type = 'agent'
         and m.agent_id is not null and m.status in ('complete', 'incomplete') and m.content <> ''
       order by m.agent_id, m.created_at, m.id
     ) r
     order by created_at, id`,
    [accountId, turnId, retryMessageId],
  );
}

export async function turnReplies(
  db: Db,
  accountId: string,
  turnId: string,
): Promise<{ agent_id: string; round: number; content: string; status: MessageStatus }[]> {
  await db.query(
    `update public.message set status = case when content = '' then 'failed' else 'incomplete' end,
       system_code = case when content = '' then 'AI_BUSY' else 'AI_REPLY_INCOMPLETE' end
     where account_id = $1 and turn_id = $2 and author_type = 'agent' and status = 'streaming'`,
    [accountId, turnId],
  );
  return db.query(
    `select agent_id, round, content, status from public.message
     where account_id = $1 and turn_id = $2 and author_type = 'agent' and agent_id is not null
     order by created_at`,
    [accountId, turnId],
  );
}

export interface ActivityRow {
  thread_id: string;
  thread_title: string | null;
  author_type: 'owner' | 'agent';
  agent_id: string | null;
  agent_name_en: string | null;
  agent_name_ar: string | null;
  disclaimer: 'legal' | 'finance' | 'hr' | null;
  content: string;
}

/**
 * Chat activity in a period for the daily report (RULE-022, RULE-023): finished owner messages and agent
 * replies of live threads, oldest first; long texts are cut (the summary needs the gist, not everything).
 */
export async function activity(
  db: Db,
  accountId: string,
  from: Date,
  to: Date,
  limit: number,
): Promise<ActivityRow[]> {
  return db.query<ActivityRow>(
    `select m.thread_id, t.title as thread_title, m.author_type, m.agent_id, a.name_en as agent_name_en,
            a.name_ar as agent_name_ar, a.disclaimer, left(m.content, 1500) as content
     from public.message m
     join public.thread t on t.id = m.thread_id and t.trashed_at is null
     left join public.agent a on a.id = m.agent_id
     where m.account_id = $1 and m.created_at > $2 and m.created_at <= $3
       and m.author_type in ('owner', 'agent') and m.status in ('complete', 'incomplete', 'stopped')
       and m.content <> ''
     order by min(m.created_at) over (partition by m.thread_id), m.thread_id, m.created_at, m.id
     limit $4`,
    [accountId, from, to, limit],
  );
}
