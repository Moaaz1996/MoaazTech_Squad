import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey } from '@/lib/idempotency';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { addOnGrantSchema, staffAccountIdSchema } from '@/modules/staff';

// API-208 (CR-020 C3; US-132, US-126; RULE-117, RULE-135, SEC-079): extra web searches or tasks until the plan period ends.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/accounts/{accountId}/add-ons',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'account-add-ons',
      rule: RATE_LIMITS.staffChange,
      permission: 'accounts.limits',
    });
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    const key = readIdempotencyKey(request);
    const grant = await parseJsonBody(request, addOnGrantSchema, { locale });
    return jsonResponse(
      await container().staff.grantAddOn({ staffId, requestId, locale }, accountId, key, grant),
      { status: 201 },
    );
  },
);
