import { catalogueOnly } from '@/app/_server/catalogue-only';
import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { listAgentsQuerySchema } from '@/modules/agents';

// API-026 (US-007, US-143; RULE-145, RULE-146); API-027 is closed (RULE-114, EC-202)
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/agents', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listAgentsQuerySchema, ctx.locale);
  const enabled = query.enabled === undefined ? undefined : query.enabled === 'true';
  return jsonResponse(await container().agents.list(user.accountId, { enabled }));
});

export const POST = catalogueOnly('POST /api/v1/agents');
