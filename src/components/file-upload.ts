'use client';

import type { Locale } from '@/lib/i18n/config';

import { api, type Problem } from './api-client';
import type { RightsView } from './knowledge-sharing';

/**
 * Browser side of document uploads (US-019, ADR-006): type, size and count checks (RULE-011), SHA-256 so
 * identical files are reused without uploading again (EC-023), PUT straight to storage with the signed URL,
 * then the server checks and extracts the text.
 */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_FILES = 10;
export const ACCEPT = '.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg';

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

export interface DocumentView extends RightsView {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: 'awaiting_upload' | 'processing' | 'ready' | 'no_text' | 'rejected' | 'failed';
  rejectionReason: string | null;
  noTextReason: string | null;
  pageCount: number | null;
  createdAt: string;
  /** CR-009 (RULE-074): a knowledge file, or a chat attachment of `threadId`. */
  purpose?: 'context' | 'knowledge';
  threadId?: string | null;
  /** Knowledge files only (RULE-076): which agents may use its items. */
  access?: KnowledgeAccessView;
  /** Knowledge files only: live knowledge items taken from the file. */
  kbItemCount?: number;
  replacesDocumentId?: string | null;
  /** CR-035: the person's own copy of a file from a connected app. */
  source?: 'microsoft' | 'google' | null;
}

/** RULE-076: all agents (`shared`), or the chosen agents. An `agents` file with no agent waits for a choice (D-9). */
export interface KnowledgeAccessView {
  scope: 'shared' | 'agents';
  agentIds?: string[];
}

/** CR-009: where an upload goes. A chat attachment belongs to its conversation; there is no stored-only upload. */
export type UploadTarget =
  | { purpose: 'context'; threadId: string }
  | { purpose: 'knowledge'; access: KnowledgeAccessView; replaceDocumentId?: string };

export type UploadResult =
  | { ok: true; document: DocumentView; duplicate: boolean }
  | {
      ok: false;
      code: string;
      title: string;
      /** DOCUMENT_NAME_EXISTS (ENH-005): the live document with the same name, to offer Replace or Cancel. */
      existing?: { id: string; filename: string };
    };

export function mimeFor(name: string): string | null {
  const ext = /\.([^.]+)$/u.exec(name)?.[1]?.toLowerCase();
  return ext ? (MIME_BY_EXT[ext] ?? null) : null;
}

/** Client-side RULE-011 check (the server checks again). */
export function precheck(file: File): 'FILE_TYPE_NOT_ALLOWED' | 'FILE_TOO_LARGE' | null {
  if (!mimeFor(file.name)) return 'FILE_TYPE_NOT_ALLOWED';
  if (file.size > MAX_FILE_BYTES) return 'FILE_TOO_LARGE';
  return null;
}

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until the server has checked the file (ready, no_text, rejected or failed). */
export async function waitForDocument(
  locale: Locale,
  id: string,
  timeoutMs = 90_000,
): Promise<DocumentView | null> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const res = await api<DocumentView>(locale, `/documents/${id}`);
    if (!res.ok) return null;
    if (res.data.status !== 'processing' && res.data.status !== 'awaiting_upload') return res.data;
    await wait(800);
  }
  return null;
}

export async function uploadFile(locale: Locale, file: File, target: UploadTarget): Promise<UploadResult> {
  const mimeType = mimeFor(file.name);
  if (!mimeType) return { ok: false, code: 'FILE_TYPE_NOT_ALLOWED', title: '' };
  const start = await api<{
    document: DocumentView;
    duplicate: boolean;
    upload: { uploadUrl: string; headers: Record<string, string> } | null;
  }>(locale, '/documents/upload-url', {
    method: 'POST',
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    body: {
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
      sha256: await sha256Hex(file),
      ...(target.purpose === 'context'
        ? { purpose: 'context', threadId: target.threadId }
        : {
            purpose: 'knowledge',
            access: target.access,
            // ENH-005: the owner chose Replace for the live knowledge file with the same name.
            ...(target.replaceDocumentId ? { replaceDocumentId: target.replaceDocumentId } : {}),
          }),
    },
  });
  if (!start.ok) return fail(start.problem);
  if (!start.data.upload) return { ok: true, document: start.data.document, duplicate: true };
  const put = await fetch(start.data.upload.uploadUrl, {
    method: 'PUT',
    headers: start.data.upload.headers,
    body: file,
  }).catch(() => null);
  if (!put?.ok) return { ok: false, code: 'SERVICE_UNAVAILABLE', title: '' };
  const done = await api<DocumentView>(locale, `/documents/${start.data.document.id}/complete`, {
    method: 'POST',
  });
  if (!done.ok) return fail(done.problem);
  return checked(locale, done.data);
}

async function checked(locale: Locale, document: DocumentView): Promise<UploadResult> {
  const final = await waitForDocument(locale, document.id);
  return { ok: true, document: final ?? document, duplicate: false };
}

/** CR-035 (API-263): the server copies one chosen file from OneDrive or Google Drive; the same rules and answers as an upload. */
export async function importFile(
  locale: Locale,
  connectionId: string,
  fileId: string,
  target: UploadTarget,
): Promise<UploadResult> {
  return copied(locale, `/apps/${connectionId}/files/import`, { fileId, ...target });
}
/** API-264, "Get newest version". */
export function refreshFile(locale: Locale, documentId: string): Promise<UploadResult> {
  return copied(locale, `/documents/${documentId}/refresh`);
}
async function copied(locale: Locale, path: string, body?: unknown): Promise<UploadResult> {
  const res = await api<{ document: DocumentView; duplicate: boolean }>(locale, path, {
    method: 'POST',
    body,
  });
  if (!res.ok) return fail(res.problem);
  return res.data.duplicate ? { ok: true, ...res.data } : checked(locale, res.data.document);
}

function fail(problem: Problem): UploadResult {
  return {
    ok: false,
    code: problem.code,
    title: problem.title,
    ...(problem.existingDocument ? { existing: problem.existingDocument } : {}),
  };
}
