import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { catalogueAgentIdSchema, catalogueVersionSchema } from '@/modules/catalogue';

// API-256 (CR-032; US-163; RULE-166; ADR-046 §3): two questions in Arabic and in English; only the result is stored.
export const dynamic = 'force-dynamic';
export const maxDuration = 150;

type Ctx = { params: Promise<{ catalogueAgentId: string; version: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/language-check',
  async (request, ctx, route) => {
    const user = await requireStaff(request, ctx, {
      bucket: 'agent-test',
      rule: RATE_LIMITS.agentTest,
      permission: 'catalogue.manage',
    });
    const params = await route.params;
    const agentId = parseWith(catalogueAgentIdSchema, params.catalogueAgentId, ctx.locale);
    const version = parseWith(catalogueVersionSchema, params.version, ctx.locale);
    return jsonResponse(await container().agentTest.checkLanguages(user.staffId, agentId, version));
  },
);
