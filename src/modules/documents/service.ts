import { createHash, randomUUID } from 'node:crypto';

import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { effectiveMaxBytes, toMb } from '@/lib/storage/limits';
import type { JobQueue } from '@/lib/jobs';
import { logger } from '@/lib/logger';
import { decodeCursor, encodeCursor } from '@/lib/pagination';
import { STORAGE_PREFIX, type ObjectStore, type SignedUpload } from '@/lib/storage/object-store';
import type { Clock } from '@/lib/time/clock';
import type { ModelGateway } from '@/modules/ai';
import type { TransferNoticeService } from '@/modules/privacy';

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
} from './extract';
import * as repo from './repo';
import type { UploadUrlInput } from './schemas';
import { IMAGE_TEXT_PROMPT, NO_TEXT_MARKER, canReadImages } from './vision';

/** API Document. */
export interface DocumentApi {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  status: repo.DocumentStatus;
  rejectionReason: RejectionReason | null;
  noTextReason: 'SCANNED_UNREADABLE' | 'MODEL_CANNOT_READ_IMAGES' | null;
  pageCount: number | null;
  createdAt: string;
}

export interface UploadUrlResult {
  status: 200 | 201;
  body: {
    document: DocumentApi;
    duplicate: boolean;
    upload: { uploadUrl: string; headers: Record<string, string>; expiresAt: string } | null;
  };
}

export interface DocumentDeps {
  db: Db;
  clock: Clock;
  /** Null when object storage is not configured: uploads answer 503. */
  store: ObjectStore | null;
  gateway: ModelGateway;
  notices: TransferNoticeService;
  /** TD-022: extraction runs as a `document.extract` job (retries on storage errors). */
  jobs: JobQueue;
  /** CR-008: the object store's per-file limit (null: none, only the 25 MB of RULE-011). */
  storageMaxFileBytes?: number | null;
}

/**
 * ENH-005: how long a replacement upload may take (upload URL, completion and extraction with its retries)
 * before the `document.replace` job gives up on it; the old document then stays.
 */
export const REPLACE_WAIT_MS = 60 * 60_000;
/** ENH-005: a failed or rejected replacement stays visible this long (the owner sees why), then goes to the Trash. */
export const FAILED_REPLACEMENT_VISIBLE_MS = 60_000;

/**
 * ENH-005: the key that makes two document names "the same": Unicode NFC, trimmed, case-insensitive
 * (`ba_skill.md` = `BA_SKILL.md`). Names are unique among live knowledge files (`purpose = 'knowledge'`) only;
 * chat attachments (`context`) may use any name (owner, 2026-12-04).
 */
export function documentNameKey(filename: string): string {
  return filename.normalize('NFC').trim().toLowerCase();
}

const FINAL_OK: ReadonlySet<repo.DocumentStatus> = new Set(['ready', 'no_text']);
const IN_PROGRESS: ReadonlySet<repo.DocumentStatus> = new Set(['awaiting_upload', 'processing']);

function nameExists(holder: { id: string; filename: string }): AppError {
  return new AppError('DOCUMENT_NAME_EXISTS', {
    localizedDetail: { key: 'documentNameExists', params: { name: holder.filename } },
    extensions: { existingDocument: { id: holder.id, filename: holder.filename } },
  });
}

/** Extraction attempts: storage read errors are retried (30 s, then 2 min) before the upload fails. */
export const EXTRACT_MAX_ATTEMPTS = 3;

/** ADR-006: presigned PUT URLs are valid 10 minutes. */
export const UPLOAD_URL_TTL_SECONDS = 600;
/** Image text is read by the model with a small output cap. */
const IMAGE_TEXT_MAX_TOKENS = 2_000;

export function documentToApi(row: repo.DocumentRow): DocumentApi {
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    status: row.status,
    rejectionReason: (row.rejection_reason as RejectionReason | null) ?? null,
    noTextReason: row.no_text_reason
      ? (row.no_text_reason.toUpperCase() as 'SCANNED_UNREADABLE' | 'MODEL_CANNOT_READ_IMAGES')
      : null,
    pageCount: row.page_count,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function pageCursor(cursor: string | undefined): { at: string; id: string } | null {
  if (cursor === undefined) return null;
  const { at, id } = decodeCursor(cursor);
  if (typeof at !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(at))) {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
    });
  }
  return { at, id };
}

