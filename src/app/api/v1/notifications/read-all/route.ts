import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';

// API-096 (US-039; FR-041): mark every notification read.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/notifications/read-all', async (request) => {
  const user = await requireOwner(request);
  await container().notifications.markAllRead(user.accountId);
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
});
