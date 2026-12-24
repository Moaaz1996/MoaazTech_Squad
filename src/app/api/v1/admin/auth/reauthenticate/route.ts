import { container } from '@/app/_server/container';
import { requireStaff, staffMeta } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { staffReauthSchema } from '@/modules/staff-auth';

// API-201 (CR-020 C3; US-128, US-134; RULE-134): staff password and app code (or a backup code) → token for 5 minutes.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/reauthenticate', async (request, ctx) => {
  const user = await requireStaff(request, ctx, { bucket: 'reauth', rule: RATE_LIMITS.staffSecurity });
  const { password, method, code } = await parseJsonBody(request, staffReauthSchema, { locale: ctx.locale });
  const meta = staffMeta(request, ctx);
  return jsonResponse(await container().staffAuth.reauthenticate(user, password, method, code, meta));
});
