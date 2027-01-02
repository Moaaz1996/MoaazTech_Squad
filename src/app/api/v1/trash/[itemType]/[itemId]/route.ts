import { z } from 'zod';

import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { parseWith } from '@/lib/validation';

// API-274 (CR-038; US-177, FR-198; RULE-181, EC-365, EC-366): one item of the Trash is deleted for good at once.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ itemType: string; itemId: string }> };

const paramsSchema = z.strictObject({
  itemType: z.enum(['thread', 'kb_item', 'document', 'note', 'task', 'meeting', 'report']),
  itemId: z.uuid(),
});

export const DELETE = withApi<Ctx>(
  'DELETE /api/v1/trash/{itemType}/{itemId}',
  async (request, ctx, route) => {
    const user = await requireOwner(request);
    const { itemType, itemId } = parseWith(paramsSchema, await route.params, ctx.locale);
    await container().trash.deleteForGood(user.accountId, itemType, itemId);
    return new Response(null, { status: 204 });
  },
);
