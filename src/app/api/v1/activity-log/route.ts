import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { pageQuerySchema } from '@/modules/chat';

// API-105 (US-057; FR-067; RULE-072): security activity log, newest first, no content; kept 365 days.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/activity-log', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), pageQuerySchema, ctx.locale);
  return jsonResponse(await container().activityLog.list(user.accountId, query));
});
