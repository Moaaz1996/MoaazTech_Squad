import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi, type ApiContext } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { platformAiRoleSchema, platformAiSaveSchema } from '@/modules/platform-ai';

// API-235, API-236 (CR-022; US-139; RULE-142, RULE-051, RULE-117): connect, replace or remove one of the platform's own AI
// connections. Platform owner only, after password and app code.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ role: string }> };

async function owner(request: Request, ctx: ApiContext) {
  const user = await requireStaff(request, ctx, {
    bucket: 'platform-ai-change',
    rule: RATE_LIMITS.platformAi,
    platformOwnerAction: 'platform_ai.change',
  });
  await container().staffAuth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  return { staffId: user.staffId, requestId: ctx.requestId };
}

export const PUT = withApi<Ctx>('PUT /api/v1/admin/ai-connections/{role}', async (request, ctx, route) => {
  const call = await owner(request, ctx);
  const role = parseWith(platformAiRoleSchema, (await route.params).role, ctx.locale);
  const body = await parseJsonBody(request, platformAiSaveSchema, { locale: ctx.locale });
  return jsonResponse(await container().platformAi.save(call, role, body));
});

export const DELETE = withApi<Ctx>(
  'DELETE /api/v1/admin/ai-connections/{role}',
  async (request, ctx, route) => {
    const call = await owner(request, ctx);
    const role = parseWith(platformAiRoleSchema, (await route.params).role, ctx.locale);
    await container().platformAi.remove(call, role);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
