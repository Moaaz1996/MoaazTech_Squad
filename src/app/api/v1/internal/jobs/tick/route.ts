import { container } from '@/app/_server/container';
import { verifyInternalCall } from '@/app/_server/internal';
import { jsonResponse, withApi } from '@/lib/http';

// API-108 (ADR-007): pg_cron tick every 15 s; claims due jobs and dispatches each to API-109.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = withApi('POST /api/v1/internal/jobs/tick', async (request) => {
  await verifyInternalCall(request);
  return jsonResponse(await container().jobs.tick());
});
