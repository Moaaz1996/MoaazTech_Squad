import { z } from 'zod';

import { AI_PROVIDERS } from '@/modules/privacy';

export const platformAiRoleSchema = z.enum(['primary', 'backup']);
export type PlatformAiRole = z.output<typeof platformAiRoleSchema>;

/** API-235 `PlatformAiConnectionSave`. An OpenRouter key is pasted here too: the portal has no OpenRouter sign-in. */
export const platformAiSaveSchema = z
  .strictObject({
    provider: z.enum(AI_PROVIDERS),
    label: z.string().trim().max(60).optional(),
    apiKey: z.string().trim().min(8).max(512),
    baseUrl: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
  })
  .superRefine((v, ctx) => {
    if ((v.provider === 'openai_compatible') !== (v.baseUrl !== undefined))
      ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: 'required for openai_compatible only' });
  });
export type PlatformAiSave = z.output<typeof platformAiSaveSchema>;
