import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';

// API-249 (CR-028; US-158; RULE-161, EC-321): opens the workspace of the platform owner, and makes it the first time.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/workspace', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'workspace-open',
    rule: RATE_LIMITS.staffChange,
    platformOwnerAction: 'workspace.open',
  });
  const { accountId } = await container().staff.openWorkspace(staffId, ctx.locale);
  return jsonResponse({ accountId });
});
