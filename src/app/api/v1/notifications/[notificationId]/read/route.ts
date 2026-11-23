import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { notificationIdSchema } from '@/modules/notifications';

// API-095 (US-039; FR-041): mark one notification read.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ notificationId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/notifications/{notificationId}/read',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const id = parseWith(notificationIdSchema, (await route.params).notificationId, ctx.locale);
    await container().notifications.markRead(user.accountId, id);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
