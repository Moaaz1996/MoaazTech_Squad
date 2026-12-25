import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { errorLogQuerySchema } from '@/modules/staff';

// API-185 (CR-020 C3; US-118; RULE-125, NFR-034): errors with filters and search by reference; no content.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/error-logs', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, { bucket: 'error-logs', permission: 'errors.view' });
  const query = parseSearchParams(new URL(request.url), errorLogQuerySchema, ctx.locale);
  const { requestId, locale } = ctx;
  return jsonResponse(await container().staff.errorLog({ staffId, requestId, locale }, query));
});
