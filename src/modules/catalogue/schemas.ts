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

/** RULE-164: a prepared task. Customers never see `method`. */
export const MAX_SKILLS = 6;
export const MAX_METHOD_CHARS = 4000;
const longest = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .refine((text) => [...text].length <= max, { message: `At most ${max} characters.` });
const skillSchema = z.strictObject({
  key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  nameEn: longest(60),
  nameAr: longest(60),
  descriptionEn: longest(200),
  descriptionAr: longest(200),
  hintEn: longest(300),
  hintAr: longest(300),
  method: longest(MAX_METHOD_CHARS),
});
export type CatalogueSkill = z.output<typeof skillSchema>;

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
  /** Missing: the draft keeps the skills it has. */
  skills: z
    .array(skillSchema)
    .max(MAX_SKILLS)
    .refine((list) => new Set(list.map((s) => s.key)).size === list.length, { message: 'Each key once.' })
    .optional(),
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

/** RULE-147 (P). */
export const MAX_TRAINING_TEXT_CHARS = 20_000;
const training = {
  title: z.string().trim().min(1).max(200),
  /** Staff confirm that the platform may use it for its customers and that it has no customer data and no secrets. */
  rightsConfirmed: z.literal(true),
};

/** API-241 `CatalogueKnowledgeCreate`. The title of a file is its name. */
export const catalogueKnowledgeCreateSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('text'),
    ...training,
    text: z
      .string()
      .trim()
      .min(1)
      .refine((text) => [...text].length <= MAX_TRAINING_TEXT_CHARS, { message: 'Max 20,000 characters.' }),
  }),
  z.strictObject({
    kind: z.literal('file'),
    ...training,
    mimeType: z.string().max(150),
    sizeBytes: z.number().int().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
]);
export type CatalogueKnowledgeCreate = z.output<typeof catalogueKnowledgeCreateSchema>;

/** API-239 `AgentTestRequest`: the whole test chat; the last message is the question. */
export const agentTestSchema = z
  .strictObject({
    messages: z
      .array(z.strictObject({ from: z.enum(['staff', 'agent']), text: z.string().trim().min(1).max(20_000) }))
      .min(1)
      .max(20),
    modelId: z.string().min(1).max(200).optional(),
    /** RULE-164: test with a skill of this version. */
    skill: z.string().max(40).optional(),
  })
  .refine(({ messages }) => messages.at(-1)?.from === 'staff', {
    path: ['messages'],
    message: 'The last message is the question of the staff member.',
  });
export type AgentTestInput = z.output<typeof agentTestSchema>;

export const catalogueKnowledgeIdSchema = z.uuid();
export const catalogueAgentIdSchema = z.uuid();
export const catalogueVersionSchema = z.coerce.number().int().min(1).max(1_000_000);
/** API-240 query. */
export const catalogueDetailQuerySchema = z.object({ version: catalogueVersionSchema.optional() });
