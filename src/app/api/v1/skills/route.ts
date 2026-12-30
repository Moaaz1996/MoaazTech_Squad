import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';

// API-250 (CR-032; US-161; RULE-164): the skills of the agents this person may use, without their method.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/skills', async (request) => {
  await requireOwner(request);
  return jsonResponse({ items: await container().agents.skills() });
});
