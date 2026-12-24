import { container } from '@/app/_server/container';
import { publicStaffRequest } from '@/app/_server/staff';
import { staffCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { staffSessionBody, staffSetupVerifySchema } from '@/modules/staff-auth';

// API-215 (CR-020 C3; US-130, US-131; RULE-137): the e-mailed code saves the password; the session can only set up the app.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/setup/verify', async (request, ctx) => {
  const meta = await publicStaffRequest(request, ctx, 'staff-setup-verify');
  const body = await parseJsonBody(request, staffSetupVerifySchema, { locale: ctx.locale });
  const session = await container().staffAuth.finishSetup(body, meta);
  return jsonResponse(staffSessionBody(session.user), {
    status: 201,
    headers: { 'Set-Cookie': staffCookie(session.token) },
  });
});
