import { z } from 'zod';

import { pageNumberSchema } from '@/lib/pagination';

/** RULE-009: an owner message has at most 20,000 characters (counted as code points, like Postgres). */
export const MAX_MESSAGE_CHARS = 20_000;
/** RULE-011: at most 10 documents per message. */
export const MAX_DOCUMENTS = 10;
export const THREAD_TITLE_MAX = 80;
/** RULE-080 (CR-012): at most 10 pinned conversations not in the Trash (enforced by a database trigger). */
export const MAX_PINNED_THREADS = 10;

export const threadIdSchema = z.uuid();
export const messageIdSchema = z.uuid();
export const turnIdSchema = z.uuid();

const title = z
  .string()
  .trim()
  .min(1)
  .refine((v) => Array.from(v).length <= THREAD_TITLE_MAX, {
    message: `At most ${THREAD_TITLE_MAX} characters.`,
  });

export const createThreadSchema = z.strictObject({ title: title.optional() });

export const updateThreadSchema = z
  .strictObject({
    title: title.optional(),
    status: z.enum(['active', 'archived']).optional(),
    pinned: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field.' });

export const listThreadsQuerySchema = z.strictObject({
  q: z.string().trim().max(200).optional(),
  status: z.enum(['active', 'archived', 'trashed']).default('active'),
  cursor: z.string().optional(),
  page: pageNumberSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const pageQuerySchema = z.strictObject({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * API-041 body. Length and "not empty" are domain checks with their own 422 codes (MESSAGE_TOO_LONG,
 * MESSAGE_EMPTY); the schema only bounds the size it accepts.
 */
export const sendMessageSchema = z.strictObject({
  content: z.string().max(200_000),
  agentIds: z.array(z.uuid()).max(20).optional(),
  documentIds: z.array(z.uuid()).max(100).optional(),
  discuss: z.boolean().default(false),
  confirmToken: z.string().min(1).max(2_000).optional(),
  /** RULE-164: one skill at most; its agent is called with the message. */
  skill: z.strictObject({ agentId: z.uuid(), key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/) }).optional(),
});

export type CreateThreadInput = z.infer<typeof createThreadSchema>;
export type UpdateThreadInput = z.infer<typeof updateThreadSchema>;
export type ListThreadsQuery = z.infer<typeof listThreadsQuerySchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
