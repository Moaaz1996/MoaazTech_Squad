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
    if (existing) {
      if (existing.status === 'awaiting_upload' || existing.status === 'failed') {
        // An earlier upload of the same bytes never finished: a fresh slot for the same document.
        await repo.reopen(db, accountId, existing.id, { ...input, purpose: input.purpose });
        const row = (await repo.find(db, accountId, existing.id)) as repo.DocumentRow;
        const upload = await this.signedUpload(row, input.mimeType, input.sizeBytes);
        return {
          status: 201,
          body: { document: documentToApi(row), duplicate: false, upload: this.uploadApi(upload) },
        };
      }
      // EC-023: the stored copy is reused (and comes back from the Trash if it was there).
      if (existing.trashed_at) await repo.setTrashed(db, accountId, existing.id, null);
      if (input.purpose === 'knowledge' && existing.purpose !== 'knowledge') {
        await repo.update(db, accountId, existing.id, { purpose: 'knowledge' });
      }
      const row = (await repo.find(db, accountId, existing.id)) as repo.DocumentRow;
      return { status: 200, body: { document: documentToApi(row), duplicate: true, upload: null } };
    }

    const id = randomUUID();
    const row = await repo.insert(db, {
      id,
      accountId,
      sha256: input.sha256,
      filename: input.filename,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      storageKey: `${STORAGE_PREFIX.documents}${accountId}/${id}`,
      purpose: input.purpose,
    });
    const upload = await this.signedUpload(row, input.mimeType, input.sizeBytes);
    return {
      status: 201,
      body: { document: documentToApi(row), duplicate: false, upload: this.uploadApi(upload) },
    };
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
      await repo.update(this.deps.db, accountId, id, { status: 'failed' });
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
      await repo.update(db, accountId, id, { status: 'ready', textKey, pageCount: outcome.pageCount });
    } else if (outcome.status === 'no_text') {
      await repo.replaceChunks(db, accountId, id, []);
      await repo.update(db, accountId, id, {
        status: 'no_text',
        noTextReason: outcome.reason,
        pageCount: outcome.pageCount,
      });
    } else if (outcome.status === 'rejected') {
      await repo.update(db, accountId, id, { status: 'rejected', rejectionReason: outcome.reason });
      // Rejected bytes are not kept.
      await this.requireStore()
        .delete(row.storage_key)
        .catch(() => undefined);
    } else {
      await repo.update(db, accountId, id, { status: 'failed' });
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

  /** API-107 for documents: within 30 days, else 410. */
  async restore(accountId: string, id: string): Promise<void> {
    const { db, clock } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row || !row.trashed_at) throw new AppError('NOT_FOUND');
    if (row.purge_at && new Date(row.purge_at) <= clock.now()) {
      await this.purgeExpired(accountId);
      throw new AppError('GONE');
    }
    await repo.setTrashed(db, accountId, id, null);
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
