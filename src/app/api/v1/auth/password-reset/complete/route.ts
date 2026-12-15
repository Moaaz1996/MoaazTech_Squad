import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { passwordResetCompleteRequestSchema } from '@/modules/auth';

// API-128 (CR-017 B3; US-100; RULE-095, RULE-092, RULE-094): the new password of a reset. Every session ends,
// activity `password_reset`, alert "Your password was reset" (in-app + e-mail). Telegram links stay.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/password-reset/complete', async (request, ctx) => {
  const meta = await limitByIp(request, 'password-reset-complete', RATE_LIMITS.passwordReset);
  const body = await parseJsonBody(request, passwordResetCompleteRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().auth.completePasswordReset(body.resetToken, body.newPassword, meta));
});
