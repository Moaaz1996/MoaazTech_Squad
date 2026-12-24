import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-157 (CR-020 C2b; US-108; RULE-110): the invited admin is the owner, the former owner an admin, at the same moment.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/account/ownership-transfer/accept', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'accept-ownership', rule: RATE_LIMITS.acceptOwnership },
  });
  const c = container();
  const { role } = await c.members.acceptOwnership(user, requestMeta(request));
  return jsonResponse(await c.accounts.get({ ...user, role }, ctx.locale));
});
