import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { sharingScopeSchema } from '@/lib/knowledge-sharing';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { documentIdSchema } from '@/modules/documents';

// API-164 (CR-026; US-155, FR-174; RULE-158, RULE-126): who else gets a knowledge file and everything taken from it.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ documentId: string }> };

export const PUT = withApi<Ctx>('PUT /api/v1/documents/{documentId}/sharing', async (request, ctx, route) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'knowledge-sharing', rule: RATE_LIMITS.knowledgeSharing },
  });
  const id = parseWith(documentIdSchema, (await route.params).documentId, ctx.locale);
  const body = await parseJsonBody(request, sharingScopeSchema, { locale: ctx.locale });
  return jsonResponse(await container().documents.setSharing(user.accountId, id, body));
});
