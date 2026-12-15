import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { signInRequestSchema } from '@/modules/auth';

// API-002 (US-001, US-098; RULE-065, RULE-066, RULE-089, RULE-090): password step. CR-017: never a session here;
// always a challenge. App off: the sign-in code is e-mailed at once. App on: the owner chooses e-mail or app.
// The code is never part of the response (RULE-094).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/sign-in', async (request, ctx) => {
  const meta = await limitByIp(request, 'sign-in', RATE_LIMITS.signIn);
  const body = await parseJsonBody(request, signInRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().auth.signIn(body.email, body.password, meta));
});
