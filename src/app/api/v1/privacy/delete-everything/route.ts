import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { deleteEverythingSchema } from '@/modules/privacy';

// API-104 (US-056; FR-065; RULE-062, EC-036): re-authentication + exact phrase → all content, keys and channel
// links removed at once, queued work cancelled, other sessions signed out; stored files deleted by a job.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/privacy/delete-everything', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'delete-everything', rule: RATE_LIMITS.deleteEverything },
  });
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const body = await parseJsonBody(request, deleteEverythingSchema, { locale: ctx.locale });
  const receipt = await c.dataRights.deleteEverything(
    user.accountId,
    user.sessionId,
    body.confirmationPhrase,
    requestMeta(request),
  );
  return jsonResponse(receipt, { status: 202 });
});
