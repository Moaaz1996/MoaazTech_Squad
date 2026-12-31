import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams, parseWith } from '@/lib/validation';
import { chunkSeqSchema, completeChunkQuerySchema, meetingIdSchema } from '@/modules/meetings';

// API-085 (US-035, US-036; RULE-034): the chunk is uploaded; its transcription is queued.
// CR-037 (RULE-176): `?kind=video` for the video of the same part.
export const dynamic = 'force-dynamic';
// Transcription of the chunk runs after the response.
export const maxDuration = 300;

type Ctx = { params: Promise<{ meetingId: string; seq: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/meetings/{meetingId}/chunks/{seq}/complete',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const params = await route.params;
    const id = parseWith(meetingIdSchema, params.meetingId, ctx.locale);
    const seq = parseWith(chunkSeqSchema, params.seq, ctx.locale);
    const { kind } = parseSearchParams(new URL(request.url), completeChunkQuerySchema, ctx.locale);
    return jsonResponse(await container().meetings.completeChunk(user.accountId, id, seq, kind), {
      status: 202,
    });
  },
);
