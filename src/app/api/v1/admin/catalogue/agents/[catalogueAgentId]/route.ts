import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi, type ApiContext } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseSearchParams, parseWith } from '@/lib/validation';
import {
  catalogueAgentIdSchema,
  catalogueAgentPatchSchema,
  catalogueDecisionSchema,
  catalogueDetailQuerySchema,
} from '@/modules/catalogue';
import type { PlatformOwnerAction } from '@/modules/staff-auth';

// API-240, API-189, API-191 (US-113; RULE-114, RULE-117): one agent with its versions; on or off, open to all or for chosen
// accounts, and delete. Changes: platform owner only.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ catalogueAgentId: string }> };

const agentIdOf = async (route: Ctx, { locale }: ApiContext) =>
  parseWith(catalogueAgentIdSchema, (await route.params).catalogueAgentId, locale);

async function owner(request: Request, ctx: ApiContext, action: PlatformOwnerAction) {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'catalogue-decision',
    rule: RATE_LIMITS.catalogueDecision,
    platformOwnerAction: action,
  });
  return { staffId, requestId: ctx.requestId, locale: ctx.locale };
}

export const GET = withApi<Ctx>(
  'GET /api/v1/admin/catalogue/agents/{catalogueAgentId}',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'catalogue',
      permission: 'catalogue.manage',
    });
    const agentId = await agentIdOf(route, ctx);
    const { version } = parseSearchParams(new URL(request.url), catalogueDetailQuerySchema, ctx.locale);
    return jsonResponse(await container().catalogue.detail(staffId, agentId, version));
  },
);

export const PATCH = withApi<Ctx>(
  'PATCH /api/v1/admin/catalogue/agents/{catalogueAgentId}',
  async (request, ctx, route) => {
    const call = await owner(request, ctx, 'catalogue.change');
    const agentId = await agentIdOf(route, ctx);
    const body = await parseJsonBody(request, catalogueAgentPatchSchema, { locale: ctx.locale });
    return jsonResponse(await container().catalogue.change(call, agentId, body));
  },
);

export const DELETE = withApi<Ctx>(
  'DELETE /api/v1/admin/catalogue/agents/{catalogueAgentId}',
  async (request, ctx, route) => {
    const call = await owner(request, ctx, 'catalogue.delete');
    const agentId = await agentIdOf(route, ctx);
    const { reason } = parseSearchParams(new URL(request.url), catalogueDecisionSchema, ctx.locale);
    await container().catalogue.remove(call, agentId, reason);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
