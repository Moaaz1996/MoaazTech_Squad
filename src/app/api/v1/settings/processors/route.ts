import { requireOwner } from '@/app/_server/guards';
import { processorsFor } from '@/app/_server/processors';
import { jsonResponse, withApi } from '@/lib/http';

// API-013 (US-005, NFR-007, RULE-012, RULE-061): processors from configuration + the owner's AI connections.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/settings/processors', async (request, ctx) => {
  const user = await requireOwner(request);
  return jsonResponse(await processorsFor(user.accountId, ctx.locale));
});
