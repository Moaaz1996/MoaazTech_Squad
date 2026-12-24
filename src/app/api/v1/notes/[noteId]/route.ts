import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { idSchema, updateNoteSchema } from '@/modules/coordinator';

// API-081 / API-082 (US-032; RULE-064): edit a note; move it to the Trash.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ noteId: string }> };

export const PATCH = withApi<Ctx>('PATCH /api/v1/notes/{noteId}', async (request, ctx, route) => {
  const user = await requireCoordinator(request);
  const id = parseWith(idSchema, (await route.params).noteId, ctx.locale);
  const body = await parseJsonBody(request, updateNoteSchema, { locale: ctx.locale });
  return jsonResponse(await container().coordinator.updateNote(user.accountId, id, body.body));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/notes/{noteId}', async (request, ctx, route) => {
  const user = await requireCoordinator(request);
  const id = parseWith(idSchema, (await route.params).noteId, ctx.locale);
  await container().coordinator.trashNote(user.accountId, id);
  return new Response(null, { status: 204 });
});
