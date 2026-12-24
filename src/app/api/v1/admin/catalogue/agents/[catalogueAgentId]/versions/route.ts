import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { catalogueAgentIdSchema, catalogueVersionCreateSchema } from '@/modules/catalogue';

// API-190 (US-113, US-128; RULE-047, RULE-114): the next text of an agent, kept as a draft or sent for approval.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ catalogueAgentId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/catalogue/agents/{catalogueAgentId}/versions',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'catalogue-draft',
      rule: RATE_LIMITS.catalogueDraft,
      permission: 'catalogue.manage',
    });
    const { requestId, locale } = ctx;
    const agentId = parseWith(catalogueAgentIdSchema, (await route.params).catalogueAgentId, locale);
    const body = await parseJsonBody(request, catalogueVersionCreateSchema, { locale });
    const call = { staffId, requestId, locale };
    return jsonResponse(await container().catalogue.saveVersion(call, agentId, body), { status: 201 });
  },
);
