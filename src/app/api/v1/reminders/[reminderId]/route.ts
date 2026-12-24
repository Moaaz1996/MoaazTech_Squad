import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { idSchema, updateReminderSchema } from '@/modules/coordinator';

// API-071 / API-073 (US-033; RULE-030): edit or cancel a reminder.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ reminderId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/reminders/{reminderId}', async (request, ctx, route) => {
  const user = await requireCoordinator(request);
  const id = parseWith(idSchema, (await route.params).reminderId, ctx.locale);
  const body = await parseJsonBody(request, updateReminderSchema, { locale: ctx.locale });
  return jsonResponse(await container().coordinator.updateReminder(user.accountId, id, body));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/reminders/{reminderId}', async (request, ctx, route) => {
  const user = await requireCoordinator(request);
  const id = parseWith(idSchema, (await route.params).reminderId, ctx.locale);
  await container().coordinator.cancelReminder(user.accountId, id);
  return new Response(null, { status: 204 });
});
