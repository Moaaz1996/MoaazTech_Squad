import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { finishMeetingSchema, meetingIdSchema } from '@/modules/meetings';

// API-086 (US-035..US-038; RULE-034, RULE-035): stop recording or confirm the upload; transcript, summary and
// MoM draft follow.
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Ctx = { params: Promise<{ meetingId: string }> };

export const POST = withApi<Ctx>('POST /api/v1/meetings/{meetingId}/finish', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const c = container();
  const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, finishMeetingSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash({ id, ...body }), clock: c.clock },
    async () => ({ status: 202, body: await c.meetings.finish(user.accountId, id, body.reason) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
