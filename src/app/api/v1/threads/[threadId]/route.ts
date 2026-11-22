import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { threadIdSchema, updateThreadSchema } from '@/modules/chat';

// API-036 / API-037 / API-038 (US-011, US-012; RULE-008, RULE-064, EC-035)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ threadId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/threads/{threadId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(threadIdSchema, (await route.params).threadId, ctx.locale);
  return jsonResponse(await container().chat.getThread(user.accountId, id, ctx.locale));
});

export const PATCH = withApi<Ctx>('PATCH /api/v1/threads/{threadId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(threadIdSchema, (await route.params).threadId, ctx.locale);
  const body = await parseJsonBody(request, updateThreadSchema, { locale: ctx.locale });
  return jsonResponse(await container().chat.updateThread(user.accountId, id, body, ctx.locale));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/threads/{threadId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(threadIdSchema, (await route.params).threadId, ctx.locale);
  await container().chat.trashThread(user.accountId, id);
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
});
