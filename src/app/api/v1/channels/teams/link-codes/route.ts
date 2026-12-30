import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-271 (US-171; FR-192; RULE-042, RULE-173): one-time code (10 minutes, single use) and the link that opens the chat.
// CR-007 D-2 (TD-058, SEC-006): needs X-Reauth-Token from API-007, otherwise 403 REAUTH_REQUIRED and no code.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/channels/teams/link-codes', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'link-code', rule: RATE_LIMITS.linkCode },
  });
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  return jsonResponse(await c.teams.createLinkCode(user.accountId), { status: 201 });
});
