import { toNumber, type Db } from '@/lib/db/types';
import { isMine, rightsColumns, type RightsRow } from '@/lib/knowledge-sharing';

export type DocumentStatus = 'awaiting_upload' | 'processing' | 'ready' | 'no_text' | 'rejected' | 'failed';
export type NoTextReason = 'scanned_unreadable' | 'model_cannot_read_images';
export type Purpose = 'context' | 'knowledge';
export type AccessScope = 'shared' | 'agents';

export interface DocumentRow extends RightsRow {
  id: string;
  account_id: string;
  sha256: string;
  filename: string;
  mime_type: string;
  size_bytes: string | number;
  storage_key: string;
  text_key: string | null;
  status: DocumentStatus;
  rejection_reason: string | null;
  no_text_reason: NoTextReason | null;
  purpose: Purpose;
  /** CR-009 (RULE-074): the conversation of a chat attachment; null for a knowledge file. */
  thread_id: string | null;
  /** CR-009 (RULE-076): the access of a knowledge file and its agents (sorted). */
  access_scope: AccessScope;
  agent_ids: string[];
  /** CR-009: live knowledge items taken from this file. */
  kb_item_count: number | string;
  /** CR-035: only for the person who made the copy (row rules). */
  source: 'microsoft' | 'google' | null;
  page_count: number | null;
  trashed_at: Date | null;
  purge_at: Date | null;
  created_at: Date;
}

const COLUMNS = `d.id, d.account_id, d.sha256, d.filename, d.mime_type, d.size_bytes, d.storage_key, d.text_key,
  d.status, d.rejection_reason, d.no_text_reason, d.purpose, d.thread_id, d.access_scope,
  array(select da.agent_id from public.document_agent da where da.document_id = d.id order by da.agent_id) as agent_ids,
  (select count(*) from public.kb_item k where k.source_document_id = d.id and k.trashed_at is null) as kb_item_count,
  (select s.provider from public.document_source s where s.document_id = d.id) as source,
  d.page_count, d.trashed_at, d.purge_at, d.created_at, ${rightsColumns('document', 'd')}`;

export async function find(db: Db, accountId: string, id: string): Promise<DocumentRow | undefined> {
  const [row] = await db.query<DocumentRow>(
    `select ${COLUMNS} from public.document d where d.account_id = $1 and d.id = $2`,
    [accountId, id],
  );
  return row;
}

/** RULE-011 / EC-067 (CR-009): an identical knowledge file of this person (RULE-158: never somebody else's). */
export async function findKnowledgeBySha(
  db: Db,
  accountId: string,
  sha256: string,
): Promise<DocumentRow | undefined> {
  const [row] = await db.query<DocumentRow>(
    `select ${COLUMNS} from public.document d
     where d.account_id = $1 and ${isMine('d')} and d.sha256 = $2 and d.purpose = 'knowledge'`,
    [accountId, sha256],
  );
  return row;
}

/** RULE-011 / EC-067 (CR-009): an identical chat attachment of the same conversation. */
export async function findAttachmentBySha(
  db: Db,
  accountId: string,
  threadId: string,
  sha256: string,
): Promise<DocumentRow | undefined> {
  const [row] = await db.query<DocumentRow>(
    `select ${COLUMNS} from public.document d
     where d.account_id = $1 and d.thread_id = $2 and d.sha256 = $3 and d.purpose = 'context'`,
    [accountId, threadId, sha256],
  );
  return row;
}

/** RULE-074: the conversation a chat attachment is uploaded to must be live. */
export async function liveThreadExists(db: Db, accountId: string, threadId: string): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.thread where account_id = $1 and id = $2 and trashed_at is null`,
    [accountId, threadId],
  );
  return rows.length > 0;
}

export async function insert(
  db: Db,
  args: {
    id: string;
    accountId: string;
    sha256: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    purpose: Purpose;
    threadId: string | null;
  },
): Promise<void> {
  await db.query(
    `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, purpose,
       thread_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      args.id,
      args.accountId,
      args.sha256,
      args.filename,
      args.mimeType,
      args.sizeBytes,
      args.storageKey,
      args.purpose,
      args.threadId,
    ],
  );
}

