import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { staffAccountIdSchema } from '@/modules/staff';

// API-245 (US-145; RULE-115, RULE-146): the agents an account has chosen. Logged like the account page.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const GET = withApi<Ctx>(
  'GET /api/v1/admin/accounts/{accountId}/agents',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'account-agents',
      permission: 'accounts.agents',
    });
    const { requestId, locale } = ctx;
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, locale);
    return jsonResponse(await container().staff.accountAgents({ staffId, requestId, locale }, accountId));
  },
);
