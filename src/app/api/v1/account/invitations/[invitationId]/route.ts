import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { invitationIdSchema } from '@/modules/members';

// API-155 (CR-020 C2b; US-107; RULE-108, EC-187): the link stops working at once and the seat is free again.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ invitationId: string }> };

export const DELETE = withApi<Ctx>(
  'DELETE /api/v1/account/invitations/{invitationId}',
  async (request, ctx, route) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'change-member', rule: RATE_LIMITS.changeMember },
    });
    const id = parseWith(invitationIdSchema, (await route.params).invitationId, ctx.locale);
    await container().members.cancelInvitation(user, id, requestMeta(request));
    return new Response(null, { status: 204 });
  },
);
