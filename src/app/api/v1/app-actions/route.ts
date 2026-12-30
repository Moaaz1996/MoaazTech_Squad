import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { appActionsQuerySchema } from '@/modules/apps';

// API-265 (CR-035, US-150; RULE-153): the cards of one conversation.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/app-actions', async (request, ctx) => {
  const user = await requireOwner(request);
  const { threadId } = parseSearchParams(new URL(request.url), appActionsQuerySchema, ctx.locale);
  return jsonResponse(await container().apps.cards(user.accountId, threadId));
});
