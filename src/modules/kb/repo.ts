import { one, toNumber, type Db } from '@/lib/db/types';
import { isMine, rightsColumns, type RightsRow } from '@/lib/knowledge-sharing';

export type Scope = 'shared' | 'agents';
export type SourceType = 'manual' | 'daily_report' | 'upload' | 'correction' | 'chat';

export interface KbRow extends RightsRow {
  id: string;
  account_id: string;
  title: string | null;
  body: string;
  scope: Scope;
  agent_ids: string[];
  source_type: SourceType;
  source_ref: string | null;
  source_thread_id: string | null;
  /** CR-009 (RULE-076): the knowledge file the item was taken from; null after the file is purged. */
  source_document_id: string | null;
  valid_until: string | Date | null;
  stale: boolean;
  trashed_at: Date | null;
  purge_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** `stale` (RULE-019): valid_until is before today in the owner's time zone. `$now` is the clock's time. */
const kbColumns = (now: string) => `k.id, k.account_id, k.title, k.body, k.scope,
  coalesce((select array_agg(ka.agent_id order by ka.agent_id) from public.kb_item_agent ka where ka.kb_item_id = k.id), '{}')
    as agent_ids,
  k.source_type, k.source_ref, k.source_thread_id, k.source_document_id, to_char(k.valid_until, 'YYYY-MM-DD') as valid_until,
  coalesce(k.valid_until < (${now}::timestamptz at time zone coalesce(
    (select app.current_time_zone()), 'Asia/Riyadh'))::date, false)
    as stale,
  k.trashed_at, k.purge_at, k.created_at, k.updated_at, ${rightsColumns('kb_item', 'k')}`;

/**
 * RULE-016: marks the current transaction as an owner action; the database refuses kb_item inserts without it
 * (migration 20261125000000_knowledge.sql). Call only from owner-action service methods.
 */
export async function markOwnerAction(tx: Db): Promise<void> {
  await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
}

export async function find(db: Db, accountId: string, id: string, now: Date): Promise<KbRow | undefined> {
  const [row] = await db.query<KbRow>(
    `select ${kbColumns('$3')} from public.kb_item k where k.account_id = $1 and k.id = $2`,
    [accountId, id, now],
  );
  return row;
}

/** Search words as an OR text query (letters and digits only, so the tsquery syntax is always valid). */
export function orQuery(text: string): string | null {
  const words = [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [])].slice(0, 32);
  return words.length ? words.join(' | ') : null;
}

export interface ListArgs {
  accountId: string;
  now: Date;
  q: string | null;
  scope: Scope | null;
  agentId: string | null;
  stale: boolean | null;
  /** RULE-197: only the items of this knowledge file. */
  documentId: string | null;
  offset: number;
  after: { at: string; id: string } | null;
  limit: number;
}

/** The items that fit the search and the filters, without the order and the page. */
const MATCHING = `select * from (
       select ${kbColumns('$2')} from public.kb_item k
       where k.account_id = $1 and k.trashed_at is null
         and ($3::text is null
              or k.tsv @@ (to_tsquery('simple', $4) || to_tsquery('english', $4) || to_tsquery('arabic', $4))
              or k.body ilike '%' || $3 || '%' or k.title ilike '%' || $3 || '%')
         and ($5::text is null or k.scope = $5)
         and ($6::uuid is null or exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = k.id and ka.agent_id = $6))
         and ($8::uuid is null or k.source_document_id = $8)
     ) x
     where ($7::boolean is null or x.stale = $7)`;

const matching = (args: Omit<ListArgs, 'after' | 'offset' | 'limit'>) => [
  args.accountId,
  args.now,
  args.q,
  args.q ? (orQuery(args.q) ?? 'xx') : 'xx',
  args.scope,
  args.agentId,
  args.stale,
  args.documentId,
];

/** API-051: live items, newest first; `q` matches title and text (FTS in simple/English/Arabic + substring). */
export async function list(db: Db, args: ListArgs): Promise<KbRow[]> {
  return db.query<KbRow>(
    `${MATCHING} and ($9::timestamptz is null or (x.created_at, x.id) < ($9::timestamptz, $10::uuid))
     order by x.created_at desc, x.id desc limit $11 offset $12`,
    [...matching(args), args.after?.at ?? null, args.after?.id ?? null, args.limit, args.offset],
  );
}

