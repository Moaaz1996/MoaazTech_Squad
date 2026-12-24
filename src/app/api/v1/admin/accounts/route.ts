import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { accountListQuerySchema } from '@/modules/staff';

// API-167 (CR-020 C3; US-116; RULE-116): accounts as ids, names, plans and states; those that wait come first.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/accounts', async (request, ctx) => {
  await requireStaff(request, ctx, { bucket: 'accounts', permission: 'accounts.view' });
  const query = parseSearchParams(new URL(request.url), accountListQuerySchema, ctx.locale);
  return jsonResponse(await container().staff.accounts(query, ctx.locale));
});
