import { z } from 'zod';

import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';

// API-107 (US-012, US-022; RULE-064): restore a KB item or document within 30 days (410 GONE after).
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ itemType: string; itemId: string }> };

const paramsSchema = z.strictObject({
  itemType: z.enum(['kb_item', 'document', 'note', 'task', 'meeting']),
  itemId: z.uuid(),
});

export const POST = withApi<Ctx>(
  'POST /api/v1/trash/{itemType}/{itemId}/restore',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const { itemType, itemId } = parseWith(paramsSchema, await route.params, ctx.locale);
    await container().trash.restore(user.accountId, itemType, itemId);
    return new Response(null, { status: 204 });
  },
);
