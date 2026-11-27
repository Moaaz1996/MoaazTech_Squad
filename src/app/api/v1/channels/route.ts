import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';

// API-097 (US-041; FR-043): linked messaging accounts (v1: Telegram).
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/channels', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().channels.list(user.accountId));
});
