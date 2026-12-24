import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import {
  catalogueAgentIdSchema,
  catalogueKnowledgeCreateSchema,
  catalogueVersionSchema,
} from '@/modules/catalogue';

// API-241 (US-144; RULE-147; SEC-095): a text, or a file with a signed upload address.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ catalogueAgentId: string; version: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge',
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
    const body = await parseJsonBody(request, catalogueKnowledgeCreateSchema, { locale });
    const call = { staffId: user.staffId, requestId };
    return jsonResponse(await container().catalogueTraining.add(call, agentId, version, body), {
      status: 201,
    });
  },
);
