import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { passwordResetAppCodeRequestSchema } from '@/modules/auth';

// API-127 (CR-017 B3; US-100; RULE-095, RULE-091, RULE-066, RULE-094): the authenticator app code of a reset, or a backup code (RULE-136), needed
// while the app is on (EC-136: the mailbox alone never resets such an account). Wrong codes count (RULE-066).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/password-reset/app-code', async (request, ctx) => {
  const meta = await limitByIp(request, 'password-reset-app-code', RATE_LIMITS.passwordReset);
  const body = await parseJsonBody(request, passwordResetAppCodeRequestSchema, { locale: ctx.locale });
  await container().auth.verifyPasswordResetAppCode(body.resetToken, body.method, body.code, meta);
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
});
