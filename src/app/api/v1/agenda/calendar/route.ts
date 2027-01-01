import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { entryRefSchema } from '@/modules/coordinator';

// API-278 (CR-043, US-185; RULE-190, EC-381): "Try again" for an entry whose event could not be saved or removed.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/agenda/calendar', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const ref = await parseJsonBody(request, entryRefSchema, { locale: ctx.locale });
  return jsonResponse(await container().coordinator.calendar.retry(user.accountId, ref));
});
