import { toNumber, type Db } from '@/lib/db/types';
import { AppError, isAppError } from '@/lib/errors';
import { decodeCursor, encodeCursor, pagingOf, refuseBoth, type Paging } from '@/lib/pagination';
import type { Clock } from '@/lib/time/clock';

/**
 * The Trash (API-106, API-107; RULE-008, RULE-064): threads (slice 3), Knowledge Base items and documents
 * (slice 4); notes, tasks and meetings (slice 6); daily reports (CR-044). Items stay 30 days, then are deleted for good.
 */
export type TrashType = 'thread' | RestorableType;
export type RestorableType = 'kb_item' | 'document' | 'note' | 'task' | 'meeting' | 'report';

export interface TrashItem {
  type: TrashType;
  id: string;
  title: string;
  trashedAt: string;
  purgeAt: string;
}

/** ENH-005: `replace` lets a restored document take back its name from the live document that holds it. */
export interface RestoreOptions {
  replace?: boolean;
}

/** API-115 (CR-012, RULE-082): one result per distinct item. */
export type BulkRestoreStatus = 'restored' | 'not_found' | 'gone' | 'name_exists' | 'conflict';

export interface BulkRestoreItemResult {
  type: TrashType;
  id: string;
  status: BulkRestoreStatus;
  /** For `name_exists`: the live knowledge file that holds the name. */
  existingDocument?: { id: string; name: string } | null;
}

export interface BulkRestoreResult {
  restored: number;
  results: BulkRestoreItemResult[];
}

/** API-276 (CR-040, RULE-183): `not_found`: no longer in the Trash (EC-370); `failed`: still there, can be tried again (EC-371). */
export interface BulkDeleteResult {
  deleted: number;
  results: { type: TrashType; id: string; status: 'deleted' | 'not_found' | 'failed' }[];
}

/** The per-item outcome of a single restore error (API-039 / API-107 codes → API-115 statuses). */
const STATUS_OF: Partial<Record<string, BulkRestoreStatus>> = {
  NOT_FOUND: 'not_found',
  GONE: 'gone',
  DOCUMENT_NAME_EXISTS: 'name_exists',
  CONFLICT: 'conflict',
};

export interface TrashDeps {
  db: Db;
  clock: Clock;
  /** Permanent deletes of expired items (each module deletes its own rows and files). */
  purge: ((accountId: string) => Promise<void>)[];
  restore: Partial<
    Record<RestorableType, (accountId: string, id: string, options: RestoreOptions) => Promise<void>>
  >;
  /** API-274 (RULE-181): each module deletes one of its own items of the Trash, as after 30 days; not in the Trash: 404. */
  deleteNow: Record<TrashType, (accountId: string, id: string) => Promise<void>>;
  /** API-039: a conversation comes back with its chat attachments (RULE-075). */
  restoreThread?: (accountId: string, id: string) => Promise<void>;
}

/** RULE-158: deleted knowledge is listed for the person who added it and, if it was shared, for the owner and admins. */
const KNOWLEDGE_MANAGERS = `and (owner_user_id = (select app.current_user_id())
             or (select app.current_member_role()) in ('owner', 'admin'))`;

/** Everything in the Trash of account $1 that the person may see. */
const IN_TRASH = `
  select 'thread' as type, id, title, trashed_at, purge_at from public.thread
    where account_id = $1 and trashed_at is not null
  union all
  select 'kb_item', id, coalesce(title, left(body, 80)), trashed_at, purge_at from public.kb_item
    where account_id = $1 and trashed_at is not null ${KNOWLEDGE_MANAGERS}
  union all
  select 'document', id, filename, trashed_at, purge_at from public.document
    where account_id = $1 and trashed_at is not null and purpose = 'knowledge' ${KNOWLEDGE_MANAGERS}
  union all
  select 'note', id, left(body, 80), trashed_at, purge_at from public.note
    where account_id = $1 and trashed_at is not null
  union all
  select 'task', id, title, trashed_at, purge_at from public.task
    where account_id = $1 and trashed_at is not null
  union all
  select 'meeting', id, coalesce(title, ''), trashed_at, purge_at from public.meeting
    where account_id = $1 and trashed_at is not null
  union all
  select 'report', id, report_date::text, trashed_at, purge_at from public.daily_report
    where account_id = $1 and trashed_at is not null and erased_at is null`;

/** RULE-196: the Trash of the page Knowledge has the files and the items. */
const KNOWLEDGE: readonly TrashType[] = ['kb_item', 'document'];

export class TrashService {
  constructor(private readonly deps: TrashDeps) {}

  /** RULE-008 / RULE-064: everything past its 30 days in the Trash is deleted (nightly job). */
  async purgeExpired(accountId: string): Promise<void> {
    for (const purge of this.deps.purge) await purge(accountId);
  }

