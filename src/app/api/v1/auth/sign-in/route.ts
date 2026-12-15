import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { sessionCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { signInRequestSchema } from '@/modules/auth';

// API-002 (US-001, RULE-065, RULE-066): first factor. With the second factor on (default) no session is created
// here (`signedIn: false` + challenge). CR-016 (RULE-088): when the owner turned it off, the correct password
// creates the session (`signedIn: true`, session cookie, no challenge). The setting is read on the server only.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/sign-in', async (request, ctx) => {
  const meta = await limitByIp(request, 'sign-in', RATE_LIMITS.signIn);
  const body = await parseJsonBody(request, signInRequestSchema, { locale: ctx.locale });
  const result = await container().auth.signIn(body.email, body.password, meta);
  if (result.signedIn) {
    return jsonResponse(
      { signedIn: true, mfaEnrollmentRequired: false },
      { headers: { 'Set-Cookie': sessionCookie(result.session.token) } },
    );
  }
  return jsonResponse(result);
});
