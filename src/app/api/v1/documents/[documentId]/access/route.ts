import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { documentIdSchema, knowledgeAccessSchema } from '@/modules/documents';

// API-110 / API-111 (US-059, FR-096; RULE-076, CR-009): which agents may use a knowledge file; a change applies
// to every item taken from it and to its pending suggestions in one transaction.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ documentId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/documents/{documentId}/access', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(documentIdSchema, (await route.params).documentId, ctx.locale);
  return jsonResponse(await container().documents.getAccess(user.accountId, id));
});

export const PUT = withApi<Ctx>('PUT /api/v1/documents/{documentId}/access', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(documentIdSchema, (await route.params).documentId, ctx.locale);
  const body = await parseJsonBody(request, knowledgeAccessSchema, { locale: ctx.locale });
  return jsonResponse(await container().documents.setAccess(user.accountId, id, body));
});
