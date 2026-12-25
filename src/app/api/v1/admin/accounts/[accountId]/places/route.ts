import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { placesChangeSchema, staffAccountIdSchema } from '@/modules/staff';

// API-232 (CR-021; US-137, US-127; RULE-117, RULE-139, EC-260): another member plan for places of an organization.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const PUT = withApi<Ctx>(
  'PUT /api/v1/admin/accounts/{accountId}/places',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'account-places',
      rule: RATE_LIMITS.staffChange,
      permission: 'accounts.limits',
    });
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    const change = await parseJsonBody(request, placesChangeSchema, { locale });
    return jsonResponse(
      await container().staff.changePlaces({ staffId, requestId, locale }, accountId, change),
    );
  },
);
