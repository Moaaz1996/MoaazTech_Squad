import { z } from 'zod';

import { AI_PROVIDERS } from './providers';

export const transferAckRequestSchema = z.strictObject({
  provider: z.enum(AI_PROVIDERS),
  noticeVersion: z.number().int().min(1),
});

/** API-115 (CR-012, RULE-082) and API-276 (CR-040, RULE-183): 1–50 Trash items of any type. */
export const MAX_BULK_RESTORE = 50;
export const TRASH_TYPES = ['thread', 'kb_item', 'document', 'note', 'task', 'meeting'] as const;

export const bulkRestoreSchema = z.strictObject({
  items: z
    .array(z.strictObject({ type: z.enum(TRASH_TYPES), id: z.uuid() }))
    .min(1)
    .max(MAX_BULK_RESTORE),
});

/** API-276: the same body as API-115. */
export const bulkDeleteSchema = bulkRestoreSchema;
