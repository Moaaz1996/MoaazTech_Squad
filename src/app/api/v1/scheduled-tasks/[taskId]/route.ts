import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { taskIdSchema, updateScheduledTaskSchema } from '@/modules/scheduler';

// API-065 / API-066 (US-028; RULE-026, RULE-068): edit, pause, resume or delete a tracking task.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ taskId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/scheduled-tasks/{taskId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(taskIdSchema, (await route.params).taskId, ctx.locale);
  const body = await parseJsonBody(request, updateScheduledTaskSchema, { locale: ctx.locale });
  return jsonResponse(await container().scheduler.update(user.accountId, id, body));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/scheduled-tasks/{taskId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(taskIdSchema, (await route.params).taskId, ctx.locale);
  await container().scheduler.remove(user.accountId, id);
  return new Response(null, { status: 204 });
});
