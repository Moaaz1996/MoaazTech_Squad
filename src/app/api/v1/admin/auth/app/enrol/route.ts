import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-216 (CR-020 C3; US-130, US-134; RULE-134): a new authenticator secret, shown once.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/app/enrol', async (request, ctx) => {
  const user = await requireStaff(request, ctx, {
    bucket: 'app-enrol',
    rule: RATE_LIMITS.staffSecurity,
    allowEnrolmentOnly: true,
  });
  return jsonResponse(await container().staffAuth.startApp(user, request.headers.get('x-reauth-token')));
});
