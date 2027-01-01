import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { listTrashQuerySchema } from '@/modules/privacy';

// API-106 (US-012, US-022; RULE-008, RULE-064): threads, KB items and documents in the Trash with purge dates.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/trash', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listTrashQuerySchema, ctx.locale);
  return jsonResponse(await container().trash.list(user.accountId, query));
});
