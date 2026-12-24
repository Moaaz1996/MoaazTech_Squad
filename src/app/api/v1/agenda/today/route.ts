import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';

// API-078 (US-034, US-052; RULE-037, RULE-057): today's tasks and reminders by time, overdue marked.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/agenda/today', async (request) => {
  const user = await requireCoordinator(request);
  return jsonResponse(await container().coordinator.today(user.accountId));
});
