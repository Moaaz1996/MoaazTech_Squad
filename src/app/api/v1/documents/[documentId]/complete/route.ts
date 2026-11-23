import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { documentIdSchema } from '@/modules/documents';

// API-047 (US-019, US-046; RULE-011, RULE-073, EC-021, EC-022, EC-062): checks and extraction start.
export const dynamic = 'force-dynamic';
// Extraction runs after the response (PDF parsing, image text through the AI model).
export const maxDuration = 120;

type Ctx = { params: Promise<{ documentId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/documents/{documentId}/complete',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const id = parseWith(documentIdSchema, (await route.params).documentId, ctx.locale);
    return jsonResponse(await container().documents.complete(user.accountId, id), { status: 202 });
  },
);
