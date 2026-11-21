import { getSql } from '@/lib/db/client';
import { getHealth } from '@/lib/health';
import { jsonResponse, withApi } from '@/lib/http';
import { systemClock } from '@/lib/time/clock';

// API-001 (US-031, FR-031): liveness + database check for the uptime monitor. Public, returns no data.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = withApi('GET /api/v1/health', async () => {
  const body = await getHealth({
    ping: async () => {
      await getSql()`select 1`;
    },
    clock: systemClock,
  });
  return jsonResponse(body);
});
