import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { meetingIdSchema } from '@/modules/meetings';

// API-273 (US-176; RULE-180): prepare the minutes again, only after the preparation failed.
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

type Ctx = { params: Promise<{ meetingId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/meetings/{meetingId}/mom/retry',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
    return jsonResponse(await container().meetings.retryMom(user.accountId, id), { status: 202 });
  },
);
