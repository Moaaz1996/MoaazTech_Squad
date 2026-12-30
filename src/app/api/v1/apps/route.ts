import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';

// API-257 (CR-035, US-147, US-153; RULE-149, RULE-154): the person's own connections and what they may connect.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/apps', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().apps.overview(user.accountId));
});