export async function reopen(
  db: Db,
  accountId: string,
  id: string,
  values: { filename: string; mimeType: string; sizeBytes: number },
): Promise<void> {
  await db.query(
    `update public.document set filename = $3, mime_type = $4, size_bytes = $5,
       status = 'awaiting_upload', rejection_reason = null, no_text_reason = null, trashed_at = null
     where account_id = $1 and id = $2`,
    [accountId, id, values.filename, values.mimeType, values.sizeBytes],
  );
}

export async function update(
  db: Db,
  accountId: string,
  id: string,
  values: {
    status?: DocumentStatus;
    rejectionReason?: string | null;
    noTextReason?: NoTextReason | null;
    textKey?: string | null;
    pageCount?: number | null;
    processingStartedAt?: Date | null;
  },
): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [accountId, id];
  const add = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (values.status !== undefined) add('status', values.status);
  if (values.rejectionReason !== undefined) add('rejection_reason', values.rejectionReason);
  if (values.noTextReason !== undefined) add('no_text_reason', values.noTextReason);
  if (values.textKey !== undefined) add('text_key', values.textKey);
  if (values.pageCount !== undefined) add('page_count', values.pageCount);
  if (values.processingStartedAt !== undefined) add('processing_started_at', values.processingStartedAt);
  if (sets.length === 0) return;
  await db.query(`update public.document set ${sets.join(', ')} where account_id = $1 and id = $2`, params);
}

export async function replaceChunks(db: Db, accountId: string, id: string, chunks: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(`delete from public.document_chunk where account_id = $1 and document_id = $2`, [
      accountId,
      id,
    ]);
    for (const [i, content] of chunks.entries()) {
      await tx.query(
        `insert into public.document_chunk (account_id, document_id, chunk_no, content) values ($1, $2, $3, $4)`,
        [accountId, id, i, content],
      );
    }
  });
}

export async function chunks(db: Db, accountId: string, id: string): Promise<string[]> {
  const rows = await db.query<{ content: string }>(
    `select content from public.document_chunk where account_id = $1 and document_id = $2 order by chunk_no`,
    [accountId, id],
  );
  return rows.map((r) => r.content);
}

/** API-049 (CR-009): live knowledge files, or the attachments of one conversation; newest first. */
export async function list(
  db: Db,
  args: {
    accountId: string;
    purpose: Purpose;
    threadId: string | null;
    after: { at: string; id: string } | null;
    offset: number;
    limit: number;
  },
): Promise<DocumentRow[]> {
  return db.query<DocumentRow>(
    `select ${COLUMNS} from public.document d
     where d.account_id = $1 and d.trashed_at is null and d.purpose = $5
       and ($6::uuid is null or d.thread_id = $6)
       and ($2::timestamptz is null or (d.created_at, d.id) < ($2::timestamptz, $3::uuid))
     order by d.created_at desc, d.id desc limit $4 offset $7`,
    [
      args.accountId,
      args.after?.at ?? null,
      args.after?.id ?? null,
      args.limit,
      args.purpose,
      args.threadId,
      args.offset,
    ],
  );
}

export async function count(
  db: Db,
  args: { accountId: string; purpose: Purpose; threadId: string | null },
): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(
    `select count(*) as n from public.document d
     where d.account_id = $1 and d.trashed_at is null and d.purpose = $2 and ($3::uuid is null or d.thread_id = $3)`,
    [args.accountId, args.purpose, args.threadId],
  );
  return toNumber(row?.n);
}

/** RULE-197: the live knowledge files, to choose one as a filter. */
export async function names(db: Db, accountId: string): Promise<{ id: string; name: string }[]> {
  return db.query<{ id: string; name: string }>(
    `select id, filename as name from public.document
     where account_id = $1 and trashed_at is null and purpose = 'knowledge' order by lower(filename), id`,
    [accountId],
  );
}

