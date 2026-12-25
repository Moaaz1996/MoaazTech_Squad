import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseSearchParams, parseWith } from '@/lib/validation';
import { knowledgeGrantQuerySchema, knowledgeIdSchema } from '@/modules/staff';

// API-177 (CR-020 C3; US-123; RULE-130, EC-228): a download link of five minutes for one knowledge file. Any other id is refused and logged.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ documentId: string }> };

export const GET = withApi<Ctx>(
  'GET /api/v1/staff/knowledge/documents/{documentId}',
  async (request, ctx, route) => {
    const { staffId, sessionId } = await requireStaff(request, ctx, {
      bucket: 'knowledge-file',
      rule: RATE_LIMITS.staffChange,
      platformOwnerAction: 'knowledge.open',
    });
    const documentId = parseWith(knowledgeIdSchema, (await route.params).documentId, ctx.locale);
    const { grantId } = parseSearchParams(new URL(request.url), knowledgeGrantQuerySchema, ctx.locale);
    const call = { staffId, sessionId, requestId: ctx.requestId };
    return jsonResponse(await container().staffKnowledge.file(call, grantId, documentId));
  },
);
