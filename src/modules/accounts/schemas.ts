import { z } from 'zod';

import { organizationNameSchema } from '@/lib/account-name';

/**
 * API-136 `CreateAccountRequest` (CR-021): only a personal account. A team is created by its payment (RULE-138), never here;
 * no region field exists (RULE-102).
 */
export const createAccountRequestSchema = z.strictObject({
  accountType: z.literal('individual'),
  uiLanguage: z.enum(['ar', 'en']),
});
export type CreateAccountInput = z.output<typeof createAccountRequestSchema>;

/** API-137 `ActiveAccountRequest`. */
export const activeAccountRequestSchema = z.strictObject({ accountId: z.uuid() });

/** API-144, API-165 `ConfirmPhraseRequest`. */
export const confirmPhraseSchema = z.strictObject({ confirmationPhrase: z.string().max(200) });

/** API-147 `AccountPatch`. */
export const accountPatchSchema = z.strictObject({ name: organizationNameSchema });
