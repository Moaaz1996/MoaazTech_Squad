import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { connectionIdSchema, updateConnectionSchema } from '@/modules/ai';

// API-018 / API-019 (US-002, US-004, RULE-050, RULE-052)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ connectionId: string }> };

export const PATCH = withApi<Ctx>(
  'PATCH /api/v1/ai/connections/{connectionId}',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const id = parseWith(connectionIdSchema, (await route.params).connectionId, ctx.locale);
    const body = await parseJsonBody(request, updateConnectionSchema, { locale: ctx.locale });
    return jsonResponse(await container().ai.update(user, id, body));
  },
);

export const DELETE = withApi<Ctx>(
  'DELETE /api/v1/ai/connections/{connectionId}',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const c = container();
    await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
    const id = parseWith(connectionIdSchema, (await route.params).connectionId, ctx.locale);
    await c.ai.remove(user, id, requestMeta(request));
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
