import { container } from '@/app/_server/container';
import { requestMeta, requireLogin } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { activeAccountRequestSchema } from '@/modules/accounts';

// API-137 (CR-020 C2; US-105, FR-121; RULE-105, RULE-104): switch the open account; never asks for a code.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/me/active-account', async (request, ctx) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'switch-account', rule: RATE_LIMITS.switchAccount },
  });
  const { accountId } = await parseJsonBody(request, activeAccountRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().accounts.open(user, accountId, requestMeta(request), ctx.locale));
});
