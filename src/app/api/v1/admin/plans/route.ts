import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { planCreateSchema, planListQuerySchema } from '@/modules/staff';

// API-204, API-205 (US-127, US-142; RULE-132, RULE-145): the plans; any staff member may read them, the platform owner adds one.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/plans', async (request, ctx) => {
  await requireStaff(request, ctx, { bucket: 'plans' });
  const { includeArchived } = parseSearchParams(new URL(request.url), planListQuerySchema, ctx.locale);
  return jsonResponse(await container().staff.plans(includeArchived));
});

export const POST = withApi('POST /api/v1/admin/plans', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'plan-change',
    rule: RATE_LIMITS.catalogueDecision,
    platformOwnerAction: 'plan.change',
  });
  const { requestId, locale } = ctx;
  const plan = await parseJsonBody(request, planCreateSchema, { locale });
  return jsonResponse(await container().staff.createPlan({ staffId, requestId, locale }, plan), {
    status: 201,
  });
});
