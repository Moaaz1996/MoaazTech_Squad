import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { clearedStaffCookie } from '@/lib/cookies';
import { withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-202 (CR-020 C3; US-128): ends this staff session only; a customer session is never touched (RULE-137).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/sign-out', async (request, ctx) => {
  const user = await requireStaff(request, ctx, {
    bucket: 'sign-out',
    rule: RATE_LIMITS.staffSignIn,
    allowEnrolmentOnly: true,
  });
  await container().staffAuth.signOut(user);
  return new Response(null, {
    status: 204,
    headers: { 'Set-Cookie': clearedStaffCookie(), 'Cache-Control': 'private, no-store' },
  });
});
