import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { placeIdSchema, placePatchSchema } from '@/modules/members';

// API-231 (CR-021; US-137, FR-153; RULE-139): a lower monthly token limit for one place. The owner of the organization only.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ placeId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/account/places/{placeId}', async (request, ctx, route) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'change-member', rule: RATE_LIMITS.changeMember },
  });
  const placeId = parseWith(placeIdSchema, (await route.params).placeId, ctx.locale);
  const { tokenLimit } = await parseJsonBody(request, placePatchSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().members.setTokenLimit(user, placeId, tokenLimit, ctx.locale, requestMeta(request)),
  );
});
