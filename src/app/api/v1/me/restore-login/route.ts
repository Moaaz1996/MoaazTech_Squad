import { container } from '@/app/_server/container';
import { requestMeta, requireLogin } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-145 (CR-020 C7; US-115; RULE-122): the login and the personal account that went with it come back.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/me/restore-login', async (request, ctx) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'restore-login', rule: RATE_LIMITS.restoreAccount },
  });
  const c = container();
  await c.deletion.restoreLogin(user, requestMeta(request));
  return jsonResponse(await c.accounts.mine(user.userId, ctx.locale));
});
