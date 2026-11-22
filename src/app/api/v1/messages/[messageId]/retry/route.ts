import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseWith } from '@/lib/validation';
import { messageIdSchema } from '@/modules/chat';

// API-043 (US-004; RULE-052, EC-017)
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Ctx = { params: Promise<{ messageId: string }> };

export const POST = withApi<Ctx>('POST /api/v1/messages/{messageId}/retry', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const c = container();
  const id = parseWith(messageIdSchema, (await route.params).messageId, ctx.locale);
  const key = readIdempotencyKey(request);
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash({ retry: id }), clock: c.clock },
    async () => ({ status: 202, body: await c.chat.retry(user.accountId, id) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
