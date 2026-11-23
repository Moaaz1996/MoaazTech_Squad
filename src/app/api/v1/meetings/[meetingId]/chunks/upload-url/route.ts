import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { chunkUploadSchema, meetingIdSchema } from '@/modules/meetings';

// API-084 (US-035; RULE-034): signed PUT for the next 5-minute chunk.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ meetingId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/meetings/{meetingId}/chunks/upload-url',
  async (request, ctx, route) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'chunk-upload', rule: RATE_LIMITS.chunkUpload },
    });
    const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
    const body = await parseJsonBody(request, chunkUploadSchema, { locale: ctx.locale });
    return jsonResponse(await container().meetings.chunkUploadUrl(user.accountId, id, body), { status: 201 });
  },
);
