import { z } from 'zod';

import { MAX_DESCRIPTION, MAX_GUESTS, MAX_LOCATION, MAX_TITLE } from './draft';
import { PARTS, PROVIDERS } from './provider';

export const appIdSchema = z.uuid();
export const appProviderSchema = z.enum(PROVIDERS);
const agentIds = z.array(z.uuid()).max(100);

/** API-258: `agreed` is the notice of RULE-149. */
export const appStartSchema = z.strictObject({
  parts: z.array(z.enum(PARTS)).min(1).max(3),
  agentIds,
  agreed: z.literal(true),
});
export type AppStart = z.output<typeof appStartSchema>;

/** API-259: what the provider adds to the address. Unknown values are ignored. */
export const appCallbackSchema = z.object({
  state: z.string().min(1).max(200),
  code: z.string().min(1).max(8_000).optional(),
  error: z.string().max(200).optional(),
  error_description: z.string().max(4_000).optional(),
});
export type AppCallback = z.output<typeof appCallbackSchema>;

/** API-260. */
export const appConnectionPatchSchema = z
  .strictObject({
    agentIds: agentIds.optional(),
    inToday: z.boolean().optional(),
    inReport: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'nothing to change' });
export type AppConnectionPatch = z.output<typeof appConnectionPatchSchema>;

const local = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/u);
/** API-265: local times of the person. `version` is the card the person sees. */
export const appActionPatchSchema = z.strictObject({
  version: z.number().int().min(1),
  scope: z.enum(['one', 'all']).optional(),
  title: z.string().max(MAX_TITLE).optional(),
  start: local.optional(),
  end: local.optional(),
  allDay: z.boolean().optional(),
  location: z.string().max(MAX_LOCATION).nullable().optional(),
  description: z.string().max(MAX_DESCRIPTION).nullable().optional(),
  guests: z.array(z.string().max(254)).max(MAX_GUESTS).optional(),
});
export type AppActionPatch = z.output<typeof appActionPatchSchema>;
/** API-266. */
export const appActionConfirmSchema = z.strictObject({ version: z.number().int().min(1) });
/** API-268. */
export const appSwitchSchema = z.strictObject({ enabled: z.boolean() });
/** The cards of the open conversation. */
export const appActionsQuerySchema = z.object({ threadId: z.uuid() });
