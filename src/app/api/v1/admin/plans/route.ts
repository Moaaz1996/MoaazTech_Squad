import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { planListQuerySchema } from '@/modules/staff';

// API-204 (CR-020 C3; US-127; RULE-132): the plans; any staff member may read them.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/plans', async (request, ctx) => {
  await requireStaff(request, ctx, { bucket: 'plans' });
  const { includeArchived } = parseSearchParams(new URL(request.url), planListQuerySchema, ctx.locale);
  return jsonResponse(await container().staff.plans(includeArchived));
});