type Outcome =
  | { status: 'ready'; text: string; pageCount: number | null }
  | { status: 'no_text'; reason: repo.NoTextReason; pageCount: number | null }
  | { status: 'rejected'; reason: RejectionReason }
  | { status: 'failed' };

/**
 * Documents (FR-014, FR-015, FR-049; RULE-011, RULE-012, RULE-064, RULE-073; EC-020..EC-023, EC-062): signed
 * uploads straight to object storage, checks and text extraction after the upload, dedupe by SHA-256, Trash.
 */
export class DocumentService {
  constructor(private readonly deps: DocumentDeps) {}

  private requireStore(): ObjectStore {
    if (!this.deps.store)
      throw new AppError('SERVICE_UNAVAILABLE', { detail: 'File storage is not configured.' });
    return this.deps.store;
  }

  /** RULE-012: the data-transfer notice for the AI provider must be acknowledged before the first upload. */
  private async assertNotice(accountId: string): Promise<void> {
    const provider = await this.deps.gateway.primaryProvider(accountId, null);
    if (provider) await this.deps.notices.assertAcknowledged(accountId, provider);
  }

  private async signedUpload(row: repo.DocumentRow, mimeType: string, size: number): Promise<SignedUpload> {
    return this.requireStore().presignPut(row.storage_key, {
      contentType: mimeType,
      contentLength: size,
      expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
      now: this.deps.clock.now(),
    });
  }

