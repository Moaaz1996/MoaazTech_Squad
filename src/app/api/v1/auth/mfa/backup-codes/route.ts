import { container } from '@/app/_server/container';
import { requestMeta, requireLogin } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-219 / API-220 (CR-020 rev 3c; US-133, FR-150, RULE-136): how many backup codes are left; a new set, shown once,
// after password and code (API-007, `X-Reauth-Token`).
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/auth/mfa/backup-codes', async (request) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'backup-codes-status', rule: RATE_LIMITS.backupCodeStatus },
  });
  return jsonResponse(await container().auth.backupCodeStatus(user.userId));
});

export const POST = withApi('POST /api/v1/auth/mfa/backup-codes', async (request) => {
  const user = await requireLogin(request, {
    rateLimit: { bucket: 'backup-codes', rule: RATE_LIMITS.authenticatorSwitch },
  });
  const reauthToken = request.headers.get('x-reauth-token');
  return jsonResponse(await container().auth.newBackupCodes(user, reauthToken, requestMeta(request)));
});
