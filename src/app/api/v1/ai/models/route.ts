import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { listModelsQuerySchema } from '@/modules/ai';

// API-021 (US-010, FR-004, RULE-053): models available through a connection, cached 1 hour per connection.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/ai/models', async (request, ctx) => {
  const user = await requireOwner(request);
  const { connectionId } = parseSearchParams(new URL(request.url), listModelsQuerySchema, ctx.locale);
  return jsonResponse(await container().ai.listModels(user, connectionId));
});