  /** API-046 (RULE-011, EC-023): validate, reuse an identical file, or create an upload slot. */
  async createUploadUrl(accountId: string, input: UploadUrlInput): Promise<UploadUrlResult> {
    const { db } = this.deps;
    if (!typeAllowed(input.filename, input.mimeType)) {
      throw new AppError('FILE_TYPE_NOT_ALLOWED', {
        detail: 'Allowed: PDF, DOCX, XLSX, PPTX, TXT, MD, CSV, PNG, JPG.',
      });
    }
    // RULE-011, and the store's per-file limit (CR-008) when it is lower; refused before any upload URL.
    const maxBytes = effectiveMaxBytes(MAX_DOCUMENT_BYTES, this.deps.storageMaxFileBytes);
    if (input.sizeBytes > maxBytes) {
      throw new AppError('FILE_TOO_LARGE', {
        ...(maxBytes < MAX_DOCUMENT_BYTES
          ? { localizedDetail: { key: 'fileTooLarge', params: { maxMb: toMb(maxBytes) } } }
          : { detail: 'Max 25 MB per file.' }),
        extensions: { maxBytes },
      });
    }
    await this.assertNotice(accountId);
    this.requireStore();

    const existing = await repo.findBySha(db, accountId, input.sha256);
    const unfinished = existing && (existing.status === 'awaiting_upload' || existing.status === 'failed');
    const becomesKnowledge = input.purpose === 'knowledge' && existing?.purpose !== 'knowledge';
    if (existing && !unfinished && !existing.trashed_at && !becomesKnowledge) {
      // EC-023: the identical live copy is reused as it is. No name is claimed, so ENH-005 has nothing to check.
      return { status: 200, body: { document: documentToApi(existing), duplicate: true, upload: null } };
    }

    // ENH-005: the name and purpose this upload makes live. A stored copy reused through EC-023 (from the Trash,
    // or a chat attachment now uploaded as knowledge) keeps its own name; a new or reopened upload takes the
    // name it was sent with. Only knowledge files claim a name.
    const reusable = existing && !unfinished;
    const name = reusable ? existing.filename : input.filename;
    const claims = reusable
      ? becomesKnowledge || existing.purpose === 'knowledge'
      : input.purpose === 'knowledge';
    const { row, reused } = await db.transaction(async (tx) => {
      await repo.lockName(tx, this.nameLockKey(accountId, name));
      const now = this.deps.clock.now();
      const holder = claims ? await this.holderOf(tx, accountId, name, existing?.id ?? null) : null;
      if (input.replaceDocumentId !== undefined) {
        // The document to replace must be the live document that holds this name in this account.
        if (holder?.id !== input.replaceDocumentId) {
          throw new AppError('CONFLICT', {
            detail: 'The document to replace is no longer live with this name.',
          });
        }
      } else if (holder) throw nameExists(holder);

      if (reusable) {
        // EC-023: the stored copy is reused (back from the Trash, or now as knowledge). Its file is already
        // checked, so a replacement finishes at once.
        await repo.setTrashed(tx, accountId, existing.id, null);
        if (input.purpose === 'knowledge' && existing.purpose !== 'knowledge') {
          await repo.update(tx, accountId, existing.id, { purpose: 'knowledge' });
        }
        if (holder) await this.retire(tx, accountId, [holder], now);
        return { row: (await repo.find(tx, accountId, existing.id)) as repo.DocumentRow, reused: true };
      }

      let id: string;
      if (existing) {
        // An earlier upload of the same bytes never finished: a fresh slot for the same document.
        await repo.cancelReplaceJobs(tx, accountId, existing.id, now);
        await repo.reopen(tx, accountId, existing.id, { ...input, purpose: input.purpose });
        id = existing.id;
      } else {
        id = randomUUID();
        await repo.insert(tx, {
          id,
          accountId,
          sha256: input.sha256,
          filename: input.filename,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          storageKey: `${STORAGE_PREFIX.documents}${accountId}/${id}`,
          purpose: input.purpose,
        });
      }
      if (holder) {
        // ENH-005: the old document stays until this one is ready; the job ends the replacement if it never is.
        await this.deps.jobs.enqueue(tx, {
          accountId,
          kind: 'document.replace',
          payload: { documentId: id, replacesDocumentId: holder.id },
          runAt: new Date(now.getTime() + REPLACE_WAIT_MS),
          maxAttempts: 3,
        });
      }
      return { row: (await repo.find(tx, accountId, id)) as repo.DocumentRow, reused: false };
    });
    if (reused) {
      return { status: 200, body: { document: documentToApi(row), duplicate: true, upload: null } };
    }
    const upload = await this.signedUpload(row, input.mimeType, input.sizeBytes);
    return {
      status: 201,
      body: { document: documentToApi(row), duplicate: false, upload: this.uploadApi(upload) },
    };
  }

  // --- ENH-005: one live document per file name ---------------------------------------------------------------

  private nameLockKey(accountId: string, filename: string): string {
    return `document.name:${accountId}:${documentNameKey(filename)}`;
  }

  /**
   * The live document that holds `filename` (same normalised name), other than `selfId`. A replacement that is
   * still waiting for its file does not hold the name; the document it replaces does.
   */
  private async holderOf(
    db: Db,
    accountId: string,
    filename: string,
    selfId: string | null,
  ): Promise<repo.LiveName | null> {
    const key = documentNameKey(filename);
    const rows = await repo.liveNames(db, accountId);
    return (
      rows.find(
        (r) =>
          r.id !== selfId &&
          r.purpose === 'knowledge' &&
          !r.pending_replacement &&
          documentNameKey(r.filename) === key,
      ) ?? null
    );
  }

  /**
   * ENH-005: documents replaced by another one go to the Trash (RULE-064, restorable for 30 days), in the
   * caller's transaction. Only the file: the Knowledge Base items added from it stay live (owner, 2026-12-04:
   * knowledge only grows; the new file's sections go through DEF-029 / RULE-020 when it is added as knowledge).
   */
  private async retire(tx: Db, accountId: string, docs: { id: string }[], now: Date) {
    for (const doc of docs) {
      await repo.setTrashed(tx, accountId, doc.id, now);
      await repo.cancelReplaceJobs(tx, accountId, doc.id, now);
    }
  }

