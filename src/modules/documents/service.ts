import { createHash, randomUUID } from 'node:crypto';

import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { deleteNow } from '@/lib/storage/delete-now';
import { effectiveMaxBytes, toMb } from '@/lib/storage/limits';
import type { JobQueue } from '@/lib/jobs';
import {
  copySharing,
  namesFor,
  rightsOf,
  setSharing,
  type KnowledgeRights,
  type SharingInput,
} from '@/lib/knowledge-sharing';
import { logger } from '@/lib/logger';
import { decodeCursor, encodeCursor, pagingOf, refuseBoth } from '@/lib/pagination';
import { STORAGE_PREFIX, type ObjectStore, type SignedUpload } from '@/lib/storage/object-store';
import type { Clock } from '@/lib/time/clock';
import { canReadImages, type ModelGateway } from '@/modules/ai';
import type { TransferNoticeService } from '@/modules/privacy';

import {
  DOCUMENT_TYPES,
  MAX_DOCUMENT_BYTES,
  checkSignature,
  chunkText,
  cleanText,
  extractText,
  mimeOf,
  typeAllowed,
  type DocumentMime,
  type RejectionReason,
} from './extract';
import * as repo from './repo';
import type { KnowledgeAccessInput, ListDocumentsQuery, UploadUrlInput } from './schemas';
import { IMAGE_TEXT_PROMPT, NO_TEXT_MARKER } from './vision';

/** API KnowledgeAccess (CR-009, RULE-076). `agentIds` is empty only for a file whose agents were deleted (D-9). */
export interface KnowledgeAccess {
  scope: repo.AccessScope;
  agentIds?: string[];
}

/** API Document. */
export interface DocumentApi extends Partial<KnowledgeRights> {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  status: repo.DocumentStatus;
  rejectionReason: RejectionReason | null;
  noTextReason: 'SCANNED_UNREADABLE' | 'MODEL_CANNOT_READ_IMAGES' | null;
  pageCount: number | null;
  /** CR-009: context = chat attachment, knowledge = knowledge file. */
  purpose: repo.Purpose;
  threadId: string | null;
  /** CR-009: knowledge files only. */
  access?: KnowledgeAccess;
  kbItemCount?: number;
  /** CR-035: the person's own copy of a file from a connected app. */
  source?: 'microsoft' | 'google' | null;
  createdAt: string;
}

/** API KnowledgeAccessResult (API-111). */
export interface KnowledgeAccessResult {
  documentId: string;
  access: KnowledgeAccess;
  kbItemsUpdated: number;
  proposalsUpdated: number;
}

