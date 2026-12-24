import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { createReminderSchema, listRemindersQuerySchema } from '@/modules/coordinator';

// API-068 / API-070 (US-033; RULE-030, RULE-038): list reminders; create one with an exact time.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/reminders', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const query = parseSearchParams(new URL(request.url), listRemindersQuerySchema, ctx.locale);
  return jsonResponse(await container().coordinator.listReminders(user.accountId, query));
});

export const POST = withApi('POST /api/v1/reminders', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createReminderSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.coordinator.createReminder(user.accountId, body) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
