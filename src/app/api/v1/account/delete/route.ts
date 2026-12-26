import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { confirmPhraseSchema } from '@/modules/accounts';

// API-165 (CR-020 C7; US-115; RULE-121, EC-174, EC-213): the owner deletes the open account; 30 days to restore it.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/account/delete', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'delete-account', rule: RATE_LIMITS.deleteAccount },
  });
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const { confirmationPhrase } = await parseJsonBody(request, confirmPhraseSchema, { locale: ctx.locale });
  return jsonResponse(await c.deletion.deleteAccount(user, confirmationPhrase, requestMeta(request)));
});
