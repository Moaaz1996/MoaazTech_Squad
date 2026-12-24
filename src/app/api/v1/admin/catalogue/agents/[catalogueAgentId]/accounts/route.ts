import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { catalogueAccountsSchema, catalogueAgentIdSchema } from '@/modules/catalogue';

// API-192 (US-113; RULE-128, RULE-145): which accounts may use a restricted agent. Platform owner only.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ catalogueAgentId: string }> };

export const PUT = withApi<Ctx>(
  'PUT /api/v1/admin/catalogue/agents/{catalogueAgentId}/accounts',
  async (request, ctx, route) => {
    const { staffId } = await requireStaff(request, ctx, {
      bucket: 'catalogue-draft',
      rule: RATE_LIMITS.catalogueDraft,
      platformOwnerAction: 'catalogue.accounts',
    });
    const { requestId, locale } = ctx;
    const agentId = parseWith(catalogueAgentIdSchema, (await route.params).catalogueAgentId, locale);
    const { accountIds, reason } = await parseJsonBody(request, catalogueAccountsSchema, { locale });
    const call = { staffId, requestId, locale };
    return jsonResponse(await container().catalogue.setAccounts(call, agentId, accountIds, reason));
  },
);
