import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-230 (CR-026; US-154, FR-173; RULE-157, RULE-107): the places, their parts and use, as numbers; a member sees the own one.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/account/places', async (request) => {
  await requireOwner(request, { rateLimit: { bucket: 'members', rule: RATE_LIMITS.members } });
  return jsonResponse(await container().members.places());
});
