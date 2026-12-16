import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { deleteEverythingSchema } from '@/modules/privacy';

// API-104 (US-056; FR-065; RULE-062, RULE-093, EC-036, EC-146): re-authentication + exact phrase + the ticked
// categories → only those removed at once (with their dependencies), their queued work and a pending export
// cancelled; no session is signed out (CR-017 Q-22); stored files of the removed items deleted by a job.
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
    { phrase: body.confirmationPhrase, categories: body.categories },
    requestMeta(request),
  );
  return jsonResponse(receipt, { status: 202 });
});
