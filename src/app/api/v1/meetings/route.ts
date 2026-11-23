import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { createMeetingSchema, listMeetingsQuerySchema } from '@/modules/meetings';

// API-083 / API-087 (US-035, US-036, US-038; RULE-033, RULE-034, RULE-071, RULE-012): start a meeting after
// consent (recording or one uploaded file); list meetings.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/meetings', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listMeetingsQuerySchema, ctx.locale);
  return jsonResponse(await container().meetings.list(user.accountId, query));
});

export const POST = withApi('POST /api/v1/meetings', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createMeetingSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.meetings.create(user.accountId, body) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
