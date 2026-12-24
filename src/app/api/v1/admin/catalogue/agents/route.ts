import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { catalogueAgentCreateSchema } from '@/modules/catalogue';

// API-187, API-188 (US-113; RULE-114): the agents of the platform; a new one starts as a draft, switched off.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/admin/catalogue/agents', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'catalogue',
    permission: 'catalogue.manage',
  });
  return jsonResponse({ items: await container().catalogue.list(staffId) });
});

export const POST = withApi('POST /api/v1/admin/catalogue/agents', async (request, ctx) => {
  const { staffId } = await requireStaff(request, ctx, {
    bucket: 'catalogue-draft',
    rule: RATE_LIMITS.catalogueDraft,
    permission: 'catalogue.manage',
  });
  const body = await parseJsonBody(request, catalogueAgentCreateSchema, { locale: ctx.locale });
  const { requestId, locale } = ctx;
  return jsonResponse(await container().catalogue.create({ staffId, requestId, locale }, body), {
    status: 201,
  });
});