// --- CR-009: agent access per knowledge file (RULE-076) -----------------------------------------------------

/** Existing agents of the account among `ids`. */
export async function validAgentIds(db: Db, accountId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db.query<{ id: string }>(
    `select id from public.agent where account_id = $1 and id = any($2::uuid[])`,
    [accountId, [...new Set(ids)]],
  );
  return rows.map((r) => r.id);
}

/**
 * Sets a file's access. The database copies it to every item taken from the file and to its pending
 * suggestions in the same transaction (trigger app.sync_document_access).
 */
export async function setAccess(
  tx: Db,
  accountId: string,
  id: string,
  access: { scope: AccessScope; agentIds: string[] },
): Promise<void> {
  const agentIds = access.scope === 'agents' ? [...new Set(access.agentIds)] : [];
  // DEF-030 (EC-074): lock the file first so concurrent access changes run one after another. Without it two
  // transactions interleave their delete/insert on document_agent and the items can end up unlike the file.
  await tx.query(`select 1 from public.document where account_id = $1 and id = $2 for update`, [
    accountId,
    id,
  ]);
  await tx.query(
    `delete from public.document_agent
     where account_id = $1 and document_id = $2 and not (agent_id = any($3::uuid[]))`,
    [accountId, id, agentIds],
  );
  await tx.query(
    `insert into public.document_agent (document_id, agent_id, account_id)
     select $2, a.id, $1 from public.agent a where a.account_id = $1 and a.id = any($3::uuid[])
     on conflict do nothing`,
    [accountId, id, agentIds],
  );
  await tx.query(`update public.document set access_scope = $3 where account_id = $1 and id = $2`, [
    accountId,
    id,
    access.scope,
  ]);
}

/** How many items (live or in the Trash) and pending suggestions follow the file's access. */
export async function accessFollowers(
  db: Db,
  accountId: string,
  id: string,
): Promise<{ items: number; proposals: number }> {
  const [row] = await db.query<{ items: number | string; proposals: number | string }>(
    `select (select count(*) from public.kb_item where account_id = $1 and source_document_id = $2) as items,
            (select count(*) from public.proposal where account_id = $1 and source_document_id = $2
               and kind = 'kb_item' and status = 'pending') as proposals`,
    [accountId, id],
  );
  return { items: Number(row?.items ?? 0), proposals: Number(row?.proposals ?? 0) };
}

/**
 * RULE-077 (CR-009 §3.5): the knowledge of a replaced file stays and is linked to the file that took its name
 * (items live or in the Trash, and pending suggestions). Items then follow the new file's access.
 */
export async function relinkKnowledge(
  tx: Db,
  accountId: string,
  fromId: string,
  toId: string,
): Promise<void> {
  await tx.query(
    `update public.kb_item set source_document_id = $3 where account_id = $1 and source_document_id = $2`,
    [accountId, fromId, toId],
  );
  await tx.query(
    `update public.proposal set source_document_id = $3
     where account_id = $1 and source_document_id = $2 and status = 'pending'`,
    [accountId, fromId, toId],
  );
}

/** CR-014 (EC-087, EC-089): the file takes the spelling of the name it was added under. */
export async function rename(db: Db, accountId: string, id: string, filename: string): Promise<void> {
  await db.query(`update public.document set filename = $3 where account_id = $1 and id = $2`, [
    accountId,
    id,
    filename,
  ]);
}

export async function setTrashed(db: Db, accountId: string, id: string, at: Date | null): Promise<void> {
  // RULE-075: chat attachments move only with their conversation (a database trigger refuses it otherwise).
  await db.query(`update public.document set trashed_at = $3 where account_id = $1 and id = $2`, [
    accountId,
    id,
    at,
  ]);
}