  async list(
    accountId: string,
    query: { type?: TrashType | 'knowledge'; cursor?: string; page?: number; limit: number },
  ): Promise<{ items: TrashItem[]; nextCursor: string | null; paging?: Paging }> {
    refuseBoth(query);
    const { db, clock } = this.deps;
    for (const purge of this.deps.purge) await purge(accountId);
    let after: { at: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      const { at, id } = decodeCursor(query.cursor);
      if (typeof at !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(at))) {
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
        });
      }
      after = { at, id };
    }
    const now = clock.now();
    const types = query.type === 'knowledge' ? KNOWLEDGE : query.type ? [query.type] : null;
    let paging: Paging | undefined;
    if (query.page !== undefined) {
      const [row] = await db.query<{ n: unknown }>(
        `select count(*) as n from (${IN_TRASH}) t where purge_at > $2 and ($3::text[] is null or type = any($3))`,
        [accountId, now, types],
      );
      paging = pagingOf(query.page, query.limit, toNumber(row?.n));
    }
    const rows = await db.query<{
      type: TrashType;
      id: string;
      title: string | null;
      trashed_at: Date;
      purge_at: Date;
    }>(
      `select * from (${IN_TRASH}) t
       where purge_at > $2 and ($3::text[] is null or type = any($3))
         and ($4::timestamptz is null or (trashed_at, id) < ($4::timestamptz, $5::uuid))
       order by trashed_at desc, id desc limit $6 offset $7`,
      [
        accountId,
        now,
        types,
        after?.at ?? null,
        after?.id ?? null,
        query.limit + 1,
        paging ? (paging.page - 1) * query.limit : 0,
      ],
    );
    const items = rows.slice(0, query.limit).map((r) => ({
      type: r.type,
      id: r.id,
      title: r.title ?? '',
      trashedAt: new Date(r.trashed_at).toISOString(),
      purgeAt: new Date(r.purge_at).toISOString(),
    }));
    const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last ? encodeCursor({ at: new Date(last.trashed_at).toISOString(), id: last.id }) : null,
      ...(paging && { paging }),
    };
  }

  /** API-107. A type without a restore function answers 404. */
  async restore(
    accountId: string,
    type: RestorableType,
    id: string,
    options: RestoreOptions = {},
  ): Promise<void> {
    const restore = this.deps.restore[type];
    if (!restore) throw new AppError('NOT_FOUND');
    await restore(accountId, id, options);
  }

  /** API-274 (CR-038, RULE-181): "Delete for good" for one item. */
  async deleteForGood(accountId: string, type: TrashType, id: string): Promise<void> {
    await this.deps.deleteNow[type](accountId, id);
  }

  /**
   * API-276 (CR-040, RULE-183): up to 50 items, each on its own as API-274, so one failure does not stop the others. A repeated item is
   * deleted once. Unexpected errors are not swallowed.
   */
  async deleteMany(
    accountId: string,
    items: readonly { type: TrashType; id: string }[],
  ): Promise<BulkDeleteResult> {
    const distinct = new Map(items.map(({ type, id }) => [`${type}:${id.toLowerCase()}`, { type, id }]));
    const results: BulkDeleteResult['results'] = [];
    for (const item of distinct.values()) {
      try {
        await this.deleteForGood(accountId, item.type, item.id);
        results.push({ ...item, status: 'deleted' });
      } catch (error) {
        const code = isAppError(error) ? error.code : null;
        if (code !== 'NOT_FOUND' && code !== 'SERVICE_UNAVAILABLE') throw error;
        results.push({ ...item, status: code === 'NOT_FOUND' ? 'not_found' : 'failed' });
      }
    }
    return { deleted: results.filter((r) => r.status === 'deleted').length, results };
  }

  /**
   * API-115 (CR-012, RULE-082, D-8): restores up to 50 items, each on its own with the same service as API-039 or
   * API-107 (so one failure does not stop the others). A repeated item is restored once; a knowledge file whose
   * name is taken is never replaced here. Unexpected errors are not swallowed.
   */
  async restoreMany(
    accountId: string,
    items: readonly { type: TrashType; id: string }[],
  ): Promise<BulkRestoreResult> {
    const seen = new Set<string>();
    const results: BulkRestoreItemResult[] = [];
    for (const item of items) {
      const key = `${item.type}:${item.id.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        if (item.type === 'thread') {
          if (!this.deps.restoreThread) throw new AppError('NOT_FOUND');
          await this.deps.restoreThread(accountId, item.id);
        } else await this.restore(accountId, item.type, item.id, { replace: false });
        results.push({ type: item.type, id: item.id, status: 'restored' });
      } catch (error) {
        const status = isAppError(error) ? STATUS_OF[error.code] : undefined;
        if (!status) throw error;
        const result: BulkRestoreItemResult = { type: item.type, id: item.id, status };
        if (status === 'name_exists') {
          const holder = (error as AppError).extensions?.existingDocument as
            { id: string; filename: string } | undefined;
          result.existingDocument = holder ? { id: holder.id, name: holder.filename } : null;
        }
        results.push(result);
      }
    }
    return { restored: results.filter((r) => r.status === 'restored').length, results };
  }
}
