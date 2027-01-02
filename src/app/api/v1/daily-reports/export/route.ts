import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseSearchParams } from '@/lib/validation';
import { exportReportsQuerySchema } from '@/modules/reports';

// API-282 (CR-044; US-186, FR-210; RULE-194, EC-392): up to 31 daily reports as one PDF, made now and not stored.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const GET = withApi('GET /api/v1/daily-reports/export', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'export-reports', rule: RATE_LIMITS.exportReports },
  });
  const { ids } = parseSearchParams(new URL(request.url), exportReportsQuerySchema, ctx.locale);
  const file = await container().reports.exportPdf(user.accountId, ids);
  return new Response(file.bytes as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${file.name}"`,
      'Cache-Control': 'private, no-store',
      'X-Missing-Reports': String(file.missing),
    },
  });
});
