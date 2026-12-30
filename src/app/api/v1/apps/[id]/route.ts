import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { appConnectionPatchSchema, appIdSchema } from '@/modules/apps';

// CR-035 (US-147): API-260 agents and switches of a connection, API-261 disconnect.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export const PATCH = withApi<Params>(
  'PATCH /api/v1/apps/{connectionId}',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(appIdSchema, (await params).id, ctx.locale);
    const body = await parseJsonBody(request, appConnectionPatchSchema, { locale: ctx.locale });
    return jsonResponse(await container().apps.change(user.accountId, id, body));
  },
);

export const DELETE = withApi<Params>(
  'DELETE /api/v1/apps/{connectionId}',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(appIdSchema, (await params).id, ctx.locale);
    await container().apps.disconnect(user, id, requestMeta(request));
    return new Response(null, { status: 204 });
  },
);
