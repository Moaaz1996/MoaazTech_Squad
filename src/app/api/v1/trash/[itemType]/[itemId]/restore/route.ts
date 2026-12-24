import { z } from 'zod';

import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { assertAdmin } from '@/lib/account-role';
import { withApi } from '@/lib/http';
import { parseSearchParams, parseWith } from '@/lib/validation';
import { restoreQuerySchema } from '@/modules/documents';

// API-107 (US-012, US-022; RULE-064): restore a KB item or document within 30 days (410 GONE after).
// ENH-005 (DEV-104): a document whose name is now used by a live document answers 409 DOCUMENT_NAME_EXISTS;
// `?replace=true` moves that live document to the Trash and restores this one.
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
    if (itemType === 'kb_item' || itemType === 'document') assertAdmin(user); // RULE-107: shared knowledge
    const query = parseSearchParams(new URL(request.url), restoreQuerySchema, ctx.locale);
    await container().trash.restore(user.accountId, itemType, itemId, { replace: query.replace === 'true' });
    return new Response(null, { status: 204 });
  },
);
