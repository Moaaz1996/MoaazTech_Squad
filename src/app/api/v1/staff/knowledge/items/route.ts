import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { knowledgeListQuerySchema } from '@/modules/staff';

// API-175 (CR-020 C3; US-123; RULE-130): titles of knowledge items and names of knowledge files, under a grant of API-174.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/staff/knowledge/items', async (request, ctx) => {
  const { staffId, sessionId } = await requireStaff(request, ctx, {
    bucket: 'knowledge-read',
    platformOwnerAction: 'knowledge.open',
  });
  const query = parseSearchParams(new URL(request.url), knowledgeListQuerySchema, ctx.locale);
  const { requestId } = ctx;
  return jsonResponse(await container().staffKnowledge.list({ staffId, sessionId, requestId }, query));
});
