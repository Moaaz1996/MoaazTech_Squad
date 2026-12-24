import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import {
  catalogueAgentIdSchema,
  catalogueKnowledgeIdSchema,
  catalogueDecisionSchema,
} from '@/modules/catalogue';

// API-244 (US-144; EC-283; SEC-095): platform owner only, after password and app code.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ catalogueAgentId: string; knowledgeId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/withdraw',
  async (request, ctx, route) => {
    const user = await requireStaff(request, ctx, {
      bucket: 'catalogue-decision',
      rule: RATE_LIMITS.catalogueDecision,
      platformOwnerAction: 'catalogue.knowledge_withdraw',
    });
    await container().staffAuth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
    const { requestId, locale } = ctx;
    const params = await route.params;
    const agentId = parseWith(catalogueAgentIdSchema, params.catalogueAgentId, locale);
    const id = parseWith(catalogueKnowledgeIdSchema, params.knowledgeId, locale);
    const { reason } = await parseJsonBody(request, catalogueDecisionSchema, { locale });
    const call = { staffId: user.staffId, requestId };
    return jsonResponse(await container().catalogueTraining.withdraw(call, agentId, id, reason));
  },
);
