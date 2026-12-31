import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { appActionConfirmSchema, appIdSchema } from '@/modules/apps';

// API-266 (CR-035, US-150; RULE-153, EC-297..EC-300): the only request that changes something at Microsoft or Google.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ actionId: string }> };

export const POST = withApi<Params>(
  'POST /api/v1/app-actions/{actionId}/confirm',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(appIdSchema, (await params).actionId, ctx.locale);
    const { version, answer } = await parseJsonBody(request, appActionConfirmSchema, { locale: ctx.locale });
    return jsonResponse(
      await container().apps.confirm(user, id, version, requestMeta(request), { answer, locale: ctx.locale }),
    );
  },
);
