import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { sessionBody } from '@/app/_server/profile';
import { sessionCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { mfaEnrollConfirmRequestSchema } from '@/modules/auth';

// API-005 (US-001, RULE-065): confirms TOTP, returns 10 recovery codes once, starts the session.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/enroll/confirm', async (request, ctx) => {
  const meta = await limitByIp(request, 'mfa-enroll', RATE_LIMITS.mfaEnroll);
  const body = await parseJsonBody(request, mfaEnrollConfirmRequestSchema, { locale: ctx.locale });
  const result = await container().auth.confirmEnrollment(
    body.challengeToken,
    body.factorId,
    body.code,
    meta,
  );
  return jsonResponse(
    { session: await sessionBody(result.user), recoveryCodes: result.recoveryCodes },
    { headers: { 'Set-Cookie': sessionCookie(result.token) } },
  );
});
