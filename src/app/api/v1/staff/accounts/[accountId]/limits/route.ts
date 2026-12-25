import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { accountLimitsChangeSchema, staffAccountIdSchema } from '@/modules/staff';

// API-173 (CR-020 C3; US-116; RULE-117, RULE-124, SEC-079): limits of this account; null follows its plan.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const PUT = withApi<Ctx>(
  'PUT /api/v1/staff/accounts/{accountId}/limits',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'account-limits',
      rule: RATE_LIMITS.staffChange,
      permission: 'accounts.limits',
    });
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    const change = await parseJsonBody(request, accountLimitsChangeSchema, { locale });
    return jsonResponse(
      await container().staff.changeLimits({ staffId, requestId, locale }, accountId, change),
    );
  },
);
