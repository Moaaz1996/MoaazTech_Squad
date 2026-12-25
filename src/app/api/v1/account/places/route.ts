import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-230 (CR-021; US-137, FR-153; RULE-139, RULE-107): the places and their use, as numbers; a member sees the own one.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/account/places', async (request, ctx) => {
  await requireOwner(request, { rateLimit: { bucket: 'members', rule: RATE_LIMITS.members } });
  return jsonResponse(await container().members.places(ctx.locale));
});
