import { container } from '@/app/_server/container';
import { requestMeta, requireLogin } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { subscriptionOf } from '@/modules/accounts';
import { invitationTokenSchema } from '@/modules/members';

// API-140 (CR-020 C2b; US-107, UC-031; RULE-108, EC-187, EC-188): single use, for the invited address only. The person is
// a member at once and the organization is the open account.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };

export const POST = withApi<Ctx>('POST /api/v1/invitations/{token}/accept', async (request, ctx, route) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'accept-invitation', rule: RATE_LIMITS.acceptInvitation },
  });
  const token = parseWith(invitationTokenSchema, (await route.params).token, ctx.locale);
  const account = await container().members.accept(user, token, requestMeta(request));
  return jsonResponse({ accountId: account.account_id, subscription: subscriptionOf(account.state) });
});
