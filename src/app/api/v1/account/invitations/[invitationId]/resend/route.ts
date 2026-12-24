import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { invitationIdSchema } from '@/modules/members';

// API-154 (CR-020 C2b; US-107; RULE-108, EC-186, EC-187): a new link for 3 more days; the old one stops working.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ invitationId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/account/invitations/{invitationId}/resend',
  async (request, ctx, route) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'resend-invitation', rule: RATE_LIMITS.resendInvitation },
    });
    const id = parseWith(invitationIdSchema, (await route.params).invitationId, ctx.locale);
    return jsonResponse(await container().members.resend(user, id, requestMeta(request)), { status: 201 });
  },
);
