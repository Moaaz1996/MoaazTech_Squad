import { receiveTeamsActivity } from '@/app/_server/teams';
import { withApi } from '@/lib/http';

// API-269 (US-171, US-172; ADR-050, SEC-105): called by Microsoft's bot service only. Always 200 after the checks.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/channels/teams/webhook', async (request) => {
  await receiveTeamsActivity(request);
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
});
