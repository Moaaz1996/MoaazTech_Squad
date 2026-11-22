import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { createKbItemSchema, listKbQuerySchema } from '@/modules/kb';

// API-051 / API-052 (US-022, US-025; RULE-016, RULE-017, RULE-019, RULE-020).
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/kb/items', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listKbQuerySchema, ctx.locale);
  return jsonResponse(await container().kb.list(user.accountId, query));
});

export const POST = withApi('POST /api/v1/kb/items', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createKbItemSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => {
      const item = await c.kb.create(user.accountId, body);
      // `discard` (RULE-020): nothing is stored (DEV-34).
      return item ? { status: 201, body: item } : { status: 204, body: null };
    },
  );
  if (result.status === 204) return new Response(null, { status: 204 });
  return jsonResponse(result.body, { status: result.status });
});
