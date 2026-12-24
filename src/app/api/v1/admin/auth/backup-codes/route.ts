import { container } from '@/app/_server/container';
import { requireStaff, staffMeta } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-221 / API-222 (CR-020 C3; US-133, US-134; RULE-136): how many codes are left; a new set after password and code.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/auth/backup-codes', async (request, ctx) =>
  jsonResponse(
    await container().staffAuth.backupCodeStatus(
      await requireStaff(request, ctx, { bucket: 'backup-codes-status' }),
    ),
  ),
);

export const POST = withApi('POST /api/v1/admin/auth/backup-codes', async (request, ctx) => {
  const user = await requireStaff(request, ctx, { bucket: 'backup-codes', rule: RATE_LIMITS.staffSecurity });
  const reauthToken = request.headers.get('x-reauth-token');
  return jsonResponse(await container().staffAuth.newBackupCodes(user, reauthToken, staffMeta(request, ctx)));
});
