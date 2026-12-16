import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { clearedSessionCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { confirmPasswordChangeRequestSchema } from '@/modules/auth';

// API-124 (CR-017 B3; US-099, FR-115; RULE-092, RULE-066, RULE-094): change password, step 2. The code confirms;
// every session ends, this one included (Q-16), and the cookie is cleared. Allowed while a change is forced.
// CR-018 (US-102, RULE-099): `200` saved (cookie cleared), `202 PasswordSavePending` (the session continues; the
// page reads the result with API-129), `503 PASSWORD_NOT_SAVED` or `422` (nothing changed).
export const dynamic = 'force-dynamic';
// SEC-040 (CR-018 B3b security review): an explicit limit above the worst case, so the platform never cuts the
// request before it answers `202` with the `saveToken` (whatever the project's default duration): the app-code check
// (2 provider calls of up to 10 s), the save (3 calls of 7.5 s with 2 s and 5 s pauses, about 30 s) and the provider
// sign-out (up to 10 s) take about 60 s at worst, plus the database.
export const maxDuration = 90;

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
  if (result.result === 'pending') {
    const { saveToken, checkAgainAfterSeconds } = result;
    return jsonResponse({ result: 'pending', saveToken, checkAgainAfterSeconds }, { status: 202 });
  }
  return jsonResponse({ signedOut: true }, { headers: { 'Set-Cookie': clearedSessionCookie() } });
});
