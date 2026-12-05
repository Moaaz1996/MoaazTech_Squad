import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { knowledgeAnswerSchema, proposalIdSchema } from '@/modules/kb';

// API-112 (US-062; FR-099; RULE-078, RULE-016, RULE-020, RULE-024, RULE-025): answer an in-chat knowledge
// question with Keep old, Use new or Keep both; the first decision wins on any channel.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ proposalId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/kb/proposals/{proposalId}/answer',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const id = parseWith(proposalIdSchema, (await route.params).proposalId, ctx.locale);
    const { choice } = await parseJsonBody(request, knowledgeAnswerSchema, { locale: ctx.locale });
    return jsonResponse(await container().kb.answer(user.accountId, id, choice));
  },
);
