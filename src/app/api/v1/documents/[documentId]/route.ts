import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { assertAdmin } from '@/lib/account-role';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { documentIdSchema } from '@/modules/documents';

// API-048 / API-050 (US-019; RULE-064): document status; move to the Trash.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ documentId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/documents/{documentId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(documentIdSchema, (await route.params).documentId, ctx.locale);
  return jsonResponse(await container().documents.get(user.accountId, id));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/documents/{documentId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(documentIdSchema, (await route.params).documentId, ctx.locale);
  // RULE-107: knowledge is shared, a chat attachment is the member's own.
  if (user.role === 'member' && (await container().documents.get(user.accountId, id)).purpose === 'knowledge')
    assertAdmin(user);
  await container().documents.trash(user.accountId, id);
  return new Response(null, { status: 204 });
});
