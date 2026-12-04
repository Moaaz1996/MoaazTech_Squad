import { z } from 'zod';

export const documentIdSchema = z.uuid();

/**
 * API-046 body. Type and size are domain checks with their own 422 codes (FILE_TYPE_NOT_ALLOWED,
 * FILE_TOO_LARGE, RULE-011); the schema only bounds what it accepts.
 */
export const uploadUrlSchema = z.strictObject({
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(200),
  sizeBytes: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  purpose: z.enum(['context', 'knowledge']),
  /**
   * ENH-005 (DEV-104): the owner chose "Replace" after a 409 DOCUMENT_NAME_EXISTS. The id of the live document
   * with the same name; it moves to the Trash only when the new file is ready.
   */
  replaceDocumentId: z.uuid().optional(),
});

export const listDocumentsQuerySchema = z.strictObject({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** ENH-005 (DEV-104): `?replace=true` on API-107 for a document whose name is now used by a live document. */
export const restoreQuerySchema = z.strictObject({
  replace: z.enum(['true', 'false']).optional(),
});

export type UploadUrlInput = z.infer<typeof uploadUrlSchema>;
