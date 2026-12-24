import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { sessionCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { signUpVerifyRequestSchema } from '@/modules/auth';

// API-131 (CR-020 C2; US-103, FR-119, FR-130; RULE-101, RULE-119, RULE-120, RULE-090): the e-mailed code creates the
// login and the personal account, starts its trial and signs in.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/sign-up/verify', async (request, ctx) => {
  const c = container();
  const meta = await limitByIp(request, 'sign-up-verify', RATE_LIMITS.signUpVerify);
  const body = await parseJsonBody(request, signUpVerifyRequestSchema, { locale: ctx.locale });
  const session = await c.signUp.verify(body.signUpToken, body.code, meta);
  return jsonResponse(
    { loginId: session.user.userId, accountId: session.user.accountId },
    { status: 201, headers: { 'Set-Cookie': sessionCookie(session.token) } },
  );
});
