import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody } from '@/lib/validation';
import { createScheduledTaskSchema } from '@/modules/scheduler';

// API-063 / API-064 (US-028, US-030; RULE-026, RULE-027, RULE-032): list and create tracking tasks.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/scheduled-tasks', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().scheduler.list(user.accountId));
});

export const POST = withApi('POST /api/v1/scheduled-tasks', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createScheduledTaskSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.scheduler.create(user.accountId, body) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
