import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { messagesFor } from '@/lib/i18n/messages';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-210 (US-126, FR-145; RULE-131): the platform's web searches of this month, for the owner and the admins of the account.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/account/search-usage', async (request, ctx) => {
  await requireOwner(request, { rateLimit: { bucket: 'members', rule: RATE_LIMITS.members } });
  const usage = await container().usageStats.searches();
  return jsonResponse({ ...usage, definition: messagesFor(ctx.locale).usage.searchDefinition });
});
