import { z } from 'zod';

import type { StaffDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { encodeCursor, pagingOf, refuseBoth } from '@/lib/pagination';
import type { ObjectStore } from '@/lib/storage/object-store';
import type { Clock } from '@/lib/time/clock';

import { instant, readCursor } from './cursor';
import * as repo from './repo';
import type { KnowledgeListQuery } from './schemas';

/** API-177. */
const FILE_LINK_SECONDS = 5 * 60;
const knowledgePosition = z.object({ at: instant, id: z.uuid() });

const listed = (k: repo.KnowledgeListRow) => ({ ...k, updatedAt: new Date(k.updatedAt).toISOString() });

export interface KnowledgeAccessDeps {
  db: StaffDb | undefined;
  store: ObjectStore | null;
  clock: Clock;
}

/** The staff session is part of the call: a grant works only in the session that asked for it (SEC-077 a). */
export interface KnowledgeCall {
  staffId: string;
  sessionId: string;
  requestId: string;
}

/**
 * CR-020 C3 (US-123; FR-143; RULE-130; ADR-028): the platform owner alone opens the knowledge of an account, with a reason,
 * for 15 minutes. Knowledge items and knowledge files only; the database refuses every other id. Each access is in the audit
 * log before anything is read: `recordKnowledgeAccess` commits first, and `readKnowledge` gives nothing without its entry.
 */
export class KnowledgeAccessService {
  constructor(private readonly deps: KnowledgeAccessDeps) {}

  private get db(): StaffDb {
    const { db } = this.deps;
    if (!db) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'STAFF_DATABASE_URL is not configured.' });
    return db;
  }

  /** API-174. The caller has checked the password and the app code again. */
  async start(call: KnowledgeCall, accountId: string, reason: string) {
    if (!reason.trim()) throw new AppError('REASON_REQUIRED');
    const grant = await repo.startKnowledgeAccess(this.db, { ...call, accountId, reason });
    return { grantId: grant.grant_id, accountId, expiresAt: new Date(grant.expires_at).toISOString() };
  }

  /** API-175: titles of items and names of files, the last changed first. */
  async list(call: KnowledgeCall, { grantId, cursor, page: wanted, limit }: KnowledgeListQuery) {
    const after = readCursor(knowledgePosition, cursor);
    refuseBoth({ page: wanted, cursor });
    const entry = await this.record(call, grantId, 'list', null);
    if (wanted !== undefined) {
      let found = await repo.readKnowledgePage(this.db, call, entry, (wanted - 1) * limit, limit);
      const paging = pagingOf(wanted, limit, found.total);
      if (paging.page !== wanted)
        found = await repo.readKnowledgePage(this.db, call, entry, (paging.page - 1) * limit, limit);
      return { items: found.items.map(listed), nextCursor: null, paging };
    }
    const rows = await repo.readKnowledge<repo.KnowledgeListRow[]>(this.db, call, entry, after, limit + 1);
    const page = (rows ?? []).slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(listed),
      nextCursor:
        rows && rows.length > page.length && last ? encodeCursor({ at: last.updatedAt, id: last.id }) : null,
    };
  }

  /** API-176. */
  async item(call: KnowledgeCall, grantId: string, itemId: string) {
    const entry = await this.record(call, grantId, 'item', itemId);
    const item = await repo.readKnowledge<repo.KnowledgeItemRow>(this.db, call, entry);
    if (!item) throw new AppError('NOT_FOUND');
    return { ...item, updatedAt: new Date(item.updatedAt).toISOString() };
  }

  /** API-177: a link that downloads the file; it is never shown in the page. */
  async file(call: KnowledgeCall, grantId: string, documentId: string) {
    const { store, clock } = this.deps;
    if (!store) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'File storage is not configured.' });
    const entry = await this.record(call, grantId, 'file', documentId);
    const file = await repo.readKnowledge<repo.KnowledgeFileRow>(this.db, call, entry);
    if (!file) throw new AppError('NOT_FOUND');
    const now = clock.now();
    const downloadUrl = await store.presignGet(file.storageKey, {
      expiresInSeconds: FILE_LINK_SECONDS,
      now,
      filename: file.name,
    });
    return {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      downloadUrl,
      expiresAt: new Date(now.getTime() + FILE_LINK_SECONDS * 1000).toISOString(),
    };
  }

  private async record(
    call: KnowledgeCall,
    grantId: string,
    kind: 'list' | 'item' | 'file',
    itemId: string | null,
  ): Promise<string> {
    const entry = await repo.recordKnowledgeAccess(this.db, { ...call, grantId, kind, itemId });
    if (!entry) throw new AppError('FORBIDDEN');
    return entry;
  }
}

export type StaffKnowledgeList = Awaited<ReturnType<KnowledgeAccessService['list']>>;
export type StaffKnowledgeItem = Awaited<ReturnType<KnowledgeAccessService['item']>>;
