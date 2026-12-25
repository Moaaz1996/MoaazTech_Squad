import { container } from '@/app/_server/container';
import { publicStaffRequest } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { staffPasswordResetSchema } from '@/modules/staff-auth';

// API-224 (CR-020 C3; US-135; RULE-090, RULE-137, SEC-080): forgotten portal password, step 1. The same answer for every address.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/password-reset', async (request, ctx) => {
  const meta = await publicStaffRequest(request, ctx, 'staff-password-reset', RATE_LIMITS.staffPasswordReset);
  const { email } = await parseJsonBody(request, staffPasswordResetSchema, { locale: ctx.locale });
  return jsonResponse(await container().staffAuth.startPasswordReset(email, meta), { status: 202 });
});
