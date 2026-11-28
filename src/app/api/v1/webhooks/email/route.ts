import { container } from '@/app/_server/container';
import { verifySvix } from '@/lib/crypto/request-signature';
import { AppError } from '@/lib/errors';
import { withApi } from '@/lib/http';
import { logger } from '@/lib/logger';
import { readTextCapped } from '@/lib/request';
import { emailEventSchema } from '@/modules/notifications';

// API-101 (US-040; FR-042; RULE-046, RULE-044, EC-055): Resend events, Svix-signed (≤ 5 min skew).
export const dynamic = 'force-dynamic';

const MAX_BYTES = 256 * 1024;

export const POST = withApi('POST /api/v1/webhooks/email', async (request) => {
  const c = container();
  const secret = c.env.RESEND_WEBHOOK_SECRET;
  const body = await readTextCapped(request, MAX_BYTES);
  if (
    !secret ||
    body === null ||
    !verifySvix(secret, {
      id: request.headers.get('svix-id'),
      timestamp: request.headers.get('svix-timestamp'),
      signature: request.headers.get('svix-signature'),
      body,
      now: c.clock.now(),
    })
  ) {
    throw new AppError('WEBHOOK_SIGNATURE_INVALID');
  }
  let json: unknown = null;
  try {
    json = JSON.parse(body);
  } catch {
    // ignored below
  }
  const event = emailEventSchema.safeParse(json);
  if (event.success) await c.notifications.handleEmailEvent(event.data);
  else logger.warn({ event: 'email.webhook_ignored' });
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
});
