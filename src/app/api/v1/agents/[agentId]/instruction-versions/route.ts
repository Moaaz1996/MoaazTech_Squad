import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams, parseWith } from '@/lib/validation';
import { agentIdSchema, createInstructionVersionSchema, listVersionsQuerySchema } from '@/modules/agents';

// API-031 / API-032 (US-047, FR-050; RULE-047, RULE-058, EC-043)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ agentId: string }> };

export const GET = withApi<Ctx>(
  'GET /api/v1/agents/{agentId}/instruction-versions',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
    const page = parseSearchParams(new URL(request.url), listVersionsQuerySchema, ctx.locale);
    return jsonResponse(await container().agents.listVersions(user.accountId, id, page));
  },
);

export const POST = withApi<Ctx>(
  'POST /api/v1/agents/{agentId}/instruction-versions',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const c = container();
    const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
    const key = readIdempotencyKey(request);
    const body = await parseJsonBody(request, createInstructionVersionSchema, { locale: ctx.locale });
    const result = await withIdempotency(
      c.db,
      { accountId: user.accountId, key, requestHash: requestHash({ id, ...body }), clock: c.clock },
      async () => ({ status: 201, body: await c.agents.saveInstructions(user.accountId, id, body.text) }),
    );
    return jsonResponse(result.body, { status: result.status });
  },
);
