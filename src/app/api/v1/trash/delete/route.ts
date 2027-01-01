import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { bulkDeleteSchema } from '@/modules/privacy';

// API-276 (CR-040; US-179, FR-200; RULE-183, RULE-181, EC-370, EC-371): up to 50 Trash items are deleted for good, each on
// its own; one result per distinct item, `200` whenever the request was valid. "Empty Trash" sends its items in groups.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/trash/delete', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'bulk-delete', rule: RATE_LIMITS.bulkDelete },
  });
  const body = await parseJsonBody(request, bulkDeleteSchema, { locale: ctx.locale });
  return jsonResponse(await container().trash.deleteMany(user.accountId, body.items));
});
