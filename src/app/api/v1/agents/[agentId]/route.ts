import { catalogueOnly, catalogueOnlyError } from '@/app/_server/catalogue-only';
import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { agentIdSchema, updateAgentSchema } from '@/modules/agents';

// API-028 / API-029 (US-009, US-010, US-143; RULE-068, RULE-146, EC-058, EC-276, EC-278); API-030 is closed (RULE-114)
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ agentId: string }> };

const CATALOGUE_FIELDS = ['nameEn', 'nameAr', 'aliases', 'roleEn', 'roleAr', 'instructions'];

export const GET = withApi<Ctx>('GET /api/v1/agents/{agentId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
  return jsonResponse(await container().agents.get(user.accountId, id));
});

export const PATCH = withApi<Ctx>('PATCH /api/v1/agents/{agentId}', async (request, ctx, route) => {
  const user = await requireOwner(request);
  const id = parseWith(agentIdSchema, (await route.params).agentId, ctx.locale);
  const raw: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  if (raw !== null && typeof raw === 'object' && CATALOGUE_FIELDS.some((field) => field in raw)) {
    throw catalogueOnlyError();
  }
  const body = await parseJsonBody(request, updateAgentSchema, { locale: ctx.locale });
  return jsonResponse(await container().agents.update(user.accountId, id, body));
});

export const DELETE = catalogueOnly('DELETE /api/v1/agents/{agentId}');
