import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';

// API-238 (CR-022; US-139; RULE-142, RULE-116): customers' AI connections as totals per provider.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/ai-connections/customers', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'customer-ai-connections',
    permission: 'accounts.view',
  });
  return jsonResponse(await container().staff.customerConnections(staffId));
});
