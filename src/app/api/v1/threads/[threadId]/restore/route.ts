import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { threadIdSchema } from '@/modules/chat';

// API-039 (US-012; RULE-008)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ threadId: string }> };

export const POST = withApi<Ctx>('POST /api/v1/threads/{threadId}/restore', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(threadIdSchema, (await route.params).threadId, ctx.locale);
  return jsonResponse(await container().chat.restoreThread(user.accountId, id, ctx.locale));
});
