import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { accountAgentSwapSchema, staffAccountIdSchema } from '@/modules/staff';

// API-246 (US-145; RULE-146, RULE-117; EC-284): exchange a chosen agent of a customer, with a reason.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/accounts/{accountId}/agents/swap',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'account-agent-swap',
      rule: RATE_LIMITS.catalogueDecision,
      permission: 'accounts.agents',
    });
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    const swap = await parseJsonBody(request, accountAgentSwapSchema, { locale });
    return jsonResponse(await container().staff.swapAgent({ staffId, requestId, locale }, accountId, swap));
  },
);
