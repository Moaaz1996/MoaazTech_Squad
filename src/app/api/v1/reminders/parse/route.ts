import { container } from '@/app/_server/container';
import { requireCoordinator } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { parseReminderSchema } from '@/modules/coordinator';

// API-069 (US-033; RULE-030, RULE-032, RULE-053): interpretation to confirm; nothing is saved.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/reminders/parse', async (request, ctx) => {
  const user = await requireCoordinator(request, {
    rateLimit: { bucket: 'reminder-parse', rule: RATE_LIMITS.parseReminder },
  });
  const body = await parseJsonBody(request, parseReminderSchema, { locale: ctx.locale });
  return jsonResponse(await container().coordinator.parse(user.accountId, body.text, ctx.locale, body.entry));
});
