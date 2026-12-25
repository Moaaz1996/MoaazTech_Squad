import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { sharingScopeSchema } from '@/lib/knowledge-sharing';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { kbItemIdSchema } from '@/modules/kb';

// API-163 (CR-026; US-155, FR-174; RULE-158): who else gets a knowledge item.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ kbItemId: string }> };

export const PUT = withApi<Ctx>('PUT /api/v1/kb/items/{kbItemId}/sharing', async (request, ctx, route) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'knowledge-sharing', rule: RATE_LIMITS.knowledgeSharing },
  });
  const id = parseWith(kbItemIdSchema, (await route.params).kbItemId, ctx.locale);
  const body = await parseJsonBody(request, sharingScopeSchema, { locale: ctx.locale });
  return jsonResponse(await container().kb.setSharing(user.accountId, id, body));
});
