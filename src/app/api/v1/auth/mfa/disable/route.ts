import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { disableSecondFactorRequestSchema } from '@/modules/auth';

// API-117 (CR-016; US-096, FR-112, RULE-088, RULE-063, RULE-066): turn the second factor off with the password
// and a current 6-digit code (no recovery code). 5/min per session.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/disable', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'mfa-disable', rule: RATE_LIMITS.secondFactorChange },
  });
  const body = await parseJsonBody(request, disableSecondFactorRequestSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().auth.disableSecondFactor(user, body.password, body.code, requestMeta(request)),
  );
});
