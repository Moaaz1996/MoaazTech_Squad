import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { listReportsQuerySchema } from '@/modules/reports';

// API-060 (US-026; FR-025): daily reports, newest first.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/daily-reports', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listReportsQuerySchema, ctx.locale);
  return jsonResponse(await container().reports.list(user.accountId, query));
});
