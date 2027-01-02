import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith, searchParamsObject } from '@/lib/validation';
import { activityQuerySchema } from '@/modules/privacy';

// API-105 (US-057, US-071; FR-067, FR-105; RULE-072): security activity log, no content; kept 365 days.
// CR-012 (D-11): filters `event` (repeatable), `from`, `to` (owner's local dates) and `order`, carried by the cursor.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/activity-log', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseWith(
    activityQuerySchema,
    searchParamsObject(new URL(request.url), ['event']),
    ctx.locale,
  );
  const { items, nextCursor, paging } = await container().activityLog.list(user.accountId, query);
  return jsonResponse({ items, nextCursor, ...(paging ? { paging } : {}) });
});
