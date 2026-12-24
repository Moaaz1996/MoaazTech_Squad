import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseWith } from '@/lib/validation';
import { platformAiRoleSchema } from '@/modules/platform-ai';

// API-237 (CR-022; US-139; RULE-142): does the saved key still work? The state follows the answer of the provider.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ role: string }> };

export const POST = withApi<Ctx>(
  'POST /api/v1/admin/ai-connections/{role}/test',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'platform-ai-test',
      rule: RATE_LIMITS.platformAi,
      platformOwnerAction: 'platform_ai.change',
    });
    const role = parseWith(platformAiRoleSchema, (await route.params).role, ctx.locale);
    return jsonResponse(await container().platformAi.test(staffId, role));
  },
);
