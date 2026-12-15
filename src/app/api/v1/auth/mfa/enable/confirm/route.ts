import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { mfaEnableConfirmRequestSchema } from '@/modules/auth';

// API-119 (CR-016; US-096, FR-112, RULE-088, RULE-066): the first code turns the second factor on and returns
// 10 new recovery codes, shown once (only their hashes are stored). 5/min per session.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/enable/confirm', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'mfa-enable-confirm', rule: RATE_LIMITS.secondFactorChange },
  });
  const body = await parseJsonBody(request, mfaEnableConfirmRequestSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().auth.confirmEnableSecondFactor(
      user,
      body.challengeToken,
      body.factorId,
      body.code,
      requestMeta(request),
    ),
  );
});
