import { z } from 'zod';

import { pageNumberSchema } from '@/lib/pagination';

/** KbItem.body / Proposal.text: 1..8,000 characters (data-model.md kb_item.body). */
export const MAX_KB_BODY = 8_000;
export const KB_TOP_K = 6;

const isoDate = z.iso.date();
const body = z
  .string()
  .trim()
  .min(1)
  .refine((v) => Array.from(v).length <= MAX_KB_BODY, { message: `At most ${MAX_KB_BODY} characters.` });
const title = z.string().trim().max(200);
const agentIds = z.array(z.uuid()).max(20);

export const kbItemIdSchema = z.uuid();
export const proposalIdSchema = z.uuid();

export const resolutionSchema = z
  .strictObject({
    action: z.enum(['keep_both', 'replace', 'discard']),
    replaceItemId: z.uuid().optional(),
  })
  .refine((r) => r.action !== 'replace' || r.replaceItemId !== undefined, {
    message: 'replaceItemId is required for replace.',
    path: ['replaceItemId'],
  });

const scoped = <T extends { scope: 'shared' | 'agents'; agentIds?: string[] }>(v: T) =>
  v.scope === 'shared' || (v.agentIds?.length ?? 0) > 0;
const scopeMessage = { message: 'Choose at least one agent for this scope.', path: ['agentIds'] };

export const createKbItemSchema = z
  .strictObject({
    title: title.optional(),
    body,
    scope: z.enum(['shared', 'agents']),
    agentIds: agentIds.optional(),
    validUntil: isoDate.optional(),
    sourceRef: z.string().trim().max(500).optional(),
    resolution: resolutionSchema.optional(),
  })
  .refine(scoped, scopeMessage);

export const updateKbItemSchema = z
  .strictObject({
    title: title.optional(),
    body: body.optional(),
    scope: z.enum(['shared', 'agents']).optional(),
    agentIds: agentIds.optional(),
    validUntil: isoDate.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field.' })
  .refine((v) => v.scope !== 'agents' || v.agentIds === undefined || v.agentIds.length > 0, scopeMessage);

export const listKbQuerySchema = z.strictObject({
  q: z.string().trim().max(200).optional(),
  scope: z.enum(['shared', 'agents']).optional(),
  agentId: z.uuid().optional(),
  stale: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** RULE-197: the items taken from this knowledge file. */
  documentId: z.uuid().optional(),
  cursor: z.string().optional(),
  page: pageNumberSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** API-056. CR-009 (RULE-076): `scope` and `agentIds` are accepted but ignored; the file's access applies. */
export const kbFromDocumentSchema = z.strictObject({
  documentId: z.uuid(),
  scope: z.enum(['shared', 'agents']).optional(),
  agentIds: agentIds.optional(),
  validUntil: isoDate.optional(),
});

export const listProposalsQuerySchema = z.strictObject({
  status: z.enum(['pending', 'accepted', 'rejected', 'expired']).default('pending'),
  dailyReportId: z.uuid().optional(),
  cursor: z.string().optional(),
  page: pageNumberSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const proposalDecisionSchema = z
  .strictObject({
    decision: z.enum(['accept', 'reject']),
    editedText: body.optional(),
    scope: z.enum(['shared', 'agents']).optional(),
    agentIds: agentIds.optional(),
    conflictResolution: resolutionSchema.optional(),
  })
  .refine((v) => v.scope !== 'agents' || v.agentIds === undefined || v.agentIds.length > 0, scopeMessage);

/** API-112 (CR-009, RULE-078): the answer to an in-chat knowledge question. */
export const knowledgeAnswerSchema = z.strictObject({
  choice: z.enum(['keep_old', 'use_new', 'keep_both']),
});

export const bulkDecisionSchema = z.strictObject({
  decision: z.enum(['accept_all', 'reject_all']),
  dailyReportId: z.uuid().optional(),
  proposalIds: z.array(z.uuid()).max(50).optional(),
});

export type Resolution = z.infer<typeof resolutionSchema>;
export type CreateKbItemInput = z.infer<typeof createKbItemSchema>;
export type UpdateKbItemInput = z.infer<typeof updateKbItemSchema>;
export type ListKbQuery = z.infer<typeof listKbQuerySchema>;
export type KbFromDocumentInput = z.infer<typeof kbFromDocumentSchema>;
export type ListProposalsQuery = z.infer<typeof listProposalsQuerySchema>;
export type ProposalDecisionInput = z.infer<typeof proposalDecisionSchema>;
export type BulkDecisionInput = z.infer<typeof bulkDecisionSchema>;
export type KnowledgeAnswerInput = z.infer<typeof knowledgeAnswerSchema>;
