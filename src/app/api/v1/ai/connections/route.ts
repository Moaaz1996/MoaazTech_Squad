import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { createConnectionSchema } from '@/modules/ai';

// API-014 / API-015 (US-002, RULE-012, RULE-049, RULE-050, RULE-051)
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/ai/connections', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().ai.list(user.accountId));
});

export const POST = withApi('POST /api/v1/ai/connections', async (request, ctx) => {
  const user = await requireOwner(request, { rateLimit: { bucket: 'ai-key', rule: RATE_LIMITS.aiKeyWrite } });
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createConnectionSchema, { locale: ctx.locale });
  // The stored hash covers the body without the key itself; the key is never stored in the idempotency row.
  const { apiKey, ...rest } = body;
  const result = await withIdempotency(
    c.db,
    {
      accountId: user.accountId,
      key,
      requestHash: requestHash({ ...rest, keyHash: requestHash(apiKey) }),
      clock: c.clock,
    },
    async () => ({ status: 201, body: await c.ai.create(user, body, requestMeta(request)) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
