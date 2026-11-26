import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-062 (US-026; RULE-021, RULE-023): today's report now, stored as on_demand; the schedule does not move.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/daily-reports/send-now', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'send-report-now', rule: RATE_LIMITS.sendReportNow },
  });
  const c = container();
  const key = readIdempotencyKey(request);
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash({}), clock: c.clock },
    async () => ({ status: 202, body: await c.reports.sendNow(user.accountId) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
