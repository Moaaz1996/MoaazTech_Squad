import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { connectionIdSchema } from '@/modules/ai';

// API-020 (US-004, RULE-051, RULE-052)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ connectionId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/ai/connections/{connectionId}/test',
  async (request, ctx, route) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'ai-key', rule: RATE_LIMITS.aiKeyWrite },
    });
    const id = parseWith(connectionIdSchema, (await route.params).connectionId, ctx.locale);
    return jsonResponse(await container().ai.test(user, id));
  },
);
