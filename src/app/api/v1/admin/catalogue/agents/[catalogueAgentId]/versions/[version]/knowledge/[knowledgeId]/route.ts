import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import {
  catalogueAgentIdSchema,
  catalogueKnowledgeIdSchema,
  catalogueVersionSchema,
} from '@/modules/catalogue';

// API-243 (US-144; RULE-147): out of a draft; other versions keep it.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ catalogueAgentId: string; version: string; knowledgeId: string }> };

export const DELETE = withApi<Ctx>(
  'DELETE /api/v1/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge/{knowledgeId}',
  async (request, ctx, route) => {
    const user = await requireStaff(request, ctx, {
      bucket: 'catalogue-knowledge',
      rule: RATE_LIMITS.catalogueKnowledge,
      permission: 'catalogue.manage',
    });
    const { requestId, locale } = ctx;
    const params = await route.params;
    const agentId = parseWith(catalogueAgentIdSchema, params.catalogueAgentId, locale);
    const version = parseWith(catalogueVersionSchema, params.version, locale);
    const id = parseWith(catalogueKnowledgeIdSchema, params.knowledgeId, locale);
    const call = { staffId: user.staffId, requestId };
    await container().catalogueTraining.remove(call, agentId, version, id);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
