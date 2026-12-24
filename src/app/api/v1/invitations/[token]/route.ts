import { container } from '@/app/_server/container';
import { limitByIp } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { invitationTokenSchema } from '@/modules/members';

// API-139 (CR-020 C2b; US-107; RULE-108, EC-187, EC-188, EC-191): what the page of an invitation link shows. The token is
// a secret: the log names the route, never the path (SEC-077 b).
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };

export const GET = withApi<Ctx>('GET /api/v1/invitations/{token}', async (request, ctx, route) => {
  await limitByIp(request, 'invitation', RATE_LIMITS.invitationPreview);
  const token = parseWith(invitationTokenSchema, (await route.params).token, ctx.locale);
  return jsonResponse(await container().members.preview(token), {
    headers: { 'Referrer-Policy': 'no-referrer' },
  });
});
