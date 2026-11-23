import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { kbItemIdSchema, updateKbItemSchema } from '@/modules/kb';

// API-053 / API-054 / API-055 (US-022; RULE-017, RULE-019, RULE-064).
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ kbItemId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/kb/items/{kbItemId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(kbItemIdSchema, (await route.params).kbItemId, ctx.locale);
  return jsonResponse(await container().kb.get(user.accountId, id));
});

export const PATCH = withApi<Ctx>('PATCH /api/v1/kb/items/{kbItemId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(kbItemIdSchema, (await route.params).kbItemId, ctx.locale);
  const body = await parseJsonBody(request, updateKbItemSchema, { locale: ctx.locale });
  return jsonResponse(await container().kb.update(user.accountId, id, body));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/kb/items/{kbItemId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(kbItemIdSchema, (await route.params).kbItemId, ctx.locale);
  await container().kb.trash(user.accountId, id);
  return new Response(null, { status: 204 });
});
