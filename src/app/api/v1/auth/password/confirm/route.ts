import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { clearedSessionCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { confirmPasswordChangeRequestSchema } from '@/modules/auth';

// API-124 (CR-017 B3; US-099, FR-115; RULE-092, RULE-066, RULE-094): change password, step 2. The code confirms;
// every session ends, this one included (Q-16), and the cookie is cleared. Allowed while a change is forced.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/password/confirm', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'password', rule: RATE_LIMITS.passwordChange },
    allowWhilePasswordChangeRequired: true,
  });
  const body = await parseJsonBody(request, confirmPasswordChangeRequestSchema, { locale: ctx.locale });
  const result = await container().auth.confirmPasswordChange(
    user,
    body.changeToken,
    body.method,
    body.code,
    body.newPassword,
    requestMeta(request),
  );
  return jsonResponse(result, { headers: { 'Set-Cookie': clearedSessionCookie() } });
});
