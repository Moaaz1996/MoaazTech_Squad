import { z } from 'zod';

import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { KbService } from '@/modules/kb';

/**
 * Training (FR-051, RULE-048, RULE-016): the owner rates an agent answer Good or Needs correction. A written
 * correction becomes a proposal (a KB item, or an instruction change for that agent) and takes effect only
 * when the owner accepts it (API-058).
 */
export const ratingRequestSchema = z
  .strictObject({
    rating: z.enum(['good', 'needs_correction']),
    correction: z
      .string()
      .trim()
      .min(1)
      .refine((v) => Array.from(v).length <= 8_000, { message: 'At most 8000 characters.' })
      .optional(),
    target: z.enum(['kb_item', 'instruction_change']).default('kb_item'),
    scope: z.enum(['agent', 'shared']).default('agent'),
  })
  .refine((v) => v.correction === undefined || v.rating === 'needs_correction', {
    message: 'A correction needs the rating needs_correction.',
    path: ['correction'],
  });

export type RatingInput = z.infer<typeof ratingRequestSchema>;

export interface Rating {
  messageId: string;
  rating: 'good' | 'needs_correction';
  proposalId: string | null;
}

export class TrainingService {
  constructor(private readonly deps: { db: Db; kb: KbService }) {}

  /** API-045: one rating per answer (a new rating replaces the previous one). */
  async rate(accountId: string, messageId: string, input: RatingInput): Promise<Rating> {
    const { db, kb } = this.deps;
    const [message] = await db.query<{ author_type: string; agent_id: string | null; thread_id: string }>(
      `select m.author_type, m.agent_id, m.thread_id from public.message m
       join public.thread t on t.id = m.thread_id
       where m.account_id = $1 and m.id = $2 and t.trashed_at is null`,
      [accountId, messageId],
    );
    if (!message || message.author_type !== 'agent') throw new AppError('NOT_FOUND');

    let proposalId: string | null = null;
    // CR-020 C2b (RULE-107): a member's correction is kept with the rating; only an admin's becomes a proposal to change
    // what everybody's agents know (private knowledge for members arrives with slice C6).
    if (input.rating === 'needs_correction' && input.correction && !(await kb.isPlainMember())) {
      if (input.target === 'instruction_change' && !message.agent_id) throw new AppError('NOT_FOUND');
      const toAgent = input.scope === 'agent' && message.agent_id !== null;
      proposalId = await kb.propose(accountId, {
        kind: input.target,
        origin: 'correction',
        text: input.correction,
        title: null,
        scope: input.target === 'kb_item' ? (toAgent ? 'agents' : 'shared') : null,
        agentIds: input.target === 'kb_item' && toAgent ? [message.agent_id as string] : [],
        targetAgentId: message.agent_id,
        sourceThreadId: message.thread_id,
        sourceRef: null,
        validUntil: null,
      });
    }
    await db.query(
      `insert into public.answer_rating (message_id, account_id, rating, correction, proposal_id)
       values ($2, $1, $3, $4, $5)
       on conflict (message_id) do update set rating = excluded.rating, correction = excluded.correction,
         proposal_id = coalesce(excluded.proposal_id, public.answer_rating.proposal_id)`,
      [accountId, messageId, input.rating, input.correction ?? null, proposalId],
    );
    const [row] = await db.query<{ proposal_id: string | null }>(
      `select proposal_id from public.answer_rating where message_id = $1`,
      [messageId],
    );
    return {
      messageId,
      rating: input.rating,
      proposalId: input.rating === 'good' ? null : (row?.proposal_id ?? null),
    };
  }
}
