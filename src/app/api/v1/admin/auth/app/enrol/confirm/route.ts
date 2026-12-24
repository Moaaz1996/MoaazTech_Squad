import { container } from '@/app/_server/container';
import { requireStaff, staffMeta } from '@/app/_server/staff';
import { staffCookie } from '@/lib/cookies';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { staffAppConfirmSchema, staffSessionBody } from '@/modules/staff-auth';

// API-217 (CR-020 C3; US-130, US-133, US-134; RULE-134, RULE-136): first code of the new app → signed in, 10 backup codes.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/app/enrol/confirm', async (request, ctx) => {
  const user = await requireStaff(request, ctx, {
    bucket: 'app-confirm',
    rule: RATE_LIMITS.staffSecurity,
    allowEnrolmentOnly: true,
  });
  const body = await parseJsonBody(request, staffAppConfirmSchema, { locale: ctx.locale });
  const { session, backupCodes } = await container().staffAuth.confirmApp(
    user,
    body.factorId,
    body.code,
    request.headers.get('x-reauth-token'),
    staffMeta(request, ctx),
  );
  return jsonResponse(staffSessionBody(session?.user ?? user, backupCodes), {
    headers: session ? { 'Set-Cookie': staffCookie(session.token) } : {},
  });
});
