import { z } from 'zod';

import { container } from '@/app/_server/container';
import { verifyStandardWebhook } from '@/lib/crypto/request-signature';
import { AppError } from '@/lib/errors';
import { jsonResponse, withApi } from '@/lib/http';
import { logger } from '@/lib/logger';
import { readTextCapped } from '@/lib/request';

// API-123 (CR-017; C-15, C-16, SEC-019; RULE-089): Supabase Auth's Send Email Hook. Standard Webhooks signature
// (SUPABASE_AUTH_HOOK_SECRET). Every e-mail that would let someone in is refused (403 with the hook error object),
// so Supabase sends nothing; notification types are accepted (200 {}). Without the secret every call is refused
// with 401 (Supabase then sends nothing either). Only the action type and the outcome are logged: the payload holds
// Supabase's own one-time token and link, which are never read into a log, a response or the database (RULE-094).
export const dynamic = 'force-dynamic';

const MAX_BYTES = 64 * 1024;

const payloadSchema = z.object({
  user: z.looseObject({ id: z.uuid().optional() }).optional(),
  email_data: z.looseObject({ email_action_type: z.string().max(100) }),
});

const REFUSAL = {
  error: { http_code: 403, message: 'This e-mail is not sent. Sign in through the app.' },
} as const;

export const POST = withApi('POST /api/v1/webhooks/auth-email', async (request) => {
  const c = container();
  const secret = c.env.SUPABASE_AUTH_HOOK_SECRET;
  const body = await readTextCapped(request, MAX_BYTES);
  if (
    !secret ||
    body === null ||
    !verifyStandardWebhook(secret, {
      id: request.headers.get('webhook-id'),
      timestamp: request.headers.get('webhook-timestamp'),
      signature: request.headers.get('webhook-signature'),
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
    // refused below
  }
  const parsed = payloadSchema.safeParse(json);
  const action = parsed.success ? parsed.data.email_data.email_action_type : 'unknown';
  const outcome = parsed.success
    ? await c.auth.handleProviderEmail(parsed.data.user?.id, action)
    : ('refused' as const);
  logger.info({
    event: 'auth_hook.email',
    action: /^[a-z_]{1,64}$/.test(action) ? action : 'unknown',
    outcome,
  });
  return outcome === 'accepted' ? jsonResponse({}) : jsonResponse(REFUSAL, { status: 403 });
});
