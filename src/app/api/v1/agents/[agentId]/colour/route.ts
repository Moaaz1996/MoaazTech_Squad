import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { agentColourSchema, agentIdSchema } from '@/modules/agents';

// API-114 (US-066; FR-103, CR-012 D-3)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ agentId: string }> };

export const PUT = withApi<Ctx>('PUT /api/v1/agents/{agentId}/colour', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
  const { colour } = await parseJsonBody(request, agentColourSchema, { locale: ctx.locale });
  return jsonResponse(await container().agents.setColour(user.accountId, id, colour));
});
