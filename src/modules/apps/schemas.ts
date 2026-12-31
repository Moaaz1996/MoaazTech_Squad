import { z } from 'zod';

import { knowledgeAccessSchema } from '@/modules/documents';

import { MAX_DESCRIPTION, MAX_GUESTS, MAX_LOCATION, MAX_TITLE } from './draft';
import { MAX_MAIL_TEXT, MAX_RECIPIENTS, MAX_SUBJECT } from './mail';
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
  picked_file_ids: z.string().max(6_000).optional(),
  error: z.string().max(200).optional(),
  error_description: z.string().max(4_000).optional(),
});
export type AppCallback = z.output<typeof appCallbackSchema>;

/** The id of a file or folder at the provider. It becomes a part of an address, so no "/" and no "..". */
export const fileIdSchema = z
  .string()
  .regex(/^[\w!%.~-]{1,500}$/u)
  .refine((id) => !id.includes('..'));
export const appFolderQuerySchema = z.object({ folder: fileIdSchema.optional() });
/** Where Google's window brings the person back to: Knowledge or a conversation. */
export const appWindowSchema = z.strictObject({ place: z.union([z.literal('knowledge'), z.uuid()]) });
/** API-263: like an upload (API-046), but the file comes from the connected account. */
export const appFileSchema = z
  .strictObject({
    fileId: fileIdSchema,
    purpose: z.enum(['context', 'knowledge']),
    threadId: z.uuid().optional(),
    replaceDocumentId: z.uuid().optional(),
    access: knowledgeAccessSchema.optional(),
  })
  .refine((v) => (v.purpose === 'context') === (v.threadId !== undefined), { path: ['threadId'] })
  .refine((v) => v.purpose === 'knowledge' || (!v.access && !v.replaceDocumentId), { path: ['purpose'] });
export type AppFileInput = z.output<typeof appFileSchema>;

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
/** API-265: an event has the first fields, a mail the last four. Local times of the person. `version` is the card the person sees. */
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
  to: z.array(z.string().max(254)).max(MAX_RECIPIENTS).optional(),
  cc: z.array(z.string().max(254)).max(MAX_RECIPIENTS).optional(),
  subject: z.string().max(MAX_SUBJECT).optional(),
  text: z.string().max(MAX_MAIL_TEXT).optional(),
});
export type AppActionPatch = z.output<typeof appActionPatchSchema>;
/** API-266. */
export const appActionConfirmSchema = z.strictObject({
  version: z.number().int().min(1),
  /** The chosen option of Google's question (DEF-055). */
  answer: z.string().min(1).max(100).optional(),
});
/** API-268. */
export const appSwitchSchema = z.strictObject({ enabled: z.boolean() });
/** The cards of the open conversation. */
export const appActionsQuerySchema = z.object({ threadId: z.uuid() });
