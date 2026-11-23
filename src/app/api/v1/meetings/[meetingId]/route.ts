import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { meetingIdSchema, updateMeetingSchema } from '@/modules/meetings';

// API-088 / API-091 / API-092 (US-035..US-037; RULE-036, RULE-064): meeting with transcript, summary and MoM;
// rename or keep the audio; move to the Trash.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ meetingId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/meetings/{meetingId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
  return jsonResponse(await container().meetings.get(user.accountId, id));
});

export const PATCH = withApi<Ctx>('PATCH /api/v1/meetings/{meetingId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
  const body = await parseJsonBody(request, updateMeetingSchema, { locale: ctx.locale });
  return jsonResponse(await container().meetings.update(user.accountId, id, body));
});

export const DELETE = withApi<Ctx>('DELETE /api/v1/meetings/{meetingId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
  await container().meetings.trash(user.accountId, id);
  return new Response(null, { status: 204 });
});
