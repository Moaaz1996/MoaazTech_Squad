import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { meetingIdSchema, tasksFromMomSchema } from '@/modules/meetings';

// API-090 (US-037; RULE-035, RULE-037): chosen MoM action items become tasks.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ meetingId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/meetings/{meetingId}/mom/tasks',
  async (request, ctx, route) => {
    const user = await requireCoordinator(request);
    const c = container();
    const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
    const key = readIdempotencyKey(request);
    const body = await parseJsonBody(request, tasksFromMomSchema, { locale: ctx.locale });
    const result = await withIdempotency(
      c.db,
      { accountId: user.accountId, key, requestHash: requestHash({ id, ...body }), clock: c.clock },
      async () => ({
        status: 201,
        body: await c.meetings.createTasksFromMom(user.accountId, id, body.actionItemIndexes),
      }),
    );
    return jsonResponse(result.body, { status: result.status });
  },
);
