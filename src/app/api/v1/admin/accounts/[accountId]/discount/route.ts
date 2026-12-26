import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseSearchParams, parseWith } from '@/lib/validation';
import { accountDiscountSchema, reasonOnlySchema, staffAccountIdSchema } from '@/modules/staff';

// API-248 (CR-027; US-157; RULE-117, RULE-160): the discount of one customer. Platform owner only.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

const change = {
  bucket: 'discount-change',
  rule: RATE_LIMITS.catalogueDecision,
  platformOwnerAction: 'discount.change',
} as const;

export const PUT = withApi<Ctx>(
  'PUT /api/v1/admin/accounts/{accountId}/discount',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, change);
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    const { reason, ...discount } = await parseJsonBody(request, accountDiscountSchema, { locale });
    return jsonResponse(
      await container().staff.changeDiscount({ staffId, requestId, locale }, accountId, discount, reason),
    );
  },
);

export const DELETE = withApi<Ctx>(
  'DELETE /api/v1/admin/accounts/{accountId}/discount',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, change);
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    const { reason } = parseSearchParams(new URL(request.url), reasonOnlySchema, locale);
    await container().staff.changeDiscount({ staffId, requestId, locale }, accountId, null, reason);
    return new Response(null, { status: 204 });
  },
);
