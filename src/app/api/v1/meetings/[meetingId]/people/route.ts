import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { AppError } from '@/lib/errors';
import { jsonResponse, withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';
import { MAX_PICTURE_BYTES, meetingIdSchema } from '@/modules/meetings';

// API-275 (CR-039; US-178, FR-199; RULE-182, EC-367..EC-369): the body is one still picture (JPEG) of the shared meeting; the names
// of the people on it are kept, the picture is not.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Ctx = { params: Promise<{ meetingId: string }> };

const invalid = (message: string) =>
  new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'picture', message }] });

export const POST = withApi<Ctx>('POST /api/v1/meetings/{meetingId}/people', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(meetingIdSchema, (await route.params).meetingId, ctx.locale);
  if (Number(request.headers.get('content-length') ?? 0) > MAX_PICTURE_BYTES)
    throw new AppError('PAYLOAD_TOO_LARGE');
  if ((request.headers.get('content-type') ?? '').toLowerCase() !== 'image/jpeg')
    throw invalid('Send a JPEG picture.');
  const picture = new Uint8Array(await request.arrayBuffer());
  if (picture.byteLength > MAX_PICTURE_BYTES) throw new AppError('PAYLOAD_TOO_LARGE');
  if (picture[0] !== 0xff || picture[1] !== 0xd8 || picture[2] !== 0xff)
    throw invalid('Send a JPEG picture.');
  return jsonResponse(await container().meetings.addPeople(user.accountId, id, picture));
});
