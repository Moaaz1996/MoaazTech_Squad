import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { placeIdSchema, placePatchSchema } from '@/modules/members';

// API-231 (CR-026; US-154, FR-173; RULE-157): the parts and the token limit of one place. The owner of the organization only.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ placeId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/account/places/{placeId}', async (request, ctx, route) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'change-member', rule: RATE_LIMITS.changeMember },
  });
  const placeId = parseWith(placeIdSchema, (await route.params).placeId, ctx.locale);
  const values = await parseJsonBody(request, placePatchSchema, { locale: ctx.locale });
  return jsonResponse(await container().members.setPlaceLimits(user, placeId, values, requestMeta(request)));
});
