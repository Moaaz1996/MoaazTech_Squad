import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody } from '@/lib/validation';
import { kbFromDocumentSchema } from '@/modules/kb';

// API-056 (US-046, US-019; RULE-016, RULE-017, RULE-020): a ready document becomes KB items.
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const POST = withApi('POST /api/v1/kb/items/from-document', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, kbFromDocumentSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 202, body: await c.kb.fromDocument(user.accountId, body) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
