import { z } from 'zod';

import { AI_PROVIDERS } from '@/modules/privacy';

const purpose = z.enum(['chat', 'speech', 'embedding']);
const role = z.enum(['primary', 'backup']);

/** API-015. RULE-049: only API keys here; OpenRouter connects through API-016. */
export const createConnectionSchema = z
  .strictObject({
    purpose,
    role,
    provider: z.enum(AI_PROVIDERS),
    label: z.string().max(60).optional(),
    apiKey: z.string().min(8).max(512),
    baseUrl: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.provider === 'openrouter') {
      ctx.addIssue({ code: 'custom', path: ['provider'], message: 'use Connect OpenRouter (API-016)' });
    }
    if (v.provider === 'openai_compatible' && !v.baseUrl) {
      ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: 'required for openai_compatible' });
    }
    if (v.provider !== 'openai_compatible' && v.baseUrl !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: 'only for openai_compatible' });
    }
  });

export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;

/** API-018 (minProperties: 1). */
export const updateConnectionSchema = z
  .strictObject({ label: z.string().max(60).optional(), role: role.optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field' });

/** API-016 */
export const openRouterStartSchema = z.strictObject({ purpose, role });

/** API-017 query */
export const openRouterCallbackSchema = z.object({
  code: z.string().min(1).max(512),
  state: z.string().min(1).max(200),
});

export const connectionIdSchema = z.uuid();

/** API-021 query */
export const listModelsQuerySchema = z.object({ connectionId: z.uuid() });
