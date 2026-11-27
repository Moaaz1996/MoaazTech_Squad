import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';

// API-102 (US-055; FR-064; RULE-063, RULE-050): request a full export (ZIP of JSON and files, no secrets).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/privacy/exports', async (request) => {
  const user = await requireOwner(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash({}), clock: c.clock },
    async () => {
      // 3 per day per account (x-rate-limit); a replayed request does not count again.
      await enforceRateLimit(c.db, `account:${user.accountId}:export`, RATE_LIMITS.exportRequest, c.clock);
      return { status: 202, body: await c.dataRights.requestExport(user.accountId) };
    },
  );
  return jsonResponse(result.body, { status: result.status });
});
