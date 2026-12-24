import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams, parseWith } from '@/lib/validation';
import { memberListQuerySchema, staffAccountIdSchema } from '@/modules/staff';

// API-170 (CR-020 C3; US-116; RULE-116, RULE-117): the people of one account; the audit entry comes first.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const GET = withApi<Ctx>(
  'GET /api/v1/staff/accounts/{accountId}/members',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, { bucket: 'members', permission: 'members.view' });
    const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, ctx.locale);
    const query = parseSearchParams(new URL(request.url), memberListQuerySchema, ctx.locale);
    const { requestId, locale } = ctx;
    return jsonResponse(await container().staff.members({ staffId, requestId, locale }, accountId, query));
  },
);
