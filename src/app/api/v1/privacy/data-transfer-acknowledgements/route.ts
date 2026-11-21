import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody } from '@/lib/validation';
import { transferAckRequestSchema } from '@/modules/privacy';

// API-022 / API-023 (US-005, RULE-012, RULE-061)
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/privacy/data-transfer-acknowledgements', async (request) => {
  const user = await requireOwner(request);
  return jsonResponse(await container().notices.list(user.accountId));
});

export const POST = withApi('POST /api/v1/privacy/data-transfer-acknowledgements', async (request, ctx) => {
  const user = await requireOwner(request);
  const body = await parseJsonBody(request, transferAckRequestSchema, { locale: ctx.locale });
  return jsonResponse(
    await container().notices.acknowledge(user.accountId, body.provider, body.noticeVersion),
    {
      status: 201,
    },
  );
});
