import { container } from '@/app/_server/container';
import { requireStaff } from '@/app/_server/staff';
import { jsonResponse, withApi } from '@/lib/http';
import { RATE_LIMITS } from '@/lib/rate-limit';
import { parseJsonBody } from '@/lib/validation';
import { knowledgeAccessSchema } from '@/modules/staff';

// API-174 (CR-020 C3; US-123; RULE-130, ADR-028): the platform owner opens the knowledge of one account for 15 minutes, with a
// reason and after the password and app code once more. No permission gives this to anybody else (EC-227).
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/admin/knowledge-access', async (request, ctx) => {
  const user = await requireStaff(request, ctx, {
    bucket: 'knowledge-start',
    rule: RATE_LIMITS.staffKnowledgeStart,
    platformOwnerAction: 'knowledge.open',
  });
  const { accountId, reason } = await parseJsonBody(request, knowledgeAccessSchema, { locale: ctx.locale });
  const { staffAuth, staffKnowledge } = container();
  await staffAuth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const call = { staffId: user.staffId, sessionId: user.sessionId, requestId: ctx.requestId };
  return jsonResponse(await staffKnowledge.start(call, accountId, reason), { status: 201 });
});
