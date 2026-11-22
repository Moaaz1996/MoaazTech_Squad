import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseSearchParams, parseWith } from '@/lib/validation';
import { pageQuerySchema, sendMessageSchema, threadIdSchema } from '@/modules/chat';

// API-040 / API-041 (US-013..017, US-051, US-053, US-054; RULE-001..009, RULE-055, RULE-058, RULE-059)
export const dynamic = 'force-dynamic';
// Replies run after the response (ADR-007/ADR-017); a discussion may take several minutes.
export const maxDuration = 300;

type Ctx = { params: Promise<{ threadId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/threads/{threadId}/messages', async (request, ctx, route) => {
  // Own bucket (120/min, as documented for API-040): the chat screen reads it while replies stream.
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'list-messages', rule: RATE_LIMITS.default },
  });
  const id = parseWith(threadIdSchema, (await route.params).threadId, ctx.locale);
  const query = parseSearchParams(new URL(request.url), pageQuerySchema, ctx.locale);
  return jsonResponse(await container().chat.listMessages(user.accountId, id, query, ctx.locale));
});

export const POST = withApi<Ctx>('POST /api/v1/threads/{threadId}/messages', async (request, ctx, route) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'send-message', rule: RATE_LIMITS.sendMessage },
  });
  const c = container();
  const id = parseWith(threadIdSchema, (await route.params).threadId, ctx.locale);
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, sendMessageSchema, { locale: ctx.locale, maxBytes: 1024 * 1024 });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash({ id, body }), clock: c.clock },
    async () => ({ status: 202, body: await c.chat.send(user.accountId, id, body, ctx.locale) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
