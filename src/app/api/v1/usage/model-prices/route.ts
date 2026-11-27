import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { modelPriceTableSchema } from '@/modules/usage';

// API-025 (US-006; FR-056; RULE-054): the owner's price table used to estimate AI cost (replaced as a whole).
export const dynamic = 'force-dynamic';

export const PUT = withApi('PUT /api/v1/usage/model-prices', async (request, ctx) => {
  const user = await requireOwner(request);
  const body = await parseJsonBody(request, modelPriceTableSchema, { locale: ctx.locale });
  return jsonResponse(await container().usageStats.replacePrices(user.accountId, body));
});
