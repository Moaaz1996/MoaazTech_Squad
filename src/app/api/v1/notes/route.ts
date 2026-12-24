import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { parseJsonBody, parseSearchParams } from '@/lib/validation';
import { createNoteSchema, listNotesQuerySchema } from '@/modules/coordinator';

// API-079 / API-080 (US-032): list or search notes; create one (typed or a confirmed voice transcript).
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/notes', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const query = parseSearchParams(new URL(request.url), listNotesQuerySchema, ctx.locale);
  return jsonResponse(await container().coordinator.listNotes(user.accountId, query));
});

export const POST = withApi('POST /api/v1/notes', async (request, ctx) => {
  const user = await requireCoordinator(request);
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, createNoteSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.coordinator.createNote(user.accountId, body) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
