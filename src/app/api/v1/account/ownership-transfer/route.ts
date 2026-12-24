import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { ownershipTransferRequestSchema } from '@/modules/members';

// API-156 (CR-020 C2b; US-108, UC-032; RULE-110, RULE-089): the owner offers the ownership to an admin, after password
// and code (X-Reauth-Token of API-007). API-158 (EC-194): the owner takes it back or the admin declines.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/account/ownership-transfer', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'offer-ownership', rule: RATE_LIMITS.offerOwnership },
  });
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const { toUserId } = await parseJsonBody(request, ownershipTransferRequestSchema, { locale: ctx.locale });
  return jsonResponse(await c.members.offerOwnership(user, toUserId, requestMeta(request)), { status: 201 });
});

export const DELETE = withApi('DELETE /api/v1/account/ownership-transfer', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'cancel-ownership', rule: RATE_LIMITS.cancelOwnership },
  });
  await container().members.cancelOwnership(user, requestMeta(request));
  return new Response(null, { status: 204 });
});
