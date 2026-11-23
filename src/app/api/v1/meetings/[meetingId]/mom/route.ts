import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { meetingIdSchema, momSchema } from '@/modules/meetings';

// API-089 (US-037; RULE-035): save the edited Minutes of Meeting (no longer a draft).
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ meetingId: string }> };

export const PUT = withApi<Ctx>('PUT /api/v1/meetings/{meetingId}/mom', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
  const body = await parseJsonBody(request, momSchema, { locale: ctx.locale });
  return jsonResponse(await container().meetings.saveMom(user.accountId, id, body));
});
