import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-166 (CR-020 C7; US-115; RULE-121, EC-212): the owner restores the account within the 30 days.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/account/restore', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'restore-account', rule: RATE_LIMITS.restoreAccount },
  });
  const c = container();
  await c.deletion.restoreAccount(user, requestMeta(request));
  return jsonResponse(await c.accounts.get(user, ctx.locale));
});
