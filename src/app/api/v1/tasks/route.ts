import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { createTaskSchema, listTasksQuerySchema } from '@/modules/coordinator';

// API-074 / API-075 (US-034; RULE-037): list tasks (status, overdue); create a task.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/tasks', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const query = parseSearchParams(new URL(request.url), listTasksQuerySchema, ctx.locale);
  return jsonResponse(await container().coordinator.listTasks(user.accountId, query));
});

export const POST = withApi('POST /api/v1/tasks', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createTaskSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.coordinator.createTask(user.accountId, body) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
