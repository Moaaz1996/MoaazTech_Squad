import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { proposalDecisionSchema, proposalIdSchema } from '@/modules/kb';

// API-058 (US-027, US-048, US-025; RULE-016, RULE-020, RULE-024, RULE-025, RULE-048): first decision wins.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ proposalId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/kb/proposals/{proposalId}/decision',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const id = parseWith(proposalIdSchema, (await route.params).proposalId, ctx.locale);
    const body = await parseJsonBody(request, proposalDecisionSchema, { locale: ctx.locale });
    return jsonResponse(await container().kb.decide(user.accountId, id, body));
  },
);
