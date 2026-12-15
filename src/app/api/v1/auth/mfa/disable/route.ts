import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-117 (CR-017; US-096, FR-112, RULE-091): switch the authenticator app off. No body, no password, no code
// (owner decision Q-11); no alert and no session signed out (Q-12), activity entry only. 5/min per session.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/auth/mfa/disable', async (request) => {
  const user = await requireOwner(request, {
    rateLimit: { bucket: 'mfa-disable', rule: RATE_LIMITS.authenticatorSwitch },
  });
  return jsonResponse(await container().auth.disableAuthenticator(user, requestMeta(request)));
});
