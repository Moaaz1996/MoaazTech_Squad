import { z } from 'zod';

export const MAX_INSTRUCTION_CHARS = 8000;
export const MAX_ALIASES = 10;

const name = z.string().trim().min(1).max(60);
const role = z.string().trim().min(1).max(300);
/** A missing or empty reason is answered with `REASON_REQUIRED` (RULE-117) by the database, not as a malformed request. */
const reason = z.string().max(500).default('');

/** RULE-006: one word that can follow an @. */
const alias = z
  .string()
  .trim()
  .transform((text) => text.replace(/^@/, ''))
  .pipe(z.string().regex(/^[\p{L}\p{N}_]{1,40}$/u));

/** Everything a customer meets of an agent belongs to a version (RULE-114). */
const content = {
  nameEn: name,
  nameAr: name,
  roleEn: role,
  roleAr: role,
  aliases: z.array(alias).min(1).max(MAX_ALIASES),
  disclaimer: z.enum(['legal', 'finance', 'hr']).nullable().default(null),
  // The exact limit counts characters, not UTF-16 units (INSTRUCTIONS_TOO_LONG, RULE-047).
  instructions: z.string().trim().min(1).max(50_000),
  /** False: keep it as a draft. True: ask the platform owner to publish it. */
  submit: z.boolean().default(true),
  reason,
};

/** API-188 `CatalogueAgentCreate`. */
export const catalogueAgentCreateSchema = z.strictObject({
  ...content,
  visibility: z.enum(['all', 'restricted']).default('all'),
});
export type CatalogueAgentCreate = z.output<typeof catalogueAgentCreateSchema>;

/** API-190 `CatalogueVersionCreate`. */
export const catalogueVersionCreateSchema = z.strictObject(content);
export type CatalogueVersionCreate = z.output<typeof catalogueVersionCreateSchema>;

/** API-189 `CatalogueAgentPatch`. */
export const catalogueAgentPatchSchema = z
  .strictObject({
    enabled: z.boolean().optional(),
    visibility: z.enum(['all', 'restricted']).optional(),
    reason,
  })
  .refine((body) => body.enabled !== undefined || body.visibility !== undefined, {
    message: 'nothing to change',
  });
export type CatalogueAgentPatch = z.output<typeof catalogueAgentPatchSchema>;

/** API-212: `revision` is the text the platform owner has read (SEC-065). */
export const cataloguePublishSchema = z.strictObject({ revision: z.number().int().min(1), reason });
export type CataloguePublish = z.output<typeof cataloguePublishSchema>;

/** API-191, API-213 `CatalogueDecision`. */
export const catalogueDecisionSchema = z.strictObject({ reason });

/** API-192 `CatalogueAgentAccounts` with the reason. */
export const catalogueAccountsSchema = z.strictObject({
  accountIds: z
    .array(z.uuid())
    .max(1000)
    .transform((ids) => [...new Set(ids)]),
  reason,
});

export const catalogueAgentIdSchema = z.uuid();
export const catalogueVersionSchema = z.coerce.number().int().min(1).max(1_000_000);
/** API-240 query. */
export const catalogueDetailQuerySchema = z.object({ version: catalogueVersionSchema.optional() });
