import { container } from '@/app/_server/container';
import { requestMeta, requireLogin } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey } from '@/lib/idempotency';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { createAccountRequestSchema } from '@/modules/accounts';

// API-135 (CR-020 C2; US-105, FR-121; RULE-105): the account menu. API-136 (US-103, US-106; RULE-100, RULE-101,
// RULE-107): my individual account or a new organization; it is then the open account.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/me/accounts', async (request, ctx) => {
  const user = await requireLogin(request);
  return jsonResponse(await container().accounts.mine(user.userId, ctx.locale));
});

export const POST = withApi('POST /api/v1/me/accounts', async (request, ctx) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'create-account', rule: RATE_LIMITS.createAccount },
  });
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createAccountRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().accounts.create(user, body, key, requestMeta(request), ctx.locale), {
    status: 201,
  });
});
