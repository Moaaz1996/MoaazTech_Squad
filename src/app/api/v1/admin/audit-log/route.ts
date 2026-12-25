import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { parseSearchParams } from '@/lib/validation';
import { auditListQuerySchema } from '@/modules/staff-auth';

// API-184 (CR-020 C3; US-117; RULE-117, NFR-035): what the staff did, newest first. Platform owner only, and only to read.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/audit-log', async (request, ctx) => {
  await requireStaff(request, ctx, { bucket: 'audit-log', platformOwnerAction: 'audit.view' });
  const query = parseSearchParams(new URL(request.url), auditListQuerySchema, ctx.locale);
  return jsonResponse(await container().staffTeam.audit(query));
});
