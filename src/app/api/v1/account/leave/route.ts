import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-151 (CR-020 C2b; US-108; RULE-109, RULE-110, EC-193): leave the organization, in every state it can be opened in.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/account/leave', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'leave-account', rule: RATE_LIMITS.leaveAccount },
  });
  return jsonResponse(await container().members.leave(user, requestMeta(request)));
});
