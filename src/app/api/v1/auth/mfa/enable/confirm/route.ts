import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { mfaEnableConfirmRequestSchema } from '@/modules/auth';

// API-119 (CR-017; US-096, FR-112, RULE-091, EC-143): the first app code confirms the scan once; the app is on.
// A wrong code is not counted towards RULE-066; the 5th cancels the set-up (409). 5/min per session.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/enable/confirm', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'mfa-enable-confirm', rule: RATE_LIMITS.authenticatorSwitch },
  });
  const body = await parseJsonBody(request, mfaEnableConfirmRequestSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().auth.confirmAuthenticator(
      user,
      body.challengeToken,
      body.factorId,
      body.code,
      requestMeta(request),
    ),
  );
});
