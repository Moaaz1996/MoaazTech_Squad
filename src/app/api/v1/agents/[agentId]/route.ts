import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { agentIdSchema, updateAgentSchema } from '@/modules/agents';

// API-028 / API-029 / API-030 (US-009, US-010; RULE-006, RULE-067, RULE-068, EC-051, EC-058)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ agentId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/agents/{agentId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
  return jsonResponse(await container().agents.get(user.accountId, id));
});

export const PATCH = withApi<Ctx>('PATCH /api/v1/agents/{agentId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
  const body = await parseJsonBody(request, updateAgentSchema, { locale: ctx.locale });
  return jsonResponse(await container().agents.update(user.accountId, id, body));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/agents/{agentId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
  await container().agents.remove(user.accountId, id);
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
});
