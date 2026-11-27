import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { linkIdSchema } from '@/modules/channels';

// API-099 (US-041; FR-043; RULE-042): unlink after re-authentication; nothing from that account is processed.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ linkId: string }> };

export const DELETE = withApi<Ctx>('DELETE /api/v1/channels/{linkId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const id = parseWith(linkIdSchema, (await route.params).linkId, ctx.locale);
  await c.channels.unlink(user.accountId, id);
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
});
