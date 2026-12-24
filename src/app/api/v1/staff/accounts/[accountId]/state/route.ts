import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { accountStateChangeSchema, staffAccountIdSchema } from '@/modules/staff';

// API-172 (CR-020 C3; US-114, US-116; RULE-117, RULE-119, RULE-120, RULE-132): activate (starts the trial or plan), set to
// read-only or deactivate, always with a reason.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/staff/accounts/{accountId}/state',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'account-state',
      rule: RATE_LIMITS.staffChange,
      permission: 'accounts.state',
    });
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, ctx.locale);
    const change = await parseJsonBody(request, accountStateChangeSchema, { locale: ctx.locale });
    const { requestId, locale } = ctx;
    return jsonResponse(
      await container().staff.changeState({ staffId, requestId, locale }, accountId, change),
    );
  },
);
