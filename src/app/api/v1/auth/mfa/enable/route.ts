import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { mfaEnableRequestSchema } from '@/modules/auth';

// API-118 (CR-016; US-096, FR-112, RULE-088, RULE-066): start turning the second factor on (password → QR data
// and a challenge bound to this session). Nothing changes until API-119 (EC-106). 5/min per session.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/enable', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'mfa-enable', rule: RATE_LIMITS.secondFactorChange },
  });
  const body = await parseJsonBody(request, mfaEnableRequestSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().auth.startEnableSecondFactor(user, body.password, requestMeta(request)),
  );
});
