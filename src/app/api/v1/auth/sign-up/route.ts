import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { signUpRequestSchema } from '@/modules/auth';

// API-130 (CR-020 C2; US-103, FR-119; RULE-101, RULE-097, RULE-090, EC-170): free sign-up. The same `202` for every
// address; the look-up, the Supabase user and the e-mail follow after the answer.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/sign-up', async (request, ctx) => {
  const c = container();
  const meta = await limitByIp(request, 'sign-up', RATE_LIMITS.signUp);
  const body = await parseJsonBody(request, signUpRequestSchema, { locale: ctx.locale });
  const accepted = await c.signUp.start(body, meta, async () => {
    await limitByIp(request, 'sign-up-hour', RATE_LIMITS.signUpHourly);
  });
  return jsonResponse(accepted, { status: 202 });
});