/** What the Knowledge Base needs to take knowledge from a file (API-056, RULE-076). */
export interface KnowledgeSource {
  filename: string;
  purpose: repo.Purpose;
  ready: boolean;
  sections: string[];
  access: { scope: repo.AccessScope; agentIds: string[] };
  /** RULE-158: the person of the request may change what is taken from it. */
  canEdit: boolean;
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
  /**
   * CR-009 (FR-049, RULE-074): a knowledge file that became ready is added to knowledge by itself (the
   * Knowledge Base's API-056 job). Failures are logged; the Files tab offers "Add to knowledge" again.
   */
  onKnowledgeReady?: (accountId: string, documentId: string) => Promise<unknown>;
  /** CR-037 (RULE-179): a file is in the storage of the account. */
  onStored?: (accountId: string) => Promise<void>;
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

/** RULE-075 (OQ-16, OQ-17): a chat attachment goes to and from the Trash only with its conversation. */
function attachmentWithThread(): AppError {
  return new AppError('CONFLICT', {
    rule: 'RULE-075',
    detail: 'A chat attachment is deleted and restored with its conversation.',
  });
}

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

function accessToApi(row: Pick<repo.DocumentRow, 'access_scope' | 'agent_ids'>): KnowledgeAccess {
  return row.access_scope === 'shared'
    ? { scope: 'shared' }
    : { scope: 'agents', agentIds: [...(row.agent_ids ?? [])] };
}

export function documentToApi(
  row: repo.DocumentRow,
  names: ReadonlyMap<string, string> = new Map(),
): DocumentApi {
  const knowledge = row.purpose === 'knowledge';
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
    purpose: row.purpose,
    threadId: row.thread_id ?? null,
    ...(knowledge
      ? {
          access: accessToApi(row),
          kbItemCount: Number(row.kb_item_count ?? 0),
          source: row.source ?? null,
          ...rightsOf(row, names),
        }
      : {}),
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

  /**
   * API-046 (RULE-011, EC-023): validate, reuse an identical file, or create an upload slot. CR-009 (RULE-074):
   * a chat attachment belongs to its conversation and may have any name; a knowledge file has a unique name
   * (RULE-077) and an agent access (RULE-076).
   */
  async createUploadUrl(accountId: string, input: UploadUrlInput): Promise<UploadUrlResult> {
    const { row, reused } = await this.slot(accountId, input);
    if (reused) {
      return { status: 200, body: { document: documentToApi(row), duplicate: true, upload: null } };
    }
    const upload = await this.signedUpload(row, input.mimeType, input.sizeBytes);
    return {
      status: 201,
      body: { document: documentToApi(row), duplicate: false, upload: this.uploadApi(upload) },
    };
  }

  /**
   * CR-035 (RULE-150): a file that the server fetched from a connected app. The same rules as an upload: type, size, name,
   * identical file, agents, storage. `onNew` runs before the file is checked, only when a new copy was made.
   */
  async addFile(
    accountId: string,
    input: Omit<UploadUrlInput, 'mimeType' | 'sizeBytes' | 'sha256'>,
    bytes: Uint8Array,
    onNew: (documentId: string) => Promise<void>,
  ): Promise<{ document: DocumentApi; duplicate: boolean }> {
    const mimeType = mimeOf(input.filename) ?? '';
    const { row, reused } = await this.slot(accountId, {
      ...input,
      mimeType,
      sizeBytes: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    if (reused) return { document: documentToApi(row), duplicate: true };
    await this.requireStore().put(row.storage_key, bytes, mimeType);
    await onNew(row.id);
    return { document: await this.complete(accountId, row.id), duplicate: false };
  }

  /** The largest file that can be stored (RULE-011, CR-008). */
  get maxBytes(): number {
    return effectiveMaxBytes(MAX_DOCUMENT_BYTES, this.deps.storageMaxFileBytes);
  }

  private async slot(
    accountId: string,
    input: UploadUrlInput,
  ): Promise<{ row: repo.DocumentRow; reused: boolean }> {
    if (!typeAllowed(input.filename, input.mimeType)) {
      throw new AppError('FILE_TYPE_NOT_ALLOWED', {
        detail: 'Allowed: PDF, DOCX, XLSX, PPTX, TXT, MD, CSV, PNG, JPG.',
      });
    }
    // RULE-011, and the store's per-file limit (CR-008) when it is lower; refused before any upload URL.
    const { maxBytes } = this;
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
    return input.purpose === 'context'
      ? this.attachmentSlot(accountId, input, input.threadId as string)
      : this.knowledgeSlot(accountId, input);
  }

  /**
   * RULE-074 / EC-065 / EC-067: a chat attachment of one live conversation, any name. An identical file is reused
   * only within the same conversation.
   */
  private async attachmentSlot(
    accountId: string,
    input: UploadUrlInput,
    threadId: string,
  ): Promise<{ row: repo.DocumentRow; reused: boolean }> {
    const { db } = this.deps;
    if (!(await repo.liveThreadExists(db, accountId, threadId))) {
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'threadId', message: 'Unknown conversation.' }],
      });
    }
    const existing = await repo.findAttachmentBySha(db, accountId, threadId, input.sha256);
    if (existing && existing.status !== 'awaiting_upload' && existing.status !== 'failed') {
      return { row: existing, reused: true };
    }
    return db.transaction(async (tx) => {
      let id: string;
      if (existing) {
        // An earlier upload of the same bytes in this conversation never finished: a fresh slot for it.
        await repo.reopen(tx, accountId, existing.id, input);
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
          purpose: 'context',
          threadId,
        });
      }
      return { row: (await repo.find(tx, accountId, id)) as repo.DocumentRow, reused: false };
    });
  }

  /** RULE-076: the access a new knowledge file gets (default all agents); agents must exist (TC-220). */
  private async checkedAccess(
    db: Db,
    accountId: string,
    access: KnowledgeAccessInput | undefined,
  ): Promise<{ scope: repo.AccessScope; agentIds: string[] }> {
    if (!access || access.scope === 'shared') return { scope: 'shared', agentIds: [] };
    const wanted = [...new Set(access.agentIds ?? [])];
    const valid = await repo.validAgentIds(db, accountId, wanted);
    if (wanted.length === 0 || valid.length !== wanted.length) {
      throw new AppError('VALIDATION_FAILED', {
        rule: 'RULE-076',
        fieldErrors: [{ field: 'access.agentIds', message: 'Unknown agent.' }],
      });
    }
    return { scope: 'agents', agentIds: valid };
  }

  /**
   * RULE-077 (ENH-005, CR-009 §3.5, CR-014): a knowledge file. The NAME is checked first: a name a live knowledge
   * file holds asks Replace or Cancel even when the bytes are identical (EC-087, DEF-032). Only when the name is
   * free are the same bytes reused under the existing file's own name (EC-023, OQ-20). Replace with identical bytes
   * finishes at once and re-reads nothing (EC-087 same file, EC-088 another live file, EC-089 a file in the Trash).
   * A replacement keeps the old file's access (D-4). An unfinished earlier upload of the same bytes is reopened
   * without a question (CR-014 Q-5).
   */
  private async knowledgeSlot(
    accountId: string,
    input: UploadUrlInput,
  ): Promise<{ row: repo.DocumentRow; reused: boolean }> {
    const { db } = this.deps;
    const existing = await repo.findKnowledgeBySha(db, accountId, input.sha256);
    const unfinished = existing && (existing.status === 'awaiting_upload' || existing.status === 'failed');
    // A stored, usable copy of these bytes (live, or in the Trash).
    const stored = existing && !unfinished ? existing : undefined;
    const access = stored ? undefined : await this.checkedAccess(db, accountId, input.access);
    const ownName = stored?.trashed_at ? stored.filename : undefined;
    return db.transaction(async (tx) => {
      // One lock per name, always taken in the same order so two requests cannot wait on each other.
      const keys = [this.nameLockKey(accountId, input.filename)];
      if (ownName) keys.push(this.nameLockKey(accountId, ownName));
      for (const key of [...new Set(keys)].sort()) await repo.lockName(tx, key);
      const now = this.deps.clock.now();
      let holder = await this.holderOf(tx, accountId, input.filename, unfinished ? existing.id : null);
      let restoreName = input.filename;
      if (stored?.trashed_at && !holder) {
        // EC-023: the new name is free, so the stored copy comes back from the Trash under its own name, which may
        // itself be taken (then the owner is asked about that name).
        restoreName = stored.filename;
        holder = await this.holderOf(tx, accountId, restoreName, stored.id);
      }
      if (input.replaceDocumentId !== undefined) {
        // The document to replace must be the live knowledge file that holds this name in this account.
        if (holder?.id !== input.replaceDocumentId) {
          if (stored && !stored.trashed_at && !holder) return { row: stored, reused: true };
          throw new AppError('CONFLICT', {
            detail: 'The document to replace is no longer live with this name.',
          });
        }
      } else if (holder) throw nameExists(holder);

      if (stored) {
        if (!stored.trashed_at) {
          // EC-087: Replace with the bytes of the file that holds the name changes nothing but the spelling of the
          // name. EC-088: the bytes belong to another live file, which stays as it is. EC-023: free name, reuse.
          if (holder?.id === stored.id && stored.filename !== input.filename) {
            await repo.rename(tx, accountId, stored.id, input.filename);
          }
          return { row: (await repo.find(tx, accountId, stored.id)) as repo.DocumentRow, reused: true };
        }
        // EC-089 / EC-023: the stored copy comes back from the Trash (under the new name when it replaces the file
        // that holds it); its file is already checked, so a replacement finishes at once.
        await repo.setTrashed(tx, accountId, stored.id, null);
        if (restoreName !== stored.filename) await repo.rename(tx, accountId, stored.id, restoreName);
        if (holder) await this.replaceWith(tx, accountId, [holder], stored.id, now);
        // RULE-158: added again is new knowledge, private whatever the deleted file was.
        else if (stored.share_scope !== null)
          await setSharing(tx, 'document', stored.id, { scope: 'private' });
        return { row: (await repo.find(tx, accountId, stored.id)) as repo.DocumentRow, reused: true };
      }

      let id: string;
      if (existing) {
        // An earlier upload of the same bytes never finished: a fresh slot for the same document.
        await repo.cancelReplaceJobs(tx, accountId, existing.id, now);
        await repo.reopen(tx, accountId, existing.id, input);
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
          purpose: 'knowledge',
          threadId: null,
        });
      }
      // D-4: a replacement shows the old file's access from the start (copied again when it completes).
      await repo.setAccess(
        tx,
        accountId,
        id,
        holder
          ? { scope: holder.access_scope, agentIds: holder.agent_ids }
          : (access ?? { scope: 'shared' as const, agentIds: [] }),
      );
      if (holder) {
        await copySharing(tx, 'document', holder.id, id);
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
  }

  // --- ENH-005: one live document per file name ---------------------------------------------------------------

  private nameLockKey(accountId: string, filename: string): string {
    return `document.name:${accountId}:${documentNameKey(filename)}`;
  }

  /**
   * The live knowledge file of one person that holds `filename` (same normalised name), other than `selfId`. A replacement
   * that is still waiting for its file does not hold the name; the document it replaces does. Chat attachments
   * never hold a name (RULE-074, EC-065).
   */
  private async holderOf(
    db: Db,
    accountId: string,
    filename: string,
    selfId: string | null,
    ownerId?: string,
  ): Promise<repo.DocumentRow | null> {
    const key = documentNameKey(filename);
    const rows = await repo.liveNames(db, accountId, ownerId);
    const holder = rows.find(
      (r) =>
        r.id !== selfId &&
        r.purpose === 'knowledge' &&
        !r.pending_replacement &&
        documentNameKey(r.filename) === key,
    );
    return holder ? ((await repo.find(db, accountId, holder.id)) ?? null) : null;
  }

  /**
   * ENH-005 / RULE-077 (CR-009 §3.5): knowledge files replaced by `byId` go to the Trash (RULE-064, restorable for
   * 30 days), in the caller's transaction. Only the files: their knowledge items (live or in the Trash) and pending
   * suggestions stay and are linked to `byId`, which takes the access and the sharing of the file it replaces (D-4,
   * RULE-158), so a Replace never changes which agents and people get the knowledge.
   */
  private async replaceWith(tx: Db, accountId: string, docs: { id: string }[], byId: string, now: Date) {
    for (const [i, doc] of docs.entries()) {
      const old = await repo.find(tx, accountId, doc.id);
      if (old && i === 0) {
        await repo.setAccess(tx, accountId, byId, { scope: old.access_scope, agentIds: old.agent_ids });
        await copySharing(tx, 'document', old.id, byId);
      }
      await repo.setTrashed(tx, accountId, doc.id, now);
      await repo.cancelReplaceJobs(tx, accountId, doc.id, now);
      await repo.relinkKnowledge(tx, accountId, doc.id, byId);
    }
  }

  /**
   * Sets a document's final status after extraction. For a replacement (ENH-005), in the same transaction: a
   * ready (or no-text) file moves every other live knowledge file with its name to the Trash (their Knowledge
   * Base items stay and are linked to the new file, RULE-077); a failed or rejected file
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
    await this.replaceWith(tx, accountId, replaced, id, now);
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
    if (!row.can_edit) throw new AppError('FORBIDDEN', { rule: 'RULE-158' });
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
    await this.deps.onStored?.(accountId);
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
      await this.knowledgeReady(accountId, id);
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

  /** CR-009 (FR-049): a ready knowledge file is added to knowledge without another click (US-058, TC-214). */
  private async knowledgeReady(accountId: string, id: string): Promise<void> {
    const { onKnowledgeReady } = this.deps;
    const row = await repo.find(this.deps.db, accountId, id);
    if (!onKnowledgeReady || !row || row.purpose !== 'knowledge' || row.trashed_at) return;
    try {
      await onKnowledgeReady(accountId, id);
    } catch (error) {
      logger.warn({
        event: 'documents.knowledge_add_failed',
        documentId: id,
        errorType: error instanceof AppError ? error.code : (error as Error).name,
      });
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
            { type: 'file', data: bytes, mediaType: row.mime_type },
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
    return documentToApi(row, await namesFor(this.deps.db, [row]));
  }

  /**
   * API-049: live documents, newest first. CR-009 (FR-095, RULE-074): the Files tab lists knowledge files only;
   * the attachments of one conversation are listed with `purpose = context` and its `threadId`.
   */
  async list(accountId: string, query: ListDocumentsQuery) {
    refuseBoth(query);
    await this.purgeExpired(accountId);
    const which = {
      accountId,
      purpose: query.purpose,
      threadId: query.purpose === 'context' ? (query.threadId ?? null) : null,
    };
    const paging =
      query.page === undefined
        ? undefined
        : pagingOf(query.page, query.limit, await repo.count(this.deps.db, which));
    const rows = await repo.list(this.deps.db, {
      ...which,
      offset: paging ? (paging.page - 1) * query.limit : 0,
      after: pageCursor(query.cursor),
      limit: query.limit + 1,
    });
    const names = await namesFor(this.deps.db, rows);
    const items = rows.slice(0, query.limit).map((row) => documentToApi(row, names));
    const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last ? encodeCursor({ at: new Date(last.created_at).toISOString(), id: last.id }) : null,
      ...(paging && { paging }),
    };
  }

  names(accountId: string): Promise<{ id: string; name: string }[]> {
    return repo.names(this.deps.db, accountId);
  }

  /**
   * API-050: a knowledge file goes to the Trash alone; the knowledge taken from it stays in use (RULE-064,
   * EC-073). A chat attachment leaves only with its conversation (RULE-075, OQ-16): 409.
   */
  async trash(accountId: string, id: string): Promise<void> {
    const { db, clock } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row || row.trashed_at) throw new AppError('NOT_FOUND');
    if (row.purpose === 'context') throw attachmentWithThread();
    if (!row.can_delete) throw new AppError('FORBIDDEN', { rule: 'RULE-158' });
    await repo.setTrashed(db, accountId, id, clock.now());
  }

  /**
   * API-107 for documents: within 30 days, else 410. ENH-005 / RULE-077: a knowledge file whose name is now held
   * by a live knowledge file answers 409 DOCUMENT_NAME_EXISTS; with `replace` the live one goes to the Trash (file
   * only), its knowledge is linked to the restored file and keeps its agents, in one transaction (EC-071). A chat
   * attachment comes back only with its conversation (RULE-075): 409.
   */
  async restore(accountId: string, id: string, options: { replace?: boolean } = {}): Promise<void> {
    const { db, clock } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row?.can_delete || !row.trashed_at) throw new AppError('NOT_FOUND');
    if (row.purpose === 'context') throw attachmentWithThread();
    if (row.purge_at && new Date(row.purge_at) <= clock.now()) {
      await this.purgeExpired(accountId);
      throw new AppError('GONE');
    }
    await db.transaction(async (tx) => {
      await repo.lockName(tx, this.nameLockKey(accountId, row.filename));
      const current = await repo.find(tx, accountId, id);
      if (!current?.trashed_at) throw new AppError('NOT_FOUND');
      const holder = await this.holderOf(tx, accountId, row.filename, id, row.owner_user_id);
      if (holder && !options.replace) throw nameExists(holder);
      if (holder && !row.can_edit) throw new AppError('FORBIDDEN', { rule: 'RULE-158' });
      await repo.setTrashed(tx, accountId, id, null);
      if (holder) await this.replaceWith(tx, accountId, [holder], id, clock.now());
      // EC-224: somebody else's file for the whole team has this name now, so this one comes back for its owner only.
      else if (current.share_scope === 'account' && (await repo.teamNameTaken(tx, id)))
        await setSharing(tx, 'document', id, { scope: 'private' });
    });
  }

  // --- CR-009: agent access per knowledge file (API-110, API-111; RULE-076) ------------------------------------

  private async knowledgeFile(accountId: string, id: string): Promise<repo.DocumentRow> {
    const row = await repo.find(this.deps.db, accountId, id);
    if (!row || row.purpose !== 'knowledge') throw new AppError('NOT_FOUND');
    if (row.purge_at && new Date(row.purge_at) <= this.deps.clock.now()) throw new AppError('NOT_FOUND');
    return row;
  }

  /** API-110: which agents may use a knowledge file (also in the Trash). A chat attachment: 404. */
  async getAccess(accountId: string, id: string): Promise<KnowledgeAccess> {
    return accessToApi(await this.knowledgeFile(accountId, id));
  }

  /**
   * API-111 (RULE-076, EC-074): sets the access of a knowledge file and, in the same transaction, of every item
   * taken from it (live or in the Trash) and of its pending suggestions; items still to come read it when they
   * are stored.
   */
  async setAccess(
    accountId: string,
    id: string,
    input: KnowledgeAccessInput,
  ): Promise<KnowledgeAccessResult> {
    const { db } = this.deps;
    if (!(await this.knowledgeFile(accountId, id)).can_edit)
      throw new AppError('FORBIDDEN', { rule: 'RULE-158' });
    const access = await this.checkedAccess(db, accountId, input);
    await db.transaction((tx) => repo.setAccess(tx, accountId, id, access));
    const row = (await repo.find(db, accountId, id)) as repo.DocumentRow;
    const followers = await repo.accessFollowers(db, accountId, id);
    return {
      documentId: id,
      access: accessToApi(row),
      kbItemsUpdated: followers.items,
      proposalsUpdated: followers.proposals,
    };
  }

  /**
   * API-164 (RULE-158, RULE-126): who else gets a knowledge file and everything taken from it. Names are unique among the
   * files for the whole team (EC-224): 409.
   */
  async setSharing(accountId: string, id: string, input: SharingInput): Promise<KnowledgeRights['sharing']> {
    const { db } = this.deps;
    const { filename } = await this.knowledgeFile(accountId, id);
    await db.transaction(async (tx) => {
      await repo.lockName(tx, this.nameLockKey(accountId, filename));
      await setSharing(tx, 'document', id, input);
    });
    const row = await repo.find(db, accountId, id);
    // Somebody else's file that an admin stopped is not visible to the admin any more.
    return row ? rightsOf(row, new Map()).sharing : { scope: input.scope, memberIds: [] };
  }

  /**
   * Job `document.copy_object` (CR-009 migration, data-model.md §2.6 backfill step 1): a chat file used in more
   * than one conversation got one copy per further conversation; its stored file and text are copied here so
   * an object key is never shared. Idempotent: an object already copied is left as it is.
   */
  async copyObject(accountId: string, id: string, sourceId: string): Promise<void> {
    const store = this.requireStore();
    const copy = await repo.find(this.deps.db, accountId, id);
    const source = await repo.find(this.deps.db, accountId, sourceId);
    if (!copy || !source) return;
    const pairs: [string | null, string | null, string][] = [
      [source.storage_key, copy.storage_key, copy.mime_type],
      [source.text_key, copy.text_key, 'text/plain; charset=utf-8'],
    ];
    for (const [from, to, contentType] of pairs) {
      if (!from || !to || (await store.exists(to))) continue;
      const bytes = await store.get(from);
      if (bytes) await store.put(to, bytes, contentType);
    }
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

  /** API-274 (RULE-181): one knowledge file of the Trash at once; what agents learned from it stays (RULE-064). */
  async deleteTrashed(accountId: string, id: string): Promise<void> {
    const { db, store } = this.deps;
    const row = await repo.find(db, accountId, id);
    if (!row?.can_delete) throw new AppError('NOT_FOUND');
    await db.transaction(async (tx) => {
      const file = await repo.lockTrashed(tx, accountId, id);
      if (!file) throw new AppError('NOT_FOUND');
      await deleteNow(store, [file.storage_key, ...(file.text_key ? [file.text_key] : [])]);
      await repo.deleteTrashed(tx, accountId, id);
    });
  }

  /** Files whose rows are gone. One that cannot be deleted now is deleted by the nightly step (EC-348). */
  async deleteStored(keys: string[]): Promise<void> {
    for (const key of keys) await this.deps.store?.delete(key).catch(() => undefined);
  }

  /**
   * A knowledge file's sections and current access for API-056 (RULE-076, EC-074); null when it is not a live
   * document of the account.
   */
  async knowledgeSource(accountId: string, id: string): Promise<KnowledgeSource | null> {
    const row = await repo.find(this.deps.db, accountId, id);
    if (!row || row.trashed_at) return null;
    return {
      filename: row.filename,
      purpose: row.purpose,
      ready: row.status === 'ready',
      sections: row.status === 'ready' ? await repo.chunks(this.deps.db, accountId, id) : [],
      access: { scope: row.access_scope, agentIds: [...(row.agent_ids ?? [])] },
      canEdit: row.can_edit,
    };
  }

  /** The current access of a knowledge file (live or in the Trash), or null when there is no such file. */
  async knowledgeAccess(
    accountId: string,
    id: string,
  ): Promise<{ scope: repo.AccessScope; agentIds: string[] } | null> {
    const row = await repo.find(this.deps.db, accountId, id);
    if (!row || row.purpose !== 'knowledge') return null;
    return { scope: row.access_scope, agentIds: [...(row.agent_ids ?? [])] };
  }
}
