import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { dashboardAccess } from '@/app/_server/staff-dashboard';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { dashboardQuerySchema } from '@/modules/staff';

// API-233 (CR-022; US-138; RULE-141, RULE-116): totals of the whole platform, only the groups the person may see.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/dashboard', async (request, ctx) => {
  const user = await requireStaff(request, ctx, { bucket: 'dashboard' });
  const { timeZone } = parseSearchParams(new URL(request.url), dashboardQuerySchema, ctx.locale);
  return jsonResponse(await container().staff.dashboard(user.staffId, dashboardAccess(user), timeZone));
});
