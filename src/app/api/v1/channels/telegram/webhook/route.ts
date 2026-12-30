import { container } from '@/app/_server/container';
import { safeEqual } from '@/lib/crypto/hash';
import { AppError } from '@/lib/errors';
import { withApi } from '@/lib/http';
import { logger } from '@/lib/logger';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { readTextCapped } from '@/lib/request';
import { telegramChannelUpdate, telegramUpdateSchema } from '@/modules/channels';

// API-100 (US-041, US-043, US-045; ADR-012): called by Telegram only. The secret token set with setWebhook is
// compared in constant time; then the update is de-duplicated by update_id and queued. Always 200 after
// verification (an update the app does not read is acknowledged and ignored).
export const dynamic = 'force-dynamic';

const MAX_BYTES = 256 * 1024;

export const POST = withApi('POST /api/v1/channels/telegram/webhook', async (request) => {
  const c = container();
  const secret = c.env.TELEGRAM_WEBHOOK_SECRET;
  const given = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!secret || !safeEqual(given, secret)) throw new AppError('WEBHOOK_SIGNATURE_INVALID');
  await enforceRateLimit(c.globalDb, 'webhook:telegram', RATE_LIMITS.telegramWebhook, c.clock);
  // TD-052: the body is read only up to the cap; a larger update is acknowledged and ignored.
  const body = await readTextCapped(request, MAX_BYTES);
  let json: unknown = null;
  try {
    json = body === null ? null : JSON.parse(body);
  } catch {
    // ignored below
  }
  const update = telegramUpdateSchema.safeParse(json);
  const message = update.success ? telegramChannelUpdate(update.data) : null;
  if (message) await c.channels.receive(message);
  if (!update.success) logger.warn({ event: 'telegram.update_ignored' });
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
});
