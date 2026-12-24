import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { invitationCreateSchema } from '@/modules/members';

// API-152 (CR-020 C2b; US-107): open invitations. API-153 (US-107, FR-123; RULE-108, RULE-124, EC-186, EC-189, EC-190):
// invite one person by e-mail; the link is only in the e-mail.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/account/invitations', async (request) => {
  const user = await requireOwner(request, { rateLimit: { bucket: 'members', rule: RATE_LIMITS.members } });
  return jsonResponse(await container().members.invitations(user));
});

export const POST = withApi('POST /api/v1/account/invitations', async (request, ctx) => {
  const user = await requireOwner(request, { rateLimit: { bucket: 'invite', rule: RATE_LIMITS.invite } });
  const c = container();
  const key = readIdempotencyKey(request);
  const body = await parseJsonBody(request, invitationCreateSchema, { locale: ctx.locale });
  const result = await withIdempotency(
    c.db,
    { accountId: user.accountId, key, requestHash: requestHash(body), clock: c.clock },
    async () => ({ status: 201, body: await c.members.invite(user, body, requestMeta(request)) }),
  );
  return jsonResponse(result.body, { status: result.status });
});
