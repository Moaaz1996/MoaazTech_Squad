import type { Db } from '@/lib/db/types';
import { one } from '@/lib/db/types';

export type DocumentStatus = 'awaiting_upload' | 'processing' | 'ready' | 'no_text' | 'rejected' | 'failed';
export type NoTextReason = 'scanned_unreadable' | 'model_cannot_read_images';

export interface DocumentRow {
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
  purpose: 'context' | 'knowledge';
  page_count: number | null;
  trashed_at: Date | null;
  purge_at: Date | null;
  created_at: Date;
}

const COLUMNS = `id, account_id, sha256, filename, mime_type, size_bytes, storage_key, text_key, status,
  rejection_reason, no_text_reason, purpose, page_count, trashed_at, purge_at, created_at`;

export async function find(db: Db, accountId: string, id: string): Promise<DocumentRow | undefined> {
  const [row] = await db.query<DocumentRow>(
    `select ${COLUMNS} from public.document where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function findBySha(db: Db, accountId: string, sha256: string): Promise<DocumentRow | undefined> {
  const [row] = await db.query<DocumentRow>(
    `select ${COLUMNS} from public.document where account_id = $1 and sha256 = $2`,
    [accountId, sha256],
  );
  return row;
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
    purpose: 'context' | 'knowledge';
  },
): Promise<DocumentRow> {
  return one(
    await db.query<DocumentRow>(
      `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, purpose)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning ${COLUMNS}`,
      [
        args.id,
        args.accountId,
        args.sha256,
        args.filename,
        args.mimeType,
        args.sizeBytes,
        args.storageKey,
        args.purpose,
      ],
    ),
  );
}

export async function reopen(
  db: Db,
  accountId: string,
  id: string,
  values: { filename: string; mimeType: string; sizeBytes: number; purpose: 'context' | 'knowledge' },
): Promise<void> {
  await db.query(
    `update public.document set filename = $3, mime_type = $4, size_bytes = $5, purpose = $6,
       status = 'awaiting_upload', rejection_reason = null, no_text_reason = null, trashed_at = null
     where account_id = $1 and id = $2`,
    [accountId, id, values.filename, values.mimeType, values.sizeBytes, values.purpose],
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
    purpose?: 'context' | 'knowledge';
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
  if (values.purpose !== undefined) add('purpose', values.purpose);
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

export async function list(
  db: Db,
  args: { accountId: string; after: { at: string; id: string } | null; limit: number },
): Promise<DocumentRow[]> {
  return db.query<DocumentRow>(
    `select ${COLUMNS} from public.document
     where account_id = $1 and trashed_at is null
       and ($2::timestamptz is null or (created_at, id) < ($2::timestamptz, $3::uuid))
     order by created_at desc, id desc limit $4`,
    [args.accountId, args.after?.at ?? null, args.after?.id ?? null, args.limit],
  );
}

export async function setTrashed(db: Db, accountId: string, id: string, at: Date | null): Promise<void> {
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
  purpose: 'context' | 'knowledge';
  /** A replacement upload whose `document.replace` job is still queued or running. */
  pending_replacement: boolean;
}

/** Live (not trashed) documents of the account, oldest first; the caller compares the normalised names. */
export async function liveNames(db: Db, accountId: string): Promise<LiveName[]> {
  return db.query<LiveName>(
    `select d.id, d.filename, d.status, d.purpose,
            exists (select 1 from ops.job j
                    where j.account_id = d.account_id and j.kind = $2 and j.status in ('queued', 'running')
                      and j.payload->>'documentId' = d.id::text) as pending_replacement
     from public.document d
     where d.account_id = $1 and d.trashed_at is null
     order by d.created_at, d.id`,
    [accountId, REPLACE_JOB_KIND],
  );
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
