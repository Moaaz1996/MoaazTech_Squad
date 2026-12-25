import { container } from '@/app/_server/container';
import { requireStaff, staffMeta } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { staffAppResetSchema, staffMemberIdSchema } from '@/modules/staff-auth';

// API-218 (CR-020 C3; US-131; RULE-134): a sub-admin lost the app. App, codes and sessions end; a new set-up link is e-mailed.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ staffId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/staff/{staffId}/authenticator-reset',
  async (request, ctx, route) => {
    const user = await requireStaff(request, ctx, {
      bucket: 'staff-app-reset',
      rule: RATE_LIMITS.staffInvite,
      platformOwnerAction: 'staff.manage',
    });
    const staffId = parseWith(staffMemberIdSchema, (await route.params).staffId, ctx.locale);
    const { reason } = await parseJsonBody(request, staffAppResetSchema, { locale: ctx.locale });
    const reauthToken = request.headers.get('x-reauth-token');
    return jsonResponse(
      await container().staffTeam.resetApp(user, staffId, reason, reauthToken, staffMeta(request, ctx)),
    );
  },
);
