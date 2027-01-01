import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { dayCardsQuerySchema } from '@/modules/coordinator';

// API-280 (CR-043, US-184; RULE-191): what the Coordinator prepared in one conversation.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/day-cards', async (request, ctx) => {
  const user = await requireOwner(request);
  const { threadId } = parseSearchParams(new URL(request.url), dayCardsQuerySchema, ctx.locale);
  return jsonResponse(await container().coordinator.cards.ofThread(user.accountId, threadId));
});
