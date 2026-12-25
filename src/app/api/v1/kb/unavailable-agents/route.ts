import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { lostKnowledgeSchema } from '@/lib/knowledge-sharing';
import { parseJsonBody } from '@/lib/validation';

// API-247 (DEV-256; US-155, FR-174; RULE-158, EC-312): keep or delete the own knowledge of agents that are not available any more.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/kb/unavailable-agents', async (request, ctx) => {
  await requireOwner(request);
  const body = await parseJsonBody(request, lostKnowledgeSchema, { locale: ctx.locale });
  await container().kb.answerLostKnowledge(body);
  return new Response(null, { status: 204 });
});
