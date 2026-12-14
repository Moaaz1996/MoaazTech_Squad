import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { exportIdSchema } from '@/modules/privacy';

// API-116 (US-094; FR-110; RULE-086; EC-099, EC-100; CR-016): cancels an export that is queued or building and at
// least 3 minutes old. Anything else is 409 CONFLICT and nothing changes. No re-authentication (owner decision Q-7):
// cancelling harms nothing. A cancelled request still counts towards the 3 exports per day.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ exportId: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/privacy/exports/{exportId}/cancel',
  async (request, ctx, route) => {
    const user = await requireOwner(request, {
      rateLimit: { bucket: 'cancel-export', rule: RATE_LIMITS.cancelExport },
    });
    const id = parseWith(exportIdSchema, (await route.params).exportId, ctx.locale);
    return jsonResponse(await container().dataRights.cancelExport(user.accountId, id));
  },
);
