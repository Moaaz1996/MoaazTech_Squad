import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { passwordResetVerifyRequestSchema } from '@/modules/auth';

// API-126 (CR-017 B3; US-100; RULE-095, RULE-090, RULE-066, RULE-094): the reset code. Every failure (unknown
// address, wrong, expired or used code, locked) is the same `401 MFA_CODE_INVALID`; never `423` (EC-135).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/password-reset/verify', async (request, ctx) => {
  const meta = await limitByIp(request, 'password-reset-verify', RATE_LIMITS.passwordReset);
  const body = await parseJsonBody(request, passwordResetVerifyRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().auth.verifyPasswordReset(body.email, body.code, meta));
});
