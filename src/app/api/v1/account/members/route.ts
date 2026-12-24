import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-148 (CR-020 C2b; US-108, FR-124; RULE-107): the members of the organization, for its owner and admins.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/account/members', async (request) => {
  const user = await requireOwner(request, { rateLimit: { bucket: 'members', rule: RATE_LIMITS.members } });
  return jsonResponse(await container().members.list(user));
});
