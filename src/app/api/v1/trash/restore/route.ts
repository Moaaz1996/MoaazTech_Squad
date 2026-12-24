import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { assertAdmin } from '@/lib/account-role';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { bulkRestoreSchema } from '@/modules/privacy';

// API-115 (CR-012; US-068, FR-107; RULE-082, RULE-064, RULE-075, RULE-077): restore up to 50 Trash items, each on
// its own; one result per distinct item, `200` whenever the request was valid.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/trash/restore', async (request, ctx) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'bulk-restore', rule: RATE_LIMITS.bulkRestore },
  });
  const body = await parseJsonBody(request, bulkRestoreSchema, { locale: ctx.locale });
  // RULE-107: shared knowledge
  if (body.items.some((i) => i.type === 'kb_item' || i.type === 'document')) assertAdmin(user);
  return jsonResponse(await container().trash.restoreMany(user.accountId, body.items));
});
