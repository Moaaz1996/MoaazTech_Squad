import { z } from 'zod';

import { organizationNameSchema } from '@/lib/account-name';
import { organizationNameMatches } from '@/modules/auth';

/** API-136 `CreateAccountRequest` (CR-020 C2): the same choices as sign-up; no region field exists (RULE-102). */
export const createAccountRequestSchema = z
  .strictObject({
    accountType: z.enum(['individual', 'organization']),
    organizationName: organizationNameSchema.optional(),
    uiLanguage: z.enum(['ar', 'en']),
  })
  .superRefine(organizationNameMatches);
export type CreateAccountInput = z.output<typeof createAccountRequestSchema>;

/** API-137 `ActiveAccountRequest`. */
export const activeAccountRequestSchema = z.strictObject({ accountId: z.uuid() });

/** API-147 `AccountPatch`. */
export const accountPatchSchema = z.strictObject({ name: organizationNameSchema });
