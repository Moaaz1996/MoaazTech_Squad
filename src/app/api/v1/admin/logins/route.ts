import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { loginQuerySchema } from '@/modules/staff';

// API-178 (CR-020 C3; US-116; RULE-116, RULE-123): a customer login by its exact e-mail address. Written to the audit log.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/logins', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, { bucket: 'logins', permission: 'accounts.state' });
  const { requestId, locale } = ctx;
  const { email } = parseSearchParams(new URL(request.url), loginQuerySchema, locale);
  return jsonResponse(await container().staff.findLogin({ staffId, requestId, locale }, email));
});
