import { container } from '@/app/_server/container';
import { publicStaffRequest } from '@/app/_server/staff';
import { staffCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { staffMfaVerifySchema, staffSessionBody } from '@/modules/staff-auth';

// API-199 (CR-020 C3; US-128, US-133, US-134; RULE-134, RULE-136): authenticator app code or backup code → staff cookie.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/mfa/verify', async (request, ctx) => {
  const meta = await publicStaffRequest(request, ctx, 'staff-mfa-verify');
  const body = await parseJsonBody(request, staffMfaVerifySchema, { locale: ctx.locale });
  const session = await container().staffAuth.verifySignIn(body.challengeToken, body.method, body.code, meta);
  return jsonResponse(staffSessionBody(session.user), {
    headers: { 'Set-Cookie': staffCookie(session.token) },
  });
});
