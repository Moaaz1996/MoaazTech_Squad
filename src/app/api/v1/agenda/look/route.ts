import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';

// API-277 (CR-043, US-185; RULE-190): looks into the connected calendars that hold entries, when My day is opened.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/agenda/look', async (request) => {
  const { accountId } = await requireCoordinator(request);
  const { calendar } = container().coordinator;
  await calendar.lookAll(accountId);
  return jsonResponse({ lookedAt: await calendar.lastLook(accountId) });
});
