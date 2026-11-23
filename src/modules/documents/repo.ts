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
