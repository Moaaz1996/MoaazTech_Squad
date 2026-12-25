import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { agentIdSchema, agentWebSearchSchema } from '@/modules/agents';

// API-211 (CR-020; US-125, FR-145; RULE-131): how an agent searches the web. Owner and admins.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ agentId: string }> };

export const PUT = withApi<Ctx>(
  'PUT /api/v1/account/agents/{agentId}/web-search',
  async (request, ctx, route) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'agent-web-search', rule: RATE_LIMITS.changeMember },
    });
    const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
    const { mode } = await parseJsonBody(request, agentWebSearchSchema, { locale: ctx.locale });
    return jsonResponse(
      await container().agents.setWebSearch(user.accountId, id, mode, requestMeta(request)),
    );
  },
);
