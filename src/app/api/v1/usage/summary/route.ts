import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { usageQuerySchema } from '@/modules/usage';

// API-024 (US-049, US-006, US-070; FR-052, FR-056, FR-105, FR-106; RULE-054): usage, quality and AI cost of a month
// (counts only). CR-012: `agentId` and `modelId` narrow `perDay`.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/usage/summary', async (request, ctx) => {
  const user = await requireOwner(request);
  const { month, agentId, modelId } = parseSearchParams(new URL(request.url), usageQuerySchema, ctx.locale);
  return jsonResponse(await container().usageStats.summary(user.accountId, month, { agentId, modelId }));
});
