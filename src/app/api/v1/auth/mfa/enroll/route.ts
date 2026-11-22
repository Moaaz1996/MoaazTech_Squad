import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { mfaEnrollRequestSchema } from '@/modules/auth';

// API-004 (US-001, RULE-065): first sign-in only; CONFLICT when a factor is already verified.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/enroll', async (request, ctx) => {
  await limitByIp(request, 'mfa-enroll', RATE_LIMITS.mfaEnroll);
  const body = await parseJsonBody(request, mfaEnrollRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().auth.startEnrollment(body.challengeToken));
});
