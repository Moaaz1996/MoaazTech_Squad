import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { agentIdSchema } from '@/modules/agents';

// API-033 (US-047, FR-050, RULE-047): restoring creates a new version with the earlier text.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ agentId: string; versionId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/agents/{agentId}/instruction-versions/{versionId}/restore',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const params = await route.params;
    const agentId = parseWith(agentIdSchema, params.agentId, ctx.locale);
    const versionId = parseWith(agentIdSchema, params.versionId, ctx.locale);
    return jsonResponse(await container().agents.restoreVersion(user.accountId, agentId, versionId), {
      status: 201,
    });
  },
);
