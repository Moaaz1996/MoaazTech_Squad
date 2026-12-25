import { container } from '@/app/_server/container';
import { requireStaff, staffMeta } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseSearchParams, parseWith } from '@/lib/validation';
import { staffMemberIdSchema, staffPatchSchema, staffRemoveQuerySchema } from '@/modules/staff-auth';

// API-182, API-183 (CR-020 C3; US-117; RULE-115, EC-206): change or remove a sub-admin. Never the platform owner.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ staffId: string }> };

const change = {
  bucket: 'staff-change',
  rule: RATE_LIMITS.staffTeamChange,
  platformOwnerAction: 'staff.manage',
} as const;

export const PATCH = withApi<Ctx>('PATCH /api/v1/admin/staff/{staffId}', async (request, ctx, route) => {
  const user = await requireStaff(request, ctx, change);
  const staffId = parseWith(staffMemberIdSchema, (await route.params).staffId, ctx.locale);
  const input = await parseJsonBody(request, staffPatchSchema, { locale: ctx.locale });
  const reauthToken = request.headers.get('x-reauth-token');
  return jsonResponse(
    await container().staffTeam.change(user, staffId, input, reauthToken, staffMeta(request, ctx)),
  );
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/admin/staff/{staffId}', async (request, ctx, route) => {
  const user = await requireStaff(request, ctx, change);
  const staffId = parseWith(staffMemberIdSchema, (await route.params).staffId, ctx.locale);
  const { reason } = parseSearchParams(new URL(request.url), staffRemoveQuerySchema, ctx.locale);
  await container().staffTeam.remove(user, staffId, reason, staffMeta(request, ctx));
  return new Response(null, { status: 204 });
});
