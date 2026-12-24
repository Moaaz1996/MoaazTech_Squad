import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { accountPatchSchema } from '@/modules/accounts';

// API-146 (CR-020 C2; US-105, US-106, US-114): the open account. API-147 (US-106; RULE-107, RULE-101): rename the
// organization (owner or admin).
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/account', async (request, ctx) =>
  jsonResponse(await container().accounts.get(await requireOwner(request), ctx.locale)),
);

export const PATCH = withApi('PATCH /api/v1/account', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'rename-account', rule: RATE_LIMITS.renameAccount },
  });
  const { name } = await parseJsonBody(request, accountPatchSchema, { locale: ctx.locale });
  return jsonResponse(await container().accounts.rename(user, name, requestMeta(request), ctx.locale));
});
