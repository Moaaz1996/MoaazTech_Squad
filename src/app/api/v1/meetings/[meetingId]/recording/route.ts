import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { meetingIdSchema } from '@/modules/meetings';

// API-272 (US-175; RULE-178, FR-195): the parts of the recording with their text and addresses that live one hour.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ meetingId: string }> };

export const GET = withApi<Ctx>('GET /api/v1/meetings/{meetingId}/recording', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
  return jsonResponse(await container().meetings.recording(user.accountId, id));
});
