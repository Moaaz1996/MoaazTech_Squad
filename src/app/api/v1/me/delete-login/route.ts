import { container } from '@/app/_server/container';
import { requestMeta, requireLogin } from '@/app/_server/guards';
import { clearedSessionCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { confirmPhraseSchema } from '@/modules/accounts';

// API-144 (CR-020 C7; US-115; RULE-122, EC-214): a person deletes the own login; every session ends; 30 days to restore it.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/me/delete-login', async (request, ctx) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'delete-login', rule: RATE_LIMITS.deleteAccount },
  });
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const { confirmationPhrase } = await parseJsonBody(request, confirmPhraseSchema, { locale: ctx.locale });
  return jsonResponse(await c.deletion.deleteLogin(user, confirmationPhrase, requestMeta(request)), {
    headers: { 'Set-Cookie': clearedSessionCookie() },
  });
});
