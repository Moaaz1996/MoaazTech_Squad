import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { passwordResetCompleteRequestSchema } from '@/modules/auth';

// API-128 (CR-017 B3; US-100; RULE-095, RULE-092, RULE-094): the new password of a reset. Every session ends,
// activity `password_reset`, alert "Your password was reset" (in-app + e-mail). Telegram links stay.
// CR-018 (US-101, US-102; RULE-097, RULE-098, RULE-099): the shared rules with `confirmPassword`; `200` saved,
// `202 PasswordSavePending`, `503 PASSWORD_NOT_SAVED` (the reset stays usable), `409 PASSWORD_SAVE_PENDING`.
export const dynamic = 'force-dynamic';
// SEC-040 (CR-018 B3b security review): an explicit limit above the worst case, so the platform never cuts the
// request before it answers `202` with the `saveToken` (whatever the project's default duration): the sign-in try and
// its sign-out (up to 10 s each), the leaked-password check (3 s) and the save (3 calls of 7.5 s with 2 s and 5 s
// pauses, about 30 s) take about 53 s at worst, plus the database.
export const maxDuration = 90;

export const POST = withApi('POST /api/v1/auth/password-reset/complete', async (request, ctx) => {
  const meta = await limitByIp(request, 'password-reset-complete', RATE_LIMITS.passwordReset);
  const body = await parseJsonBody(request, passwordResetCompleteRequestSchema, { locale: ctx.locale });
  const result = await container().auth.completePasswordReset(
    body.resetToken,
    body.newPassword,
    body.confirmPassword,
    meta,
  );
  if (result.result === 'pending') {
    const { saveToken, checkAgainAfterSeconds } = result;
    return jsonResponse({ result: 'pending', saveToken, checkAgainAfterSeconds }, { status: 202 });
  }
  return jsonResponse({ signedOut: true, ...(result.warnings ? { warnings: result.warnings } : {}) });
});
