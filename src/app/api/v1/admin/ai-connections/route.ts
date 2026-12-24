import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';

// API-234 (CR-022; US-139; RULE-142, EC-271): the platform's own AI connections, platform owner only, never a key.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/ai-connections', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'platform-ai',
    platformOwnerAction: 'platform_ai.view',
  });
  return jsonResponse({ items: await container().platformAi.list(staffId) });
});