/** RULE-064: rows past their 30 days in the Trash; returns the storage keys to delete. */
export async function purgeExpired(
  db: Db,
  accountId: string,
  now: Date,
): Promise<{ storage_key: string; text_key: string | null }[]> {
  return db.query<{ storage_key: string; text_key: string | null }>(
    `delete from public.document where account_id = $1 and trashed_at is not null and purge_at <= $2
     returning storage_key, text_key`,
    [accountId, now],
  );
}

/** RULE-181: holds a knowledge file of the Trash until the end of the transaction, so nobody restores it meanwhile; undefined: not there. */
export async function lockTrashed(
  tx: Db,
  accountId: string,
  id: string,
): Promise<{ storage_key: string; text_key: string | null } | undefined> {
  const [row] = await tx.query<{ storage_key: string; text_key: string | null }>(
    `select storage_key, text_key from public.document
     where account_id = $1 and id = $2 and trashed_at is not null and purpose = 'knowledge' for update`,
    [accountId, id],
  );
  return row;
}

export async function deleteTrashed(tx: Db, accountId: string, id: string): Promise<void> {
  await tx.query(
    `delete from public.document where account_id = $1 and id = $2 and trashed_at is not null and purpose = 'knowledge'`,
    [accountId, id],
  );
}

// --- ENH-005: one live document per file name ------------------------------------------------------------------

/** Job kind that waits for a replacement upload (ENH-005); its payload names the new document. */
export const REPLACE_JOB_KIND = 'document.replace';

/**
 * ENH-005: serialises every check-and-claim of one file name in one account (upload start, restore, the end of
 * a replacement). Transaction-scoped, so it is safe through the transaction-mode pooler (as in DEF-029).
 */
export async function lockName(tx: Db, key: string): Promise<void> {
  await tx.query(`select pg_advisory_xact_lock(hashtext($1))`, [key]);
}

export interface LiveName {
  id: string;
  filename: string;
  status: DocumentStatus;
  purpose: Purpose;
  /** A replacement upload whose `document.replace` job is still queued or running. */
  pending_replacement: boolean;
}

/**
 * Live (not trashed) documents of one person (default: the person of the request), oldest first; the caller compares
 * the normalised names.
 */
export async function liveNames(db: Db, accountId: string, ownerId?: string): Promise<LiveName[]> {
  return db.query<LiveName>(
    `select d.id, d.filename, d.status, d.purpose,
            exists (select 1 from ops.job j
                    where j.account_id = d.account_id and j.kind = $2 and j.status in ('queued', 'running')
                      and j.payload->>'documentId' = d.id::text) as pending_replacement
     from public.document d
     where d.account_id = $1 and d.owner_user_id = coalesce($3::uuid, (select app.current_user_id()))
       and d.trashed_at is null
     order by d.created_at, d.id`,
    [accountId, REPLACE_JOB_KIND, ownerId ?? null],
  );
}

/** EC-224: somebody else shares a file with this name with the whole team. */
export async function teamNameTaken(db: Db, id: string): Promise<boolean> {
  const [row] = await db.query<{ taken: boolean }>(`select app.team_file_name_taken($1) as taken`, [id]);
  return row?.taken === true;
}

/** Queued replacement jobs of a document that are no longer needed (finished, or superseded). */
export async function cancelReplaceJobs(
  db: Db,
  accountId: string,
  documentId: string,
  now: Date,
): Promise<void> {
  await db.query(
    `update ops.job set status = 'cancelled', updated_at = $4
     where account_id = $1 and kind = $2 and status = 'queued' and payload->>'documentId' = $3`,
    [accountId, REPLACE_JOB_KIND, documentId, now],
  );
}

/** A failed replacement is cleared away soon, once the owner has had time to see why it failed. */
export async function rescheduleReplaceJobs(
  db: Db,
  args: { accountId: string; documentId: string; at: Date; now: Date },
): Promise<void> {
  await db.query(
    `update ops.job set run_at = least(run_at, $4), updated_at = $5
     where account_id = $1 and kind = $2 and status = 'queued' and payload->>'documentId' = $3`,
    [args.accountId, REPLACE_JOB_KIND, args.documentId, args.at, args.now],
  );
}
