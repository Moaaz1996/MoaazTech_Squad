import { createHash, randomUUID } from 'node:crypto';

import type { StaffDb, SystemDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { effectiveMaxBytes, toMb } from '@/lib/storage/limits';
import { PLATFORM_AGENTS_PREFIX, type ObjectStore } from '@/lib/storage/object-store';
import type { Clock } from '@/lib/time/clock';
import {
  DOCUMENT_TYPES,
  MAX_DOCUMENT_BYTES,
  checkSignature,
  chunkText,
  cleanText,
  extractText,
  typeAllowed,
  type DocumentMime,
  type RejectionReason,
} from '@/modules/documents';

import type { CatalogueKnowledgeCreate } from './schemas';
import * as repo from './training-repo';
import type { CatalogueKnowledge, RefusedReason, StaffCall } from './training-repo';

export type { CatalogueKnowledge } from './training-repo';

/** API-241: a signed upload address works this long. */
const UPLOAD_SECONDS = 15 * 60;
/** ADR-044 §3 (P): reading one file. */
const READ_MS = 60_000;
/** One part of the text; the database accepts no longer one. */
export const PART_CHARS = 1_500;
/** (P) The text of one file; about 1,000 pages. */
export const MAX_TEXT_CHARS = 2_000_000;

const REFUSED: Record<RejectionReason, RefusedReason> = {
  FILE_TYPE_NOT_ALLOWED: 'type_not_allowed',
  FILE_TOO_LARGE: 'too_large',
  FILE_UNREADABLE: 'damaged',
  FILE_PASSWORD_PROTECTED: 'password',
};

const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');

export interface TrainingDeps {
  /** Undefined while the staff connection is not configured: the page answers 503. */
  db: StaffDb | undefined;
  /** Null when object storage is not configured: files answer 503, texts work. */
  store: ObjectStore | null;
  storageMaxFileBytes?: number | null;
  clock: Clock;
  /** Tests replace the reader and make its time short. */
  extract?: typeof extractText;
  readMs?: number;
}

export interface KnowledgeAdded {
  item: CatalogueKnowledge;
  upload: { url: string; headers: Record<string, string>; expiresAt: string } | null;
}

/**
 * CR-023 (US-144; FR-162; RULE-147; ADR-044 §3; SEC-095): the files and texts an agent learns from. They belong to a draft
 * version until the platform owner publishes it. No customer endpoint knows these files or their storage prefix.
 */
export class CatalogueTrainingService {
  constructor(private readonly deps: TrainingDeps) {}

  private get db(): StaffDb {
    const { db } = this.deps;
    if (!db) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'STAFF_DATABASE_URL is not configured.' });
    return db;
  }

  private get store(): ObjectStore {
    const { store } = this.deps;
    if (!store) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'File storage is not configured.' });
    return store;
  }

  /** API-241. A text is ready at once; a file gets a signed upload address unless the agent already has it. */
  async add(
    call: StaffCall,
    agentId: string,
    version: number,
    input: CatalogueKnowledgeCreate,
  ): Promise<KnowledgeAdded> {
    const id = randomUUID();
    if (input.kind === 'text') {
      const text = cleanText(input.text);
      if (!text) {
        throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'text', message: 'Empty text.' }] });
      }
      const item = {
        id,
        kind: input.kind,
        title: input.title,
        storageKey: null,
        mimeType: null,
        sizeBytes: Buffer.byteLength(text),
        sha256: sha256(text),
      };
      const saved = await repo.addKnowledge(
        this.db,
        call,
        agentId,
        version,
        item,
        chunkText(text, PART_CHARS),
      );
      return { item: saved.item, upload: null };
    }

    const { title, mimeType, sizeBytes } = input;
    if (!typeAllowed(title, mimeType) || mimeType.startsWith('image/')) {
      throw new AppError('FILE_TYPE_NOT_ALLOWED', {
        detail: 'Allowed: PDF, DOCX, XLSX, PPTX, TXT, MD, CSV.',
      });
    }
    const maxBytes = effectiveMaxBytes(MAX_DOCUMENT_BYTES, this.deps.storageMaxFileBytes);
    if (sizeBytes > maxBytes) {
      throw new AppError('FILE_TOO_LARGE', {
        detail: `Max ${toMb(maxBytes)} MB per file.`,
        extensions: { maxBytes },
      });
    }
    const { store } = this;
    const item = { id, ...input, storageKey: `${PLATFORM_AGENTS_PREFIX}${agentId}/${id}` };
    const saved = await repo.addKnowledge(this.db, call, agentId, version, item, []);
    if (!saved.upload_key) return { item: saved.item, upload: null };
    const signed = await store.presignPut(saved.upload_key, {
      contentType: mimeType,
      contentLength: sizeBytes,
      expiresInSeconds: UPLOAD_SECONDS,
      now: this.deps.clock.now(),
    });
    return {
      item: saved.item,
      upload: { url: signed.uploadUrl, headers: signed.headers, expiresAt: signed.expiresAt.toISOString() },
    };
  }

  /** API-242: reads the uploaded file now, in this request. May be called again after an interruption. */
  async complete({ staffId }: StaffCall, agentId: string, id: string): Promise<CatalogueKnowledge> {
    const { db, store } = this;
    const file = await repo.knowledgeFile(db, staffId, agentId, id);
    if (!file) throw new AppError('NOT_FOUND');
    if (!['uploading', 'processing'].includes(file.item.status) || !file.storage_key) return file.item;
    if (!(await store.exists(file.storage_key))) {
      throw new AppError('CONFLICT', { detail: 'The file has not been uploaded yet.' });
    }
    await repo.setKnowledge(db, staffId, agentId, id, { status: 'processing' });
    const bytes = await store.get(file.storage_key);
    if (!bytes) throw new AppError('CONFLICT', { detail: 'The file has not been uploaded yet.' });
    const read = await this.read(file, bytes);
    const item = await repo.setKnowledge(
      db,
      staffId,
      agentId,
      id,
      Array.isArray(read) ? { status: 'ready', parts: read } : { status: 'refused', reason: read },
    );
    if (!item) throw new AppError('NOT_FOUND');
    if (item.status === 'refused') await this.deleteFile(file.storage_key);
    return item;
  }

  /** The parts of the text, or why the file is refused (EC-280). */
  private async read(file: repo.KnowledgeFile, bytes: Uint8Array): Promise<string[] | RefusedReason> {
    if (bytes.byteLength !== Number(file.size_bytes) || sha256(bytes) !== file.sha256) return 'damaged';
    const { kind } = DOCUMENT_TYPES[file.mime_type as DocumentMime];
    if (kind === 'png' || kind === 'jpeg') return 'type_not_allowed';
    const signature = checkSignature(kind, bytes);
    if (!signature.ok) return REFUSED[signature.reason];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooSlow = new Promise<'too_slow'>((resolve) => {
      timer = setTimeout(() => resolve('too_slow'), this.deps.readMs ?? READ_MS);
    });
    const result = await Promise.race([(this.deps.extract ?? extractText)(kind, bytes), tooSlow]).finally(
      () => clearTimeout(timer),
    );
    if (result === 'too_slow') return result;
    if (result.kind === 'rejected') return REFUSED[result.reason];
    if (result.kind === 'no_text') return 'no_text';
    return result.text.length > MAX_TEXT_CHARS ? 'too_large' : chunkText(result.text, PART_CHARS);
  }

  /** API-243. */
  remove(call: StaffCall, agentId: string, version: number, id: string): Promise<void> {
    return repo.removeKnowledge(this.db, call, agentId, version, id);
  }

  /** API-244 (platform owner, after password and app code; EC-283): no new answer uses it from now on. */
  async withdraw(call: StaffCall, agentId: string, id: string, reason: string): Promise<CatalogueKnowledge> {
    const { item, storage_key: key } = await repo.withdrawKnowledge(this.db, call, agentId, id, reason);
    if (key && this.deps.store) await this.deleteFile(key);
    return item;
  }

  /** If this fails, the hourly clean-up deletes the file. */
  private async deleteFile(key: string): Promise<void> {
    await this.store
      .delete(key)
      .catch((error: Error) => logger.warn({ event: 'catalogue.file_not_deleted', errorType: error.name }));
  }
}

/** Hourly step (ADR-044 §3): files of refused and withdrawn items, and of items in no version for 30 days. */
export async function cleanUpTrainingFiles(db: SystemDb, store: ObjectStore | null): Promise<void> {
  const files = await repo.expiredFiles(db);
  if (!store) return;
  for (const { id, storage_key: key } of files) {
    await store.delete(key);
    await repo.fileDeleted(db, id);
  }
}
