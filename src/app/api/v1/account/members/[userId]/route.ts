import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { memberIdSchema, memberRolePatchSchema } from '@/modules/members';

// API-149 (CR-020 C2b; US-108; RULE-107, RULE-110, EC-192): member or admin. API-150 (RULE-109, EC-185, EC-195):
// remove somebody; the access ends with the next request.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ userId: string }> };
const rateLimit = { bucket: 'change-member', rule: RATE_LIMITS.changeMember };

export const PATCH = withApi<Ctx>('PATCH /api/v1/account/members/{userId}', async (request, ctx, route) => {
  const user = await requireOwner(request, { rateLimit });
  const userId = parseWith(memberIdSchema, (await route.params).userId, ctx.locale);
  const { role } = await parseJsonBody(request, memberRolePatchSchema, { locale: ctx.locale });
  return jsonResponse(await container().members.changeRole(user, userId, role, requestMeta(request)));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/account/members/{userId}', async (request, ctx, route) => {
  const user = await requireOwner(request, { rateLimit });
  const userId = parseWith(memberIdSchema, (await route.params).userId, ctx.locale);
  await container().members.remove(user, userId, requestMeta(request));
  return new Response(null, { status: 204 });
});
