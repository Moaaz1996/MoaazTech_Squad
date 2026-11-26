import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams, parseWith } from '@/lib/validation';
import { listTaskRunsQuerySchema, taskIdSchema } from '@/modules/scheduler';

// API-067 (US-029, US-031; RULE-028, RULE-029): run history with retries and failure reasons.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ taskId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/scheduled-tasks/{taskId}/runs', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(taskIdSchema, (await route.params).taskId, ctx.locale);
  const query = parseSearchParams(new URL(request.url), listTaskRunsQuerySchema, ctx.locale);
  return jsonResponse(await container().scheduler.runs(user.accountId, id, query));
});
