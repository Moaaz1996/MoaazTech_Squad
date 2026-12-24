import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { catalogueAgentIdSchema, catalogueKnowledgeIdSchema } from '@/modules/catalogue';

// API-242 (US-144; EC-280; SEC-061): reads the uploaded file in this request.
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

type Ctx = { params: Promise<{ catalogueAgentId: string; knowledgeId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/complete',
  async (request, ctx, route) => {
    const user = await requireStaff(request, ctx, {
      bucket: 'catalogue-knowledge',
      rule: RATE_LIMITS.catalogueKnowledge,
      permission: 'catalogue.manage',
    });
    const { requestId, locale } = ctx;
    const params = await route.params;
    const agentId = parseWith(catalogueAgentIdSchema, params.catalogueAgentId, locale);
    const id = parseWith(catalogueKnowledgeIdSchema, params.knowledgeId, locale);
    const call = { staffId: user.staffId, requestId };
    return jsonResponse(await container().catalogueTraining.complete(call, agentId, id));
  },
);
