import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams, parseWith } from '@/lib/validation';
import { knowledgeGrantQuerySchema, knowledgeIdSchema } from '@/modules/staff';

// API-176 (CR-020 C3; US-123; RULE-130, EC-228): one knowledge item, as text. Any other id is refused and logged.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ itemId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/staff/knowledge/items/{itemId}', async (request, ctx, route) => {
  const { staffId, sessionId } = await requireStaff(request, ctx, {
    bucket: 'knowledge-read',
    platformOwnerAction: 'knowledge.open',
  });
  const itemId = parseWith(knowledgeIdSchema, (await route.params).itemId, ctx.locale);
  const { grantId } = parseSearchParams(new URL(request.url), knowledgeGrantQuerySchema, ctx.locale);
  const call = { staffId, sessionId, requestId: ctx.requestId };
  return jsonResponse(await container().staffKnowledge.item(call, grantId, itemId));
});
