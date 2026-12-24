import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { idSchema, reminderActionSchema } from '@/modules/coordinator';

// API-072 (US-033; RULE-031): done, or snooze 10 minutes / 1 hour / tomorrow 09:00.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ reminderId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/reminders/{reminderId}/actions',
  async (request, ctx, route) => {
    const user = await requireCoordinator(request);
    const id = parseWith(idSchema, (await route.params).reminderId, ctx.locale);
    const body = await parseJsonBody(request, reminderActionSchema, { locale: ctx.locale });
    return jsonResponse(await container().coordinator.actOnReminder(user.accountId, id, body));
  },
);
