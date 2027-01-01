import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { agendaEventSchema } from '@/modules/coordinator';

// API-279 (CR-043, US-185; RULE-190, RULE-153): an event to change or delete becomes a card; only its Confirm (API-266) sends it.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/agenda/event', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const body = await parseJsonBody(request, agendaEventSchema, { locale: ctx.locale });
  return jsonResponse(await container().apps.prepareEvent(user.accountId, body), { status: 201 });
});
