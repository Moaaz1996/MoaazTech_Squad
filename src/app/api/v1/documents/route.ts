import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { listDocumentsQuerySchema } from '@/modules/documents';

// API-049 (US-019, US-046): documents, newest first.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/documents', async (request, ctx) => {
  const user = await requireOwner(request);
  const query = parseSearchParams(new URL(request.url), listDocumentsQuerySchema, ctx.locale);
  return jsonResponse(await container().documents.list(user.accountId, query));
});
