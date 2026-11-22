import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-044 (US-013; ADR-017): short-lived, read-only token for live reply streaming.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/realtime/token', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'realtime-token', rule: RATE_LIMITS.realtimeToken },
  });
  return jsonResponse(container().chat.realtimeToken(user));
});
