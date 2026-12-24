import { container } from '@/app/_server/container';
import { publicStaffRequest } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { staffSignInSchema } from '@/modules/staff-auth';

// API-198 (CR-020 C3; US-128; RULE-133, RULE-137, SEC-080): password of the staff identity → challenge for the app code.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/auth/sign-in', async (request, ctx) => {
  const meta = await publicStaffRequest(request, ctx, 'staff-sign-in');
  const body = await parseJsonBody(request, staffSignInSchema, { locale: ctx.locale });
  return jsonResponse(await container().staffAuth.signIn(body.email, body.password, meta));
});
