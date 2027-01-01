import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { trashReportsSchema } from '@/modules/reports';

// API-283 (CR-044; US-186, FR-211; RULE-195, EC-392): up to 50 daily reports go to the Trash.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/daily-reports/trash', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'bulk-delete', rule: RATE_LIMITS.bulkDelete },
  });
  const { ids } = await parseJsonBody(request, trashReportsSchema, { locale: ctx.locale });
  return jsonResponse(await container().reports.trash(user.accountId, ids));
});
