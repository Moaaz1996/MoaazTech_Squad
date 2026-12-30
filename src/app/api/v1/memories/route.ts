import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { memoryAgentQuerySchema, memorySwitchSchema } from '@/modules/memory';

// CR-032 (US-162; RULE-165): API-251 what the agents remember about this person, API-255 the switch, API-254 delete all of
// one agent.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/memories', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().memory.list(user.accountId));
});

export const PUT = withApi('PUT /api/v1/memories', async (request, ctx) => {
  await requireOwner(request);
  const { enabled } = await parseJsonBody(request, memorySwitchSchema, { locale: ctx.locale });
  return jsonResponse(await container().memory.setEnabled(enabled));
});

export const DELETE = withApi('DELETE /api/v1/memories', async (request, ctx) => {
  const user = await requireOwner(request);
  const { agentId } = parseSearchParams(new URL(request.url), memoryAgentQuerySchema, ctx.locale);
  await container().memory.removeAll(user.accountId, agentId);
  return new Response(null, { status: 204 });
});
