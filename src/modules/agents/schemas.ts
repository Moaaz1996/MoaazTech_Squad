import { z } from 'zod';

import { AGENT_COLOUR_KEYS, type AgentColourChoice } from '@/lib/agent-colours';

/** RULE-047: the instruction limit, in characters (Unicode code points, as Postgres `char_length`). */
export const MAX_INSTRUCTION_CHARS = 8000;
/** RULE-067 (confirmed default). */
export const MAX_ENABLED_AGENTS = 20;

/** Upper bound for the raw text before the RULE-047 check, so oversize text gets INSTRUCTIONS_TOO_LONG (422). */
const RAW_TEXT_MAX = 64_000;

const name = z.string().trim().min(1).max(60);
const role = z.string().trim().min(1).max(300);
// OpenAPI: ^[\p{L}\p{N}_]{1,40}$. A leading "@" typed by the owner is accepted and removed.
const alias = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, ''))
  .pipe(z.string().regex(/^[\p{L}\p{N}_]{1,40}$/u));
const aliases = z.array(alias).min(1).max(10);
const instructions = z.string().max(RAW_TEXT_MAX);

export const modelRefSchema = z.strictObject({
  connectionId: z.uuid(),
  modelId: z.string().trim().min(1).max(200),
});

/** API-027 CreateAgentRequest. */
export const createAgentSchema = z.strictObject({
  nameEn: name,
  nameAr: name,
  aliases,
  roleEn: role,
  roleAr: role,
  instructions,
  model: modelRefSchema.optional(),
  enabled: z.boolean().default(true),
});
export type CreateAgentInput = z.infer<typeof createAgentSchema>;

/** API-029 UpdateAgentRequest (minProperties: 1). */
export const updateAgentSchema = z
  .strictObject({
    nameEn: name.optional(),
    nameAr: name.optional(),
    aliases: aliases.optional(),
    roleEn: role.optional(),
    roleAr: role.optional(),
    model: modelRefSchema.nullable().optional(),
    enabled: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field' });
export type UpdateAgentInput = z.infer<typeof updateAgentSchema>;

/** API-032 CreateInstructionVersionRequest. */
export const createInstructionVersionSchema = z.strictObject({ text: instructions });

/** API-026 query. */
export const listAgentsQuerySchema = z.object({
  enabled: z.enum(['true', 'false']).optional(),
});

/** API-031 query (Cursor, Limit parameters). */
export const listVersionsQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const agentIdSchema = z.uuid();

/** CR-012 (FR-103, D-3): the 8 palette keys of design-system.md §2.4 (AgentColour). */
export const AGENT_COLOURS = AGENT_COLOUR_KEYS;
export type AgentColour = AgentColourChoice;

/** API-114 AgentColourRequest: a palette key, or null = automatic. */
export const agentColourSchema = z.strictObject({ colour: z.enum(AGENT_COLOURS).nullable() });
export type AgentColourInput = z.infer<typeof agentColourSchema>;

/**
 * API-030 request body (owner decision OQ-5): what happens to KB items only the deleted agent can see.
 * "trash" (default) moves them to the Trash; { transferTo } makes them private to another agent.
 */
export const deleteAgentSchema = z.strictObject({
  kbItems: z.union([z.literal('trash'), z.strictObject({ transferTo: z.uuid() })]).default('trash'),
});
export type DeleteAgentInput = z.infer<typeof deleteAgentSchema>;