  /**
   * Sets a document's final status after extraction. For a replacement (ENH-005), in the same transaction: a
   * ready (or no-text) file moves every other live knowledge file with its name to the Trash (their Knowledge
   * Base items stay); a failed or rejected file
   * leaves the old document untouched and is cleared away a minute later by its `document.replace` job.
   */
  private async settle(accountId: string, id: string, values: Parameters<typeof repo.update>[3]) {
    const { db, clock } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row) return;
    await db.transaction(async (tx) => {
      await repo.lockName(tx, this.nameLockKey(accountId, row.filename));
      await repo.update(tx, accountId, id, values);
      const status = values.status;
      if (status === undefined || row.trashed_at) return;
      const now = clock.now();
      const live = await repo.liveNames(tx, accountId);
      const self = live.find((r) => r.id === id);
      if (!self?.pending_replacement) return;
      if (FINAL_OK.has(status)) {
        await this.finishReplacement(tx, accountId, row.filename, id, live, now);
      } else {
        await repo.rescheduleReplaceJobs(tx, {
          accountId,
          documentId: id,
          at: new Date(now.getTime() + FAILED_REPLACEMENT_VISIBLE_MS),
          now,
        });
      }
    });
  }

  private async finishReplacement(
    tx: Db,
    accountId: string,
    filename: string,
    id: string,
    live: repo.LiveName[],
    now: Date,
  ): Promise<void> {
    const key = documentNameKey(filename);
    // Another replacement still uploading is left alone; whichever finishes last holds the name.
    const replaced = live.filter(
      (r) =>
        r.id !== id &&
        r.purpose === 'knowledge' &&
        documentNameKey(r.filename) === key &&
        !(r.pending_replacement && IN_PROGRESS.has(r.status)),
    );
    await this.retire(tx, accountId, replaced, now);
    await repo.cancelReplaceJobs(tx, accountId, id, now);
  }

  /**
   * Job `document.replace` (ENH-005), due when the replacement window has passed (or a minute after the new
   * file failed): a ready new file finishes the replacement if that has not happened yet; otherwise the new
   * upload never became usable, so it goes to the Trash and the old document stays as it is.
   */
  async endReplacement(accountId: string, id: string): Promise<void> {
    const { db, clock } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row || row.trashed_at) return;
    await db.transaction(async (tx) => {
      await repo.lockName(tx, this.nameLockKey(accountId, row.filename));
      const current = await repo.find(tx, accountId, id);
      if (!current || current.trashed_at) return;
      const now = clock.now();
      if (FINAL_OK.has(current.status)) {
        await this.finishReplacement(
          tx,
          accountId,
          current.filename,
          id,
          await repo.liveNames(tx, accountId),
          now,
        );
      } else {
        await repo.setTrashed(tx, accountId, id, now);
      }
    });
  }

  private uploadApi(upload: SignedUpload) {
    return {
      uploadUrl: upload.uploadUrl,
      headers: upload.headers,
      expiresAt: upload.expiresAt.toISOString(),
    };
  }

  /** API-047: the upload is there; checks and extraction start after the response (202 processing). */
  async complete(accountId: string, id: string): Promise<DocumentApi> {
    const { db, clock } = this.deps;
    const store = this.requireStore();
    const row = await repo.find(db, accountId, id);
    if (!row || row.trashed_at) throw new AppError('NOT_FOUND');
    if (row.status !== 'awaiting_upload' && row.status !== 'failed') {
      throw new AppError('CONFLICT', { detail: 'This upload was already completed.' });
    }
    if (!(await store.exists(row.storage_key))) {
      throw new AppError('CONFLICT', { detail: 'The file has not been uploaded yet.' });
    }
    const jobId = await db.transaction(async (tx) => {
      await repo.update(tx, accountId, id, { status: 'processing', processingStartedAt: clock.now() });
      return this.deps.jobs.enqueue(tx, {
        accountId,
        kind: 'document.extract',
        payload: { documentId: id },
        maxAttempts: EXTRACT_MAX_ATTEMPTS,
      });
    });
    if (jobId) this.deps.jobs.start(jobId);
    return documentToApi((await repo.find(db, accountId, id)) as repo.DocumentRow);
  }

  /**
   * Job `document.extract` (TD-022). A storage read error throws so the runner retries; on the last attempt
   * the document is marked failed (the owner re-uploads). Checks and extraction never throw.
   */
  async extract(accountId: string, id: string, lastAttempt: boolean): Promise<void> {
    const row = await repo.find(this.deps.db, accountId, id);
    if (!row || row.status !== 'processing') return; // already finished, trashed or deleted
    let bytes: Uint8Array | null = null;
    try {
      bytes = await this.requireStore().get(row.storage_key);
    } catch (error) {
      if (!lastAttempt) throw error;
    }
    if (!bytes) {
      await this.settle(accountId, id, { status: 'failed' });
      return;
    }
    await this.process(accountId, id, bytes);
  }

  /** Server-side checks (size, SHA-256, signature) and extraction; never throws. */
  async process(accountId: string, id: string, bytes: Uint8Array): Promise<void> {
    const { db } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row) return;
    let outcome: Outcome;
    try {
      outcome = await this.examine(accountId, row, bytes);
    } catch (error) {
      logger.error({ event: 'documents.extract_failed', documentId: id, errorType: (error as Error).name });
      outcome = { status: 'failed' };
    }
    if (outcome.status === 'ready') {
      const textKey = `${STORAGE_PREFIX.docText}${accountId}/${id}.txt`;
      await this.requireStore().put(textKey, outcome.text, 'text/plain; charset=utf-8');
      await repo.replaceChunks(db, accountId, id, chunkText(outcome.text));
      await this.settle(accountId, id, { status: 'ready', textKey, pageCount: outcome.pageCount });
    } else if (outcome.status === 'no_text') {
      await repo.replaceChunks(db, accountId, id, []);
      await this.settle(accountId, id, {
        status: 'no_text',
        noTextReason: outcome.reason,
        pageCount: outcome.pageCount,
      });
    } else if (outcome.status === 'rejected') {
      await this.settle(accountId, id, { status: 'rejected', rejectionReason: outcome.reason });
      // Rejected bytes are not kept.
      await this.requireStore()
        .delete(row.storage_key)
        .catch(() => undefined);
    } else {
      await this.settle(accountId, id, { status: 'failed' });
    }
  }

  private async examine(accountId: string, row: repo.DocumentRow, bytes: Uint8Array): Promise<Outcome> {
    if (bytes.byteLength > MAX_DOCUMENT_BYTES) return { status: 'rejected', reason: 'FILE_TOO_LARGE' };
    const sha = createHash('sha256').update(bytes).digest('hex');
    if (sha !== row.sha256 || bytes.byteLength !== Number(row.size_bytes)) {
      return { status: 'rejected', reason: 'FILE_UNREADABLE' };
    }
    const kind = DOCUMENT_TYPES[row.mime_type as DocumentMime].kind;
    const signature = checkSignature(kind, bytes);
    if (!signature.ok) return { status: 'rejected', reason: signature.reason };
    if (kind === 'png' || kind === 'jpeg') return this.imageText(accountId, row, bytes);
    const extracted = await extractText(kind, bytes);
    if (extracted.kind === 'rejected') return { status: 'rejected', reason: extracted.reason };
    if (extracted.kind === 'no_text')
      return { status: 'no_text', reason: 'scanned_unreadable', pageCount: extracted.pageCount };
    return { status: 'ready', text: extracted.text, pageCount: extracted.pageCount };
  }

  /** RULE-073: only a vision-capable connected model reads image text; otherwise "no text extracted". */
  private async imageText(accountId: string, row: repo.DocumentRow, bytes: Uint8Array): Promise<Outcome> {
    const { gateway } = this.deps;
    const model = await gateway.resolveModel(accountId, null);
    if (!model || !canReadImages(model.provider, model.modelId)) {
      return { status: 'no_text', reason: 'model_cannot_read_images', pageCount: 1 };
    }
    const result = await gateway.stream({
      accountId,
      agentId: null,
      jobKind: 'document_image_text',
      preferred: null,
      system: 'You transcribe text from images for the owner’s private documents.',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: IMAGE_TEXT_PROMPT },
            { type: 'image', image: bytes, mediaType: row.mime_type },
          ],
        },
      ],
      maxOutputTokens: IMAGE_TEXT_MAX_TOKENS,
    });
    if (result.status !== 'complete') return { status: 'failed' };
    const text = cleanText(result.text);
    if (!text || text.toUpperCase() === NO_TEXT_MARKER || !/[\p{L}\p{N}]/u.test(text)) {
      return { status: 'no_text', reason: 'scanned_unreadable', pageCount: 1 };
    }
    return { status: 'ready', text, pageCount: 1 };
  }

  /** API-048. */
  async get(accountId: string, id: string): Promise<DocumentApi> {
    const row = await repo.find(this.deps.db, accountId, id);
    if (!row || row.trashed_at) throw new AppError('NOT_FOUND');
    return documentToApi(row);
  }

  /** API-049: live documents, newest first. */
  async list(accountId: string, query: { cursor?: string; limit: number }) {
    await this.purgeExpired(accountId);
    const rows = await repo.list(this.deps.db, {
      accountId,
      after: pageCursor(query.cursor),
      limit: query.limit + 1,
    });
    const items = rows.slice(0, query.limit).map(documentToApi);
    const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last ? encodeCursor({ at: new Date(last.created_at).toISOString(), id: last.id }) : null,
    };
  }

  /** API-050: to the Trash; agents stop using it at once (RULE-064). */
  async trash(accountId: string, id: string): Promise<void> {
    const { db, clock } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row || row.trashed_at) throw new AppError('NOT_FOUND');
    await repo.setTrashed(db, accountId, id, clock.now());
  }

  /**
   * API-107 for documents: within 30 days, else 410. ENH-005: a knowledge file whose name is now held by a live
   * knowledge file answers 409 DOCUMENT_NAME_EXISTS; with `replace` the live one goes to the Trash (its
   * Knowledge Base items stay) and the restore happens, in one transaction.
   */
  async restore(accountId: string, id: string, options: { replace?: boolean } = {}): Promise<void> {
    const { db, clock } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row || !row.trashed_at) throw new AppError('NOT_FOUND');
    if (row.purge_at && new Date(row.purge_at) <= clock.now()) {
      await this.purgeExpired(accountId);
      throw new AppError('GONE');
    }
    await db.transaction(async (tx) => {
      await repo.lockName(tx, this.nameLockKey(accountId, row.filename));
      const current = await repo.find(tx, accountId, id);
      if (!current?.trashed_at) throw new AppError('NOT_FOUND');
      // Only a knowledge file claims its name back (chat attachments may share names).
      const holder =
        current.purpose === 'knowledge' ? await this.holderOf(tx, accountId, row.filename, id) : null;
      if (holder) {
        if (!options.replace) throw nameExists(holder);
        await this.retire(tx, accountId, [holder], clock.now());
      }
      await repo.setTrashed(tx, accountId, id, null);
    });
  }

  /** RULE-064: permanent delete after 30 days in the Trash, stored file and extracted text included. */
  async purgeExpired(accountId: string): Promise<void> {
    const gone = await repo.purgeExpired(this.deps.db, accountId, this.deps.clock.now());
    for (const keys of gone) {
      for (const key of [keys.storage_key, keys.text_key]) {
        if (key) await this.deps.store?.delete(key).catch(() => undefined);
      }
    }
  }

  /** Sections of a ready document for API-056 (Knowledge Base from a document). */
  async sections(
    accountId: string,
    id: string,
  ): Promise<{ filename: string; ready: boolean; sections: string[] } | null> {
    const row = await repo.find(this.deps.db, accountId, id);
    if (!row || row.trashed_at) return null;
    return {
      filename: row.filename,
      ready: row.status === 'ready',
      sections: row.status === 'ready' ? await repo.chunks(this.deps.db, accountId, id) : [],
    };
  }
}
