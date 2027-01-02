import { z } from 'zod';

import { pageNumberSchema } from '@/lib/pagination';

export const documentIdSchema = z.uuid();

/** CR-009 (RULE-076): the agents a knowledge file is for; `agents` names 1..20 agents. */
export const knowledgeAccessSchema = z
  .strictObject({
    scope: z.enum(['shared', 'agents']),
    agentIds: z.array(z.uuid()).min(1).max(20).optional(),
  })
  .refine((v) => v.scope === 'shared' || (v.agentIds?.length ?? 0) > 0, {
    message: 'Choose at least one agent.',
    path: ['agentIds'],
  });

/**
 * API-046 body. Type and size are domain checks with their own 422 codes (FILE_TYPE_NOT_ALLOWED,
 * FILE_TOO_LARGE, RULE-011); the schema only bounds what it accepts. CR-009 (RULE-074): `context` is a chat
 * attachment and needs its conversation (`threadId`); `knowledge` is a knowledge file with an optional access
 * (default all agents). There is no stored-only upload.
 */
export const uploadUrlSchema = z
  .strictObject({
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(1).max(200),
    sizeBytes: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    purpose: z.enum(['context', 'knowledge']),
    threadId: z.uuid().optional(),
    /**
     * ENH-005 (DEV-104): the owner chose "Replace" after a 409 DOCUMENT_NAME_EXISTS. The id of the live knowledge
     * file with the same name; it moves to the Trash only when the new file is ready.
     */
    replaceDocumentId: z.uuid().optional(),
    access: knowledgeAccessSchema.optional(),
  })
  .refine((v) => v.purpose !== 'context' || v.threadId !== undefined, {
    message: 'A chat attachment needs its conversation.',
    path: ['threadId'],
  })
  .refine((v) => v.purpose !== 'knowledge' || v.threadId === undefined, {
    message: 'A knowledge file belongs to no conversation.',
    path: ['threadId'],
  })
  .refine((v) => v.purpose === 'knowledge' || (v.access === undefined && v.replaceDocumentId === undefined), {
    message: 'Only knowledge files have an agent access or replace a file.',
    path: ['purpose'],
  });

/** API-049 (CR-009): knowledge files (default), or the attachments of one conversation. */
export const listDocumentsQuerySchema = z
  .strictObject({
    purpose: z.enum(['knowledge', 'context']).default('knowledge'),
    threadId: z.uuid().optional(),
    cursor: z.string().optional(),
    page: pageNumberSchema,
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((v) => v.purpose !== 'context' || v.threadId !== undefined, {
    message: 'Chat attachments are listed per conversation.',
    path: ['threadId'],
  });

/** ENH-005 (DEV-104): `?replace=true` on API-107 for a document whose name is now used by a live document. */
export const restoreQuerySchema = z.strictObject({
  replace: z.enum(['true', 'false']).optional(),
});

export type UploadUrlInput = z.infer<typeof uploadUrlSchema>;
export type KnowledgeAccessInput = z.infer<typeof knowledgeAccessSchema>;
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
