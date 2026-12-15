import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { signInEmailCodeRequestSchema } from '@/modules/auth';

// API-120 (CR-017; US-098, FR-114; RULE-089, RULE-090, RULE-066): send or resend the sign-in code for an open
// challenge. 10/min per IP; RULE-090 limits (60 s, 5 per hour) on top. The code is never returned (RULE-094).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/email-code', async (request, ctx) => {
  await limitByIp(request, 'mfa-email-code', RATE_LIMITS.signInEmailCode);
  const body = await parseJsonBody(request, signInEmailCodeRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().auth.sendSignInEmailCode(body.challengeToken));
});
