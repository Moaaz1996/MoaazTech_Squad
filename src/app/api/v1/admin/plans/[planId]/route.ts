import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { planIdSchema, planPatchSchema } from '@/modules/staff';

// API-206 (US-127, US-142; RULE-132, RULE-145; EC-217, EC-274): change or archive a plan. Platform owner only.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ planId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/admin/plans/{planId}', async (request, ctx, route) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'plan-change',
    rule: RATE_LIMITS.catalogueDecision,
    platformOwnerAction: 'plan.change',
  });
  const { requestId, locale } = ctx;
  const planId = parseWith(planIdSchema, (await route.params).planId, locale);
  const change = await parseJsonBody(request, planPatchSchema, { locale });
  return jsonResponse(await container().staff.changePlan({ staffId, requestId, locale }, planId, change));
});
