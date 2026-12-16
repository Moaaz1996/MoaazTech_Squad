import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { changePasswordRequestSchema } from '@/modules/auth';

// API-122 (CR-017 B3; US-099, FR-115; RULE-092, RULE-096, RULE-066, RULE-090, RULE-094): change password, step 1.
// Owner decision Q-15: the current and the new password are checked first; only then is a code sent (app off) or
// offered (app on). Allowed while a password change is forced (RULE-096). The code is never in the answer.
// CR-018 (US-101, RULE-097, RULE-098, RULE-099): the shared rules and the confirm value are checked here too;
// `409 PASSWORD_SAVE_PENDING` while an earlier save is pending.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/password', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'password', rule: RATE_LIMITS.passwordChange },
    allowWhilePasswordChangeRequired: true,
  });
  const body = await parseJsonBody(request, changePasswordRequestSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().auth.startPasswordChange(
      user,
      body.currentPassword,
      body.newPassword,
      body.confirmPassword,
      requestMeta(request),
    ),
  );
});
