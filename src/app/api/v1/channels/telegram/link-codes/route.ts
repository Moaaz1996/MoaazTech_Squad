import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-098 (US-041; FR-043; RULE-042): one-time code (10 minutes, single use) and the bot's deep link.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/channels/telegram/link-codes', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'link-code', rule: RATE_LIMITS.linkCode },
  });
  return jsonResponse(await container().channels.createLinkCode(user.accountId), { status: 201 });
});
