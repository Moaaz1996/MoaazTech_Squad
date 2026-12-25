import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { staffAccountIdSchema, subscriptionChangeSchema } from '@/modules/staff';

// API-207 (CR-020 C3; US-127; RULE-117, RULE-120, RULE-132, SEC-079): give an account a plan, or its plan another end.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const PUT = withApi<Ctx>(
  'PUT /api/v1/admin/accounts/{accountId}/subscription',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'account-subscription',
      rule: RATE_LIMITS.staffChange,
      permission: 'accounts.limits',
    });
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    const change = await parseJsonBody(request, subscriptionChangeSchema, { locale });
    return jsonResponse(
      await container().staff.changeSubscription({ staffId, requestId, locale }, accountId, change),
    );
  },
);
