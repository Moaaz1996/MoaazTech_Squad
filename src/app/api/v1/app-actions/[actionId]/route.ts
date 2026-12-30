import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { appActionPatchSchema, appIdSchema } from '@/modules/apps';

// API-265 (CR-035, US-150; RULE-153): read, correct or discard a card. Nothing here reaches Microsoft or Google.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ actionId: string }> };

export const GET = withApi<Params>('GET /api/v1/app-actions/{actionId}', async (request, ctx, { params }) => {
  const user = await requireOwner(request);
  const id = parseWith(appIdSchema, (await params).actionId, ctx.locale);
  return jsonResponse(await container().apps.getCard(user.accountId, id));
});

export const PATCH = withApi<Params>(
  'PATCH /api/v1/app-actions/{actionId}',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(appIdSchema, (await params).actionId, ctx.locale);
    const body = await parseJsonBody(request, appActionPatchSchema, { locale: ctx.locale });
    return jsonResponse(await container().apps.editCard(user.accountId, id, body));
  },
);

export const DELETE = withApi<Params>(
  'DELETE /api/v1/app-actions/{actionId}',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(appIdSchema, (await params).actionId, ctx.locale);
    return jsonResponse(await container().apps.discard(user.accountId, id));
  },
);
