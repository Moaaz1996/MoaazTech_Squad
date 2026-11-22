import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { messageIdSchema } from '@/modules/chat';
import { ratingRequestSchema } from '@/modules/training';

// API-045 (US-048; RULE-048, RULE-016): rate an answer; a correction becomes a proposal.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ messageId: string }> };

export const PUT = withApi<Ctx>('PUT /api/v1/messages/{messageId}/rating', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(messageIdSchema, (await route.params).messageId, ctx.locale);
  const body = await parseJsonBody(request, ratingRequestSchema, { locale: ctx.locale });
  return jsonResponse(await container().training.rate(user.accountId, id, body));
});
