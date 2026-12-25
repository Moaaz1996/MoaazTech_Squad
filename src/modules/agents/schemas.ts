import { z } from 'zod';

import { AGENT_COLOUR_KEYS, type AgentColourChoice } from '@/lib/agent-colours';

export const modelRefSchema = z.strictObject({
  connectionId: z.uuid(),
  modelId: z.string().trim().min(1).max(200),
});

/** API-029 UpdateAgentRequest: the settings of the account; names, role and aliases belong to the catalogue (RULE-114). */
export const updateAgentSchema = z
  .strictObject({
    model: modelRefSchema.nullable().optional(),
    enabled: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field' });
export type UpdateAgentInput = z.infer<typeof updateAgentSchema>;

/** API-026 query. */
export const listAgentsQuerySchema = z.object({
  enabled: z.enum(['true', 'false']).optional(),
});

export const agentIdSchema = z.uuid();

/** API-162 `AgentAvailability` (RULE-114): every member, or the listed ones. */
export const agentAvailabilitySchema = z
  .strictObject({
    mode: z.enum(['all', 'chosen']),
    memberIds: z.array(z.uuid()).max(1000).optional(),
  })
  .refine(({ mode, memberIds = [] }) => (mode === 'chosen') === memberIds.length > 0, {
    path: ['memberIds'],
    message: 'at least one member, and only for "chosen"',
  });
export type AgentAvailabilityInput = z.infer<typeof agentAvailabilitySchema>;

/** CR-012 (FR-103, D-3): the 8 palette keys of design-system.md §2.4 (AgentColour). */
export const AGENT_COLOURS = AGENT_COLOUR_KEYS;
export type AgentColour = AgentColourChoice;

/** API-114 AgentColourRequest: a palette key, or null = automatic. */
export const agentColourSchema = z.strictObject({ colour: z.enum(AGENT_COLOURS).nullable() });
export type AgentColourInput = z.infer<typeof agentColourSchema>;
