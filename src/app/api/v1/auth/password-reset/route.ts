import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { messagesFor } from '@/lib/i18n/messages';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { passwordResetRequestSchema } from '@/modules/auth';

// API-125 (CR-017 B3; US-100, FR-116; RULE-095, RULE-090, RULE-094): forgot password. Always the same `202` answer
// (no account enumeration, EC-133); the lookup and the e-mail run after the answer (TC-354). 10/min per IP (P).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/password-reset', async (request, ctx) => {
  await limitByIp(request, 'password-reset', RATE_LIMITS.passwordReset);
  const body = await parseJsonBody(request, passwordResetRequestSchema, { locale: ctx.locale });
  container().auth.requestPasswordReset(body.email);
  return jsonResponse(
    { message: messagesFor(ctx.locale).forgotPassword.sent, codeExpiresInSeconds: 600 },
    { status: 202 },
  );
});
