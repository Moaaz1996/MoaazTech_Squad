import { container } from '@/app/_server/container';
import { requireStaff, staffMeta } from '@/app/_server/staff';
import { withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { staffPasswordChangeSchema } from '@/modules/staff-auth';

// API-223 (CR-020 C3; US-135; RULE-137): the person's own portal password. A customer login with the same e-mail is not touched.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/password', async (request, ctx) => {
  const user = await requireStaff(request, ctx, { bucket: 'password', rule: RATE_LIMITS.staffSecurity });
  const input = await parseJsonBody(request, staffPasswordChangeSchema, { locale: ctx.locale });
  const reauthToken = request.headers.get('x-reauth-token');
  await container().staffAuth.changePassword(user, input, reauthToken, staffMeta(request, ctx));
  return new Response(null, { status: 204 });
});