export async function count(db: Db, args: Omit<ListArgs, 'after' | 'offset' | 'limit'>): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(`select count(*) as n from (${MATCHING}) m`, matching(args));
  return toNumber(row?.n);
}

export interface InsertArgs {
  accountId: string;
  title: string | null;
  body: string;
  scope: Scope;
  agentIds: string[];
  sourceType: SourceType;
  sourceRef: string | null;
  sourceThreadId: string | null;
  /** CR-009: an item taken from a knowledge file gets the file's access from the database (RULE-076). */
  sourceDocumentId?: string | null;
  validUntil: string | null;
  contentHash: string;
}

/** Owner action only (RULE-016): the caller must have called markOwnerAction in this transaction. */
export async function insert(tx: Db, args: InsertArgs): Promise<string> {
  const row = one(
    await tx.query<{ id: string }>(
      `insert into public.kb_item (account_id, title, body, scope, source_type, source_ref, source_thread_id,
         valid_until, content_hash, source_document_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [
        args.accountId,
        args.title,
        args.body,
        args.scope,
        args.sourceType,
        args.sourceRef,
        args.sourceThreadId,
        args.validUntil,
        args.contentHash,
        args.sourceDocumentId ?? null,
      ],
    ),
  );
  // The file's agents are copied by the database (trigger app.kb_item_file_agents, D-5).
  if (!args.sourceDocumentId) {
    await setAgents(tx, args.accountId, row.id, args.scope === 'agents' ? args.agentIds : []);
  }
  return row.id;
}

export async function setAgents(tx: Db, accountId: string, id: string, agentIds: string[]): Promise<void> {
  await tx.query(`delete from public.kb_item_agent where kb_item_id = $1 and account_id = $2`, [
    id,
    accountId,
  ]);
  if (agentIds.length === 0) return;
  await tx.query(
    `insert into public.kb_item_agent (account_id, kb_item_id, agent_id)
     select $1, $2, a.id from public.agent a where a.account_id = $1 and a.id = any($3::uuid[])`,
    [accountId, id, [...new Set(agentIds)]],
  );
}

export async function update(
  tx: Db,
  accountId: string,
  id: string,
  values: {
    title?: string | null;
    body?: string;
    scope?: Scope;
    validUntil?: string | null;
    contentHash?: string;
  },
): Promise<void> {
  await tx.query(
    `update public.kb_item set
       title = case when $3 then $4 else title end,
       body = coalesce($5, body),
       content_hash = coalesce($6, content_hash),
       scope = coalesce($7, scope),
       valid_until = case when $8 then $9::date else valid_until end
     where account_id = $1 and id = $2`,
    [
      accountId,
      id,
      values.title !== undefined,
      values.title ?? null,
      values.body ?? null,
      values.contentHash ?? null,
      values.scope ?? null,
      values.validUntil !== undefined,
      values.validUntil ?? null,
    ],
  );
}

export async function setTrashed(db: Db, accountId: string, id: string, at: Date | null): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `update public.kb_item set trashed_at = $3 where account_id = $1 and id = $2 returning id`,
    [accountId, id, at],
  );
  return rows.length;
}

/** RULE-064: permanently deletes items whose 30 days in the Trash have passed. */
export async function purgeExpired(db: Db, accountId: string, now: Date): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `delete from public.kb_item where account_id = $1 and trashed_at is not null and purge_at <= $2 returning id`,
    [accountId, now],
  );
  return rows.length;
}

/** RULE-181: one item of the Trash, at once. False: it is not in the Trash, or not this person's to delete (RULE-158). */
export async function deleteTrashed(db: Db, accountId: string, id: string): Promise<boolean> {
  const rows = await db.query(
    `delete from public.kb_item where account_id = $1 and id = $2 and trashed_at is not null returning id`,
    [accountId, id],
  );
  return rows.length > 0;
}

export interface CandidateRow {
  id: string;
  body: string;
  title: string | null;
  exact: boolean;
  sim: number;
}

/**
 * RULE-020 candidates in the same scope: live items an overlapping audience can see (shared ↔ everything;
 * agents ↔ shared items or items of one of the same agents), exact by normalised hash or similar by trigram. Only the
 * person's own items (RULE-158): what others share cannot be replaced, and is never quoted in a question.
 */
export async function candidates(
  db: Db,
  args: {
    accountId: string;
    body: string;
    hash: string;
    scope: Scope;
    agentIds: string[];
    excludeId: string | null;
  },
): Promise<CandidateRow[]> {
  return db.query<CandidateRow>(
    `select k.id, k.body, k.title, (k.content_hash = $3) as exact,
            greatest(extensions.similarity(k.body, $2), extensions.word_similarity($2, k.body)) as sim
     from public.kb_item k
     where k.account_id = $1 and ${isMine('k')} and k.trashed_at is null and ($6::uuid is null or k.id <> $6)
       and ($4 = 'shared' or k.scope = 'shared'
            or exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = k.id and ka.agent_id = any($5::uuid[])))
       and (k.content_hash = $3 or extensions.similarity(k.body, $2) >= 0.3 or extensions.word_similarity($2, k.body) >= 0.5)
     order by (k.content_hash = $3) desc, sim desc limit 5`,
    [args.accountId, args.body, args.hash, args.scope, args.agentIds, args.excludeId],
  );
}

/**
 * DEF-029 / DEV-103 (RULE-020 as changed by CR-009): a live item with exactly this content (normalised hash)
 * already taken from the same knowledge file (or from the file it replaced: its items were linked to this one,
 * RULE-077). Items stored before CR-009 that could not be linked to a file are matched by its name in the same
 * scope (and the same agents), as before. Adding such a section again is skipped silently.
 */
export async function storedFromFile(
  db: Db,
  args: {
    accountId: string;
    hash: string;
    documentId: string;
    scope: Scope;
    agentIds: string[];
    sourceRef: string;
    /** The section text: a suggestion from this same file still waiting for the owner also counts (TC-241). */
    body: string;
  },
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `select p.id from public.proposal p
     where p.account_id = $1 and p.source_document_id = $3 and p.status = 'pending' and p.text = $7
     union all
     select k.id from public.kb_item k
     where k.account_id = $1 and ${isMine('k')} and k.content_hash = $2 and k.trashed_at is null
       and (k.source_document_id = $3
            or (k.source_document_id is null and k.source_type = 'upload' and k.source_ref = $5 and k.scope = $4
                and ($4 = 'shared' or coalesce(
                      (select array_agg(ka.agent_id::text order by ka.agent_id::text) from public.kb_item_agent ka
                       where ka.kb_item_id = k.id), '{}') = $6::text[])))
     limit 1`,
    [
      args.accountId,
      args.hash,
      args.documentId,
      args.scope,
      args.sourceRef,
      sortedIds(args.agentIds),
      args.body,
    ],
  );
  return rows.length > 0;
}

/** Agent ids as a sorted, de-duplicated text array (the DEF-029 comparison key). */
export function sortedIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.toLowerCase()))].sort();
}

/**
 * DEF-029: serialises "add to knowledge" requests for one document, scope and set of agents until the end of
 * the caller's transaction (transaction-scoped, so it is safe through the transaction-mode pooler).
 */
export async function lockFromDocument(tx: Db, key: string): Promise<void> {
  await tx.query(`select pg_advisory_xact_lock(hashtext($1))`, [key]);
}

/**
 * DEF-029: a `kb.from_document` job for the same document that is still queued (including a retry or a
 * hand-over waiting to run) or running. CR-009: one per file, whatever access it had when it was started (the
 * file's current access is read for every section, RULE-076).
 */
export async function activeFromDocumentJob(
  db: Db,
  args: { accountId: string; documentId: string },
): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `select j.id from ops.job j
     where j.account_id = $1 and j.kind = 'kb.from_document' and j.status in ('queued', 'running')
       and j.payload->>'documentId' = $2
     order by j.created_at limit 1`,
    [args.accountId, args.documentId],
  );
  return rows[0]?.id ?? null;
}

export async function validAgentIds(db: Db, accountId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db.query<{ id: string }>(
    `select id from public.agent where account_id = $1 and id = any($2::uuid[])`,
    [accountId, [...new Set(ids)]],
  );
  return rows.map((r) => r.id);
}

// --- Proposals ---------------------------------------------------------------------------------------------

export type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'expired';
export type ProposalOrigin = 'daily_report' | 'correction' | 'upload' | 'chat';
/** CR-009 (RULE-078): the owner's answer to an in-chat knowledge question. */
export type Choice = 'keep_old' | 'use_new' | 'keep_both';
export type ProposalKind = 'kb_item' | 'instruction_change';
export type Flag = 'none' | 'duplicate' | 'conflict';

export interface ProposalRow {
  id: string;
  account_id: string;
  kind: ProposalKind;
  origin: ProposalOrigin;
  daily_report_id: string | null;
  number: number | null;
  text: string;
  title: string | null;
  scope: Scope | null;
  agent_ids: string[];
  target_agent_id: string | null;
  source_thread_id: string | null;
  source_ref: string | null;
  /** CR-009: the knowledge file the suggested section came from. */
  source_document_id: string | null;
  /** CR-009 (RULE-078): the owner's message with the statement, and the agent reply that shows the question. */
  source_message_id: string | null;
  answer_message_id: string | null;
  choice: Choice | null;
  valid_until: string | null;
  flag: Flag;
  related_kb_item_id: string | null;
  status: ProposalStatus;
  expires_at: Date;
  decided_at: Date | null;
  decided_via: 'web' | 'telegram' | 'teams' | null;
  resulting_kb_item_id: string | null;
  created_at: Date;
}

const PROPOSAL_COLUMNS = `id, account_id, kind, origin, daily_report_id, number, text, title, scope, agent_ids,
  target_agent_id, source_thread_id, source_ref, source_document_id, source_message_id, answer_message_id, choice,
  to_char(valid_until, 'YYYY-MM-DD') as valid_until, flag,
  related_kb_item_id, status, expires_at, decided_at, decided_via, resulting_kb_item_id, created_at`;

export interface InsertProposalArgs {
  accountId: string;
  kind: ProposalKind;
  origin: ProposalOrigin;
  text: string;
  title: string | null;
  scope: Scope | null;
  agentIds: string[];
  targetAgentId: string | null;
  sourceThreadId: string | null;
  sourceRef: string | null;
  /** CR-009: the knowledge file the section came from (it keeps the file's access, RULE-076). */
  sourceDocumentId?: string | null;
  /** CR-009 (RULE-078): in-chat questions (origin `chat`). */
  sourceMessageId?: string | null;
  answerMessageId?: string | null;
  validUntil: string | null;
  flag: Flag;
  relatedKbItemId: string | null;
  /** Daily report proposals (RULE-022): the report and the number shown in it (1..10). */
  dailyReportId?: string | null;
  number?: number | null;
  now: Date;
}

/** RULE-024: pending proposals expire 7 days after they were made. */
export const PROPOSAL_TTL_MS = 7 * 24 * 3600 * 1000;

export async function insertProposal(db: Db, a: InsertProposalArgs): Promise<string> {
  return one(
    await db.query<{ id: string }>(
      `insert into public.proposal (account_id, kind, origin, text, title, scope, agent_ids, target_agent_id,
         source_thread_id, source_ref, valid_until, flag, related_kb_item_id, created_at, expires_at,
         daily_report_id, number, source_document_id, source_message_id, answer_message_id)
       values ($1, $2, $3, $4, $5, $6, $7::uuid[], $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       returning id`,
      [
        a.accountId,
        a.kind,
        a.origin,
        a.text,
        a.title,
        a.scope,
        a.agentIds,
        a.targetAgentId,
        a.sourceThreadId,
        a.sourceRef,
        a.validUntil,
        a.flag,
        a.relatedKbItemId,
        a.now,
        new Date(a.now.getTime() + PROPOSAL_TTL_MS),
        a.dailyReportId ?? null,
        a.number ?? null,
        a.sourceDocumentId ?? null,
        a.sourceMessageId ?? null,
        a.answerMessageId ?? null,
      ],
    ),
  ).id;
}

export async function findProposal(db: Db, accountId: string, id: string): Promise<ProposalRow | undefined> {
  const [row] = await db.query<ProposalRow>(
    `select ${PROPOSAL_COLUMNS} from public.proposal where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

/** RULE-024: pending proposals past their expiry become `expired` (the hourly job comes with slice 5). */
export async function expireProposals(db: Db, accountId: string, now: Date): Promise<void> {
  await db.query(
    `update public.proposal set status = 'expired' where account_id = $1 and status = 'pending' and expires_at <= $2`,
    [accountId, now],
  );
}

export async function listProposals(
  db: Db,
  args: {
    accountId: string;
    status: ProposalStatus;
    dailyReportId: string | null;
    after: { at: string; id: string } | null;
    offset: number;
    limit: number;
  },
): Promise<ProposalRow[]> {
  return db.query<ProposalRow>(
    `select ${PROPOSAL_COLUMNS} from public.proposal
     where account_id = $1 and status = $2 and ($3::uuid is null or daily_report_id = $3)
       and ($4::timestamptz is null or (created_at, id) < ($4::timestamptz, $5::uuid))
     order by created_at desc, id desc limit $6 offset $7`,
    [
      args.accountId,
      args.status,
      args.dailyReportId,
      args.after?.at ?? null,
      args.after?.id ?? null,
      args.limit,
      args.offset,
    ],
  );
}

export async function countProposals(
  db: Db,
  args: { accountId: string; status: ProposalStatus; dailyReportId: string | null },
): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(
    `select count(*) as n from public.proposal
     where account_id = $1 and status = $2 and ($3::uuid is null or daily_report_id = $3)`,
    [args.accountId, args.status, args.dailyReportId],
  );
  return toNumber(row?.n);
}

/** RULE-025: first decision wins. Returns the updated row, or undefined when it was no longer pending. */
export async function decide(
  tx: Db,
  args: {
    accountId: string;
    id: string;
    status: 'accepted' | 'rejected';
    now: Date;
    /** Where the owner decided (RULE-025: the first decision wins on any channel). */
    via?: 'web' | 'telegram' | 'teams';
    /** CR-009 (RULE-078): the answer to an in-chat question. */
    choice?: Choice | null;
  },
): Promise<ProposalRow | undefined> {
  const [row] = await tx.query<ProposalRow>(
    `update public.proposal set status = $3, decided_at = $4, decided_via = $5, choice = $6
     where account_id = $1 and id = $2 and status = 'pending' and expires_at > $4
     returning ${PROPOSAL_COLUMNS}`,
    [args.accountId, args.id, args.status, args.now, args.via ?? 'web', args.choice ?? null],
  );
  return row;
}

export async function setResult(tx: Db, accountId: string, id: string, kbItemId: string): Promise<void> {
  await tx.query(`update public.proposal set resulting_kb_item_id = $3 where account_id = $1 and id = $2`, [
    accountId,
    id,
    kbItemId,
  ]);
}

export async function pendingIds(
  db: Db,
  args: { accountId: string; dailyReportId: string | null; ids: string[] | null },
): Promise<{ id: string; status: ProposalStatus }[]> {
  return db.query<{ id: string; status: ProposalStatus }>(
    `select id, status from public.proposal
     where account_id = $1 and ($2::uuid is null or daily_report_id = $2)
       and ($3::uuid[] is null or id = any($3::uuid[]))
       and ($3::uuid[] is not null or status = 'pending')
     order by created_at`,
    [args.accountId, args.dailyReportId, args.ids],
  );
}

/** RULE-072 (EC-063): decided proposals are deleted 90 days after the decision; their KB items stay. */
export async function purgeDecidedProposals(db: Db, accountId: string, before: Date): Promise<number> {
  const rows = await db.query(
    `delete from public.proposal
     where account_id = $1 and status in ('accepted', 'rejected') and decided_at <= $2 returning id`,
    [accountId, before],
  );
  return rows.length;
}

/** The person's own live items whose validity date has passed (RULE-019), for the daily report (RULE-022). */
export async function staleItems(
  db: Db,
  accountId: string,
  now: Date,
  limit: number,
): Promise<{ id: string; title: string | null; body: string; valid_until: string }[]> {
  return db.query(
    `select k.id, k.title, left(k.body, 200) as body, to_char(k.valid_until, 'YYYY-MM-DD') as valid_until
     from public.kb_item k
     where k.account_id = $1 and ${isMine('k')} and k.trashed_at is null and k.valid_until is not null
       and k.valid_until < ($2::timestamptz at time zone coalesce(
         (select app.current_time_zone()), 'Asia/Riyadh'))::date
     order by k.valid_until, k.id limit $3`,
    [accountId, now, limit],
  );
}

/** Proposals of one daily report in report order (API-061). */
export async function reportProposals(db: Db, accountId: string, reportId: string): Promise<ProposalRow[]> {
  return db.query<ProposalRow>(
    `select ${PROPOSAL_COLUMNS} from public.proposal
     where account_id = $1 and daily_report_id = $2 order by number, created_at`,
    [accountId, reportId],
  );
}

// --- In-chat knowledge questions (CR-009, RULE-078) ------------------------------------------------------------

/** A question line of a reply's card: the proposal and the text of the item it was compared with. */
export interface QuestionRow extends ProposalRow {
  existing_text: string | null;
}

/**
 * The questions shown under these agent replies, in the order they were asked (oldest first). The text of the
 * compared item is read even when it is in the Trash (Use new moved it there).
 */
export async function questionsFor(db: Db, accountId: string, messageIds: string[]): Promise<QuestionRow[]> {
  if (messageIds.length === 0) return [];
  return db.query<QuestionRow>(
    `select p.id, p.account_id, p.kind, p.origin, p.daily_report_id, p.number, p.text, p.title, p.scope,
            p.agent_ids, p.target_agent_id, p.source_thread_id, p.source_ref, p.source_document_id,
            p.source_message_id, p.answer_message_id, p.choice, to_char(p.valid_until, 'YYYY-MM-DD') as valid_until,
            p.flag, p.related_kb_item_id, p.status, p.expires_at, p.decided_at, p.decided_via,
            p.resulting_kb_item_id, p.created_at, k.body as existing_text
     from public.proposal p
     left join public.kb_item k on k.id = p.related_kb_item_id and k.account_id = p.account_id
     where p.account_id = $1 and p.origin = 'chat' and p.answer_message_id = any($2::uuid[])
     order by p.created_at, p.id`,
    [accountId, messageIds],
  );
}

/**
 * OQ-19 (CR-009): whether a text repeats an in-chat question still waiting for the owner (same text, or at least
 * `minSimilarity` similar), so the daily report does not propose it again.
 */
export async function askedInChat(
  db: Db,
  accountId: string,
  text: string,
  minSimilarity: number,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `select p.id from public.proposal p
     where p.account_id = $1 and p.origin = 'chat' and p.status = 'pending'
       and (p.text = $2 or extensions.similarity(p.text, $2) >= $3)
     limit 1`,
    [accountId, text, minSimilarity],
  );
  return rows.length > 0;
}

/** Whether the owner's message was already checked (a repeated `kb.chat_check` run does nothing). */
export async function messageChecked(db: Db, accountId: string, messageId: string): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `select id from public.proposal where account_id = $1 and origin = 'chat' and source_message_id = $2 limit 1`,
    [accountId, messageId],
  );
  return rows.length > 0;
}

/** Whether any own live item exists that one of these agents may use (RULE-017): no item, nothing to check. */
export async function anyItemFor(db: Db, accountId: string, agentIds: string[]): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `select k.id from public.kb_item k
     where k.account_id = $1 and ${isMine('k')} and k.trashed_at is null
       and (k.scope = 'shared'
            or exists (select 1 from public.kb_item_agent ka where ka.kb_item_id = k.id and ka.agent_id = any($2::uuid[])))
     limit 1`,
    [accountId, agentIds],
  );
  return rows.length > 0;
}
