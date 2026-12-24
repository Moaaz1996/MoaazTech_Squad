import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { agentTestSchema, catalogueAgentIdSchema, catalogueVersionSchema } from '@/modules/catalogue';

// API-239 (US-140; RULE-143; ADR-043 §4): one message of a test chat; the text is neither stored nor logged.
export const dynamic = 'force-dynamic';
export const maxDuration = 150;

type Ctx = { params: Promise<{ catalogueAgentId: string; version: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/test',
  async (request, ctx, route) => {
    const user = await requireStaff(request, ctx, {
      bucket: 'agent-test',
      rule: RATE_LIMITS.agentTest,
      permission: 'catalogue.manage',
    });
    const { locale } = ctx;
    const params = await route.params;
    const agentId = parseWith(catalogueAgentIdSchema, params.catalogueAgentId, locale);
    const version = parseWith(catalogueVersionSchema, params.version, locale);
    const body = await parseJsonBody(request, agentTestSchema, { locale, maxBytes: 1024 * 1024 });
    return jsonResponse(await container().agentTest.run(user.staffId, agentId, version, body, locale));
  },
);
