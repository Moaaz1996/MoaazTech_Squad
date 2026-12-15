import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { reauthRequestSchema } from '@/modules/auth';

// API-007 (US-002, US-056, US-098): password AND a code, always (CR-017 RULE-089): an e-mailed code (API-121) or,
// while the authenticator app is on, the app code → reauthToken valid 5 minutes. Failures count to RULE-066.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/reauthenticate', async (request, ctx) => {
  const user = await requireOwner(request, { rateLimit: { bucket: 'reauth', rule: RATE_LIMITS.reauth } });
  const body = await parseJsonBody(request, reauthRequestSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().auth.reauthenticate(user, body.password, body.method, body.code, requestMeta(request)),
  );
});
