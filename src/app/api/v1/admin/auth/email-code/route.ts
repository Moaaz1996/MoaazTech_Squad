import { container } from '@/app/_server/container';
import { publicStaffRequest } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { staffEmailCodeSchema } from '@/modules/staff-auth';

// API-200 (CR-020 C3; US-130; RULE-090): a new code for a set-up attempt. Never a code for signing in (RULE-134).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/email-code', async (request, ctx) => {
  const meta = await publicStaffRequest(request, ctx, 'staff-email-code');
  const body = await parseJsonBody(request, staffEmailCodeSchema, { locale: ctx.locale });
  return jsonResponse(await container().staffAuth.resendSetupCode(body.setupChallengeToken, meta), {
    status: 202,
  });
});
