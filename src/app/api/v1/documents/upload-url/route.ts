import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { assertAdmin } from '@/lib/account-role';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { uploadUrlSchema } from '@/modules/documents';

// API-046 (US-019, US-046; RULE-011, RULE-012, EC-023): signed upload URL, or the identical stored file.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/documents/upload-url', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'upload-url', rule: RATE_LIMITS.uploadUrl },
  });
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, uploadUrlSchema, { locale: ctx.locale });
  // RULE-107: knowledge is shared, a chat attachment is the member's own.
  if (body.purpose === 'knowledge') assertAdmin(user);
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => {
      const out = await c.documents.createUploadUrl(user.accountId, body);
      return { status: out.status, body: out.body };
    },
  );
  return jsonResponse(result.body, { status: result.status });
});
