import { container } from '@/app/_server/container';
import { requireLogin } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { emailCodeRequestSchema } from '@/modules/auth';

// API-121 (CR-017; US-098, US-056, US-099; RULE-089, RULE-090, RULE-094): a code by e-mail for re-authentication
// (API-007), bound to this session, or (B3) for a password change, bound to the change attempt of API-122 named by
// `changeToken`. While a password change is forced (RULE-096) only `change_password` is allowed (the service
// refuses `reauthenticate`). 5/min per session.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/email-code', async (request, ctx) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'email-code', rule: RATE_LIMITS.emailCode },
    allowWhilePasswordChangeRequired: true,
  });
  const body = await parseJsonBody(request, emailCodeRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().auth.sendEmailCode(user, body.purpose, body.changeToken));
});
