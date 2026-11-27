import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { usageQuerySchema } from '@/modules/usage';

// API-024 (US-049, US-006; FR-052, FR-056; RULE-054): usage, quality and AI cost of a month (counts only).
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/usage/summary', async (request, ctx) => {
  const user = await requireOwner(request);
  const { month } = parseSearchParams(new URL(request.url), usageQuerySchema, ctx.locale);
  return jsonResponse(await container().usageStats.summary(user.accountId, month));
});
