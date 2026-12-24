import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { catalogueAgentIdSchema, catalogueDecisionSchema, catalogueVersionSchema } from '@/modules/catalogue';

// API-213 (US-128; RULE-114, RULE-117): platform owner only; the published version stays.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ catalogueAgentId: string; version: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/reject',
  async (request, ctx, route) => {
    const user = await requireStaff(request, ctx, {
      bucket: 'catalogue-decision',
      rule: RATE_LIMITS.catalogueDecision,
      platformOwnerAction: 'catalogue.reject',
    });
    const { requestId, locale } = ctx;
    const params = await route.params;
    const agentId = parseWith(catalogueAgentIdSchema, params.catalogueAgentId, locale);
    const version = parseWith(catalogueVersionSchema, params.version, locale);
    const body = await parseJsonBody(request, catalogueDecisionSchema, { locale });
    const call = { staffId: user.staffId, requestId, locale };
    return jsonResponse(await container().catalogue.reject(call, agentId, version, body.reason));
  },
);
