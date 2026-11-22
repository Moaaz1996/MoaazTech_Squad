import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { createAgentSchema, listAgentsQuerySchema } from '@/modules/agents';

// API-026 / API-027 (US-007, US-008, US-009; RULE-006, RULE-047, RULE-067)
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/agents', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listAgentsQuerySchema, ctx.locale);
  const enabled = query.enabled === undefined ? undefined : query.enabled === 'true';
  return jsonResponse(await container().agents.list(user.accountId, { enabled }));
});

export const POST = withApi('POST /api/v1/agents', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createAgentSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.agents.create(user.accountId, body) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
