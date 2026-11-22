import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { listProposalsQuerySchema } from '@/modules/kb';

// API-057 (US-027, US-048; RULE-024, RULE-072): proposals inbox.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/kb/proposals', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listProposalsQuerySchema, ctx.locale);
  return jsonResponse(await container().kb.listProposals(user.accountId, query));
});
