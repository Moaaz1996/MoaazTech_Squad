import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { staffAccountIdSchema } from '@/modules/staff';

// API-169 (CR-020 C3; US-116; RULE-116, RULE-117): numbers and states of one account; the audit entry comes first.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ accountId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/staff/accounts/{accountId}', async (request, ctx, route) => {
  const { staffId } = await requireStaff(request, ctx, { bucket: 'account', permission: 'accounts.view' });
  const accountId = parseWith(staffAccountIdSchema, (await route.params).accountId, ctx.locale);
  const { requestId, locale } = ctx;
  return jsonResponse(await container().staff.account({ staffId, requestId, locale }, accountId));
});
