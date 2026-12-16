import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { passwordSaveStatusRequestSchema } from '@/modules/auth';

// API-129 (CR-018; US-102, FR-118; RULE-099): the result of a pending password save, `pending`, `saved` or
// `not_saved`, for the `saveToken` of a `202` of API-124 or API-128. Public, so the page can still read the result
// after "saved" ended its session. Nothing about the password or the account; unknown or old tokens answer `404`.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/password/save-status', async (request, ctx) => {
  await limitByIp(request, 'password-save-status', RATE_LIMITS.passwordSaveStatus);
  const body = await parseJsonBody(request, passwordSaveStatusRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().auth.passwordSaveStatus(body.saveToken));
});
