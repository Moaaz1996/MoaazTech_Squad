import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { threadIdSchema, turnIdSchema } from '@/modules/chat';

// API-042 (US-013, US-017; RULE-004)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ threadId: string; turnId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/threads/{threadId}/turns/{turnId}/stop',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const params = await route.params;
    const threadId = parseWith(threadIdSchema, params.threadId, ctx.locale);
    const turnId = parseWith(turnIdSchema, params.turnId, ctx.locale);
    return jsonResponse(await container().chat.stop(user.accountId, threadId, turnId), { status: 202 });
  },
);
