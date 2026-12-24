import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { idSchema, updateTaskSchema } from '@/modules/coordinator';

// API-076 / API-077 (US-034; RULE-037, RULE-064): edit a task; move it to the Trash.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ taskId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/tasks/{taskId}', async (request, ctx, route) => {
  const user = await requireCoordinator(request);
  const id = parseWith(idSchema, (await route.params).taskId, ctx.locale);
  const body = await parseJsonBody(request, updateTaskSchema, { locale: ctx.locale });
  return jsonResponse(await container().coordinator.updateTask(user.accountId, id, body));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/tasks/{taskId}', async (request, ctx, route) => {
  const user = await requireCoordinator(request);
  const id = parseWith(idSchema, (await route.params).taskId, ctx.locale);
  await container().coordinator.trashTask(user.accountId, id);
  return new Response(null, { status: 204 });
});
