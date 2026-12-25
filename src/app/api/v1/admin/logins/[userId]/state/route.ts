import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { loginStateChangeSchema, loginUserIdSchema } from '@/modules/staff';

// API-179 (CR-020 C3; US-116; RULE-117, RULE-123, EC-211): deactivate or activate one customer login, with a reason.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ userId: string }> };

export const POST = withApi<Ctx>('POST /api/v1/admin/logins/{userId}/state', async (request, ctx, route) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'login-state',
    rule: RATE_LIMITS.staffChange,
    permission: 'accounts.state',
  });
  const { requestId, locale } = ctx;
  const userId = parseWith(loginUserIdSchema, (await route.params).userId, locale);
  const change = await parseJsonBody(request, loginStateChangeSchema, { locale });
  return jsonResponse(
    await container().staff.changeLoginState({ staffId, requestId, locale }, userId, change),
  );
});
