import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-118 (CR-017; US-096, FR-112, RULE-091): switch the authenticator app on, step 1. No body, no password, no
// code (owner decision Q-10). Old factors removed, a new QR code each time; nothing changes until API-119.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/enable', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'mfa-enable', rule: RATE_LIMITS.authenticatorSwitch },
  });
  return jsonResponse(await container().auth.startAuthenticator(user));
});
