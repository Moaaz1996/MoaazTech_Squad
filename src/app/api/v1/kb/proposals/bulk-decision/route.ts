import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { bulkDecisionSchema } from '@/modules/kb';

// API-059 (US-027; RULE-025): accept all / reject all; conflicts are returned in needsResolution.
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export const POST = withApi('POST /api/v1/kb/proposals/bulk-decision', async (request, ctx) => {
  const user = await requireOwner(request);
  const body = await parseJsonBody(request, bulkDecisionSchema, { locale: ctx.locale });
  return jsonResponse(await container().kb.bulkDecide(user.accountId, body));
});
