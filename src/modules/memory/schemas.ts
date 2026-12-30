import { z } from 'zod';

import { MAX_MEMORY_CHARS } from './learn';

export const memoryIdSchema = z.uuid();
/** API-251, API-254 query. */
export const memoryAgentQuerySchema = z.object({ agentId: z.uuid() });
/** API-252. */
export const memoryUpdateSchema = z.strictObject({
  content: z
    .string()
    .trim()
    .min(1)
    .refine((text) => [...text].length <= MAX_MEMORY_CHARS, {
      message: `At most ${MAX_MEMORY_CHARS} characters.`,
    }),
});
/** API-255. */
export const memorySwitchSchema = z.strictObject({ enabled: z.boolean() });
