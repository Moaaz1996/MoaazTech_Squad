import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { agentAvailabilitySchema, agentIdSchema } from '@/modules/agents';

// API-161, API-162 (CR-026; US-112, US-154, FR-128; RULE-114): who may use an agent of the organization. Owner and admins.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ agentId: string }> };

export const GET = withApi<Ctx>(
  'GET /api/v1/account/agents/{agentId}/availability',
  async (request, ctx, route) => {
    await requireOwner(request, { rateLimit: { bucket: 'members', rule: RATE_LIMITS.members } });
    const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
    return jsonResponse(await container().agents.availability(id));
  },
);

export const PUT = withApi<Ctx>(
  'PUT /api/v1/account/agents/{agentId}/availability',
  async (request, ctx, route) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'change-member', rule: RATE_LIMITS.changeMember },
    });
    const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
    const body = await parseJsonBody(request, agentAvailabilitySchema, { locale: ctx.locale });
    return jsonResponse(
      await container().agents.setAvailability(user.accountId, id, body, requestMeta(request)),
    );
  },
);
