import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { memoryIdSchema, memoryUpdateSchema } from '@/modules/memory';

// CR-032 (US-162; RULE-165): API-252 change and API-253 delete an entry of the person.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ memoryId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/memories/{memoryId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(memoryIdSchema, (await route.params).memoryId, ctx.locale);
  const { content } = await parseJsonBody(request, memoryUpdateSchema, { locale: ctx.locale });
  return jsonResponse(await container().memory.change(user.accountId, id, content));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/memories/{memoryId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(memoryIdSchema, (await route.params).memoryId, ctx.locale);
  await container().memory.remove(user.accountId, id);
  return new Response(null, { status: 204 });
});
