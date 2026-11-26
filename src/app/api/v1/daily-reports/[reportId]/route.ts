import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { reportIdSchema } from '@/modules/reports';

// API-061 (US-026, US-027; FR-025, FR-026): one daily report with its numbered proposals.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ reportId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/daily-reports/{reportId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(reportIdSchema, (await route.params).reportId, ctx.locale);
  return jsonResponse(await container().reports.get(user.accountId, id));
});
