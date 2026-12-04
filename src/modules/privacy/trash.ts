import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { decodeCursor, encodeCursor } from '@/lib/pagination';
import type { Clock } from '@/lib/time/clock';

/**
 * The Trash (API-106, API-107; RULE-008, RULE-064): threads (slice 3), Knowledge Base items and documents
 * (slice 4); notes, tasks and meetings (slice 6). Items stay 30 days, then are deleted for good.
 */
export type TrashType = 'thread' | 'kb_item' | 'document' | 'note' | 'task' | 'meeting';
export type RestorableType = 'kb_item' | 'document' | 'note' | 'task' | 'meeting';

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

export interface TrashDeps {
  db: Db;
  clock: Clock;
  /** Permanent deletes of expired items (each module deletes its own rows and files). */
  purge: ((accountId: string) => Promise<void>)[];
  restore: Partial<
    Record<RestorableType, (accountId: string, id: string, options: RestoreOptions) => Promise<void>>
  >;
}

export class TrashService {
  constructor(private readonly deps: TrashDeps) {}

  /** RULE-008 / RULE-064: everything past its 30 days in the Trash is deleted (nightly job). */
  async purgeExpired(accountId: string): Promise<void> {
    for (const purge of this.deps.purge) await purge(accountId);
  }

  async list(
    accountId: string,
    query: { cursor?: string; limit: number },
  ): Promise<{ items: TrashItem[]; nextCursor: string | null }> {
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
    const rows = await db.query<{
      type: TrashType;
      id: string;
      title: string | null;
      trashed_at: Date;
      purge_at: Date;
    }>(
      `select * from (
         select 'thread' as type, id, title, trashed_at, purge_at from public.thread
           where account_id = $1 and trashed_at is not null
         union all
         select 'kb_item', id, coalesce(title, left(body, 80)), trashed_at, purge_at from public.kb_item
           where account_id = $1 and trashed_at is not null
         union all
         select 'document', id, filename, trashed_at, purge_at from public.document
           where account_id = $1 and trashed_at is not null and purpose = 'knowledge'
         union all
         select 'note', id, left(body, 80), trashed_at, purge_at from public.note
           where account_id = $1 and trashed_at is not null
         union all
         select 'task', id, title, trashed_at, purge_at from public.task
           where account_id = $1 and trashed_at is not null
         union all
         select 'meeting', id, coalesce(title, ''), trashed_at, purge_at from public.meeting
           where account_id = $1 and trashed_at is not null
       ) t
       where purge_at > $2 and ($3::timestamptz is null or (trashed_at, id) < ($3::timestamptz, $4::uuid))
       order by trashed_at desc, id desc limit $5`,
      [accountId, clock.now(), after?.at ?? null, after?.id ?? null, query.limit + 1],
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
}
