import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { listNotificationsQuerySchema } from '@/modules/notifications';

// API-094 (US-039, US-040; FR-041; RULE-038, RULE-044, RULE-072): the notification centre.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/notifications', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listNotificationsQuerySchema, ctx.locale);
  return jsonResponse(await container().notifications.list(user.accountId, query));
});
