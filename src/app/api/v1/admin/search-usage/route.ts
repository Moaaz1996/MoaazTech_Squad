import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { searchUsageQuerySchema } from '@/modules/staff';

// API-209 (CR-020; US-126, FR-145; RULE-131, RULE-116): the web searches of all accounts in a month. Numbers only.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/search-usage', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, { bucket: 'search-usage', permission: 'usage.view' });
  const query = parseSearchParams(new URL(request.url), searchUsageQuerySchema, ctx.locale);
  const { requestId, locale } = ctx;
  return jsonResponse(await container().staff.searchUsage({ staffId, requestId, locale }, query));
});
