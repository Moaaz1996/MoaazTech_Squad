import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { sessionBody } from '@/app/_server/profile';
import { sessionCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { mfaVerifyRequestSchema } from '@/modules/auth';

// API-003 (US-001, US-098; RULE-065, RULE-066, RULE-089, RULE-090): the e-mailed code or, while the authenticator
// app is on, the app code → session cookie. Wrong codes count towards the lockout.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/verify', async (request, ctx) => {
  const meta = await limitByIp(request, 'mfa-verify', RATE_LIMITS.mfaVerify);
  const body = await parseJsonBody(request, mfaVerifyRequestSchema, { locale: ctx.locale });
  const session = await container().auth.verifySignIn(body.challengeToken, body.method, body.code, meta);
  return jsonResponse(await sessionBody(session.user), {
    headers: { 'Set-Cookie': sessionCookie(session.token) },
  });
});
