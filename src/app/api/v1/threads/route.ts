import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { createThreadSchema, listThreadsQuerySchema } from '@/modules/chat';

// API-034 / API-035 (US-011, US-012; RULE-008)
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/threads', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listThreadsQuerySchema, ctx.locale);
  return jsonResponse(await container().chat.listThreads(user.accountId, query, ctx.locale));
});

export const POST = withApi('POST /api/v1/threads', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createThreadSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.chat.createThread(user.accountId, body.title, ctx.locale) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
