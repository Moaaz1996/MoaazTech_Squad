import { container } from '@/app/_server/container';
import { requireStaff, staffMeta } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { staffCreateSchema } from '@/modules/staff-auth';

// API-180, API-181 (CR-020 C3; US-117, US-130; RULE-115, RULE-134): the platform team. Platform owner only; an invitation needs a
// reason and the password and app code again. The link goes out by e-mail and is never in an answer.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/staff', async (request, ctx) => {
  await requireStaff(request, ctx, { bucket: 'staff', platformOwnerAction: 'staff.manage' });
  return jsonResponse(await container().staffTeam.list());
});

export const POST = withApi('POST /api/v1/admin/staff', async (request, ctx) => {
  const user = await requireStaff(request, ctx, {
    bucket: 'staff-invite',
    rule: RATE_LIMITS.staffInvite,
    platformOwnerAction: 'staff.manage',
  });
  const input = await parseJsonBody(request, staffCreateSchema, { locale: ctx.locale });
  const reauthToken = request.headers.get('x-reauth-token');
  const member = await container().staffTeam.invite(user, input, reauthToken, staffMeta(request, ctx));
  return jsonResponse(member, { status: 201 });
});
