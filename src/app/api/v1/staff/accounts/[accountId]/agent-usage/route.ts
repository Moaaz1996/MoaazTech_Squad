import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';
import { parseSearchParams, parseWith } from '@/lib/validation';
import { agentUsageQuerySchema, staffAccountIdSchema } from '@/modules/staff';

// API-171 (CR-020 C3; US-122; RULE-129, EC-230): who uses which agent; counts and dates only, the audit entry comes first.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const GET = withApi<Ctx>(
  'GET /api/v1/staff/accounts/{accountId}/agent-usage',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, { bucket: 'agent-usage', permission: 'usage.view' });
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, ctx.locale);
    const query = parseSearchParams(new URL(request.url), agentUsageQuerySchema, ctx.locale);
    const { requestId, locale } = ctx;
    return jsonResponse(
      await container().staff.agentUsage({ staffId, requestId, locale }, accountId, query, DEFAULT_TIME_ZONE),
    );
  },
);
