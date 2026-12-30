import { appRedirectUri } from '@/app/_server/apps';
import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { appIdSchema, appWindowSchema } from '@/modules/apps';

// API-262 for Google (CR-035, US-148; RULE-150): the address of Google's own window to choose files. The way back is API-259.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export const POST = withApi<Params>(
  'POST /api/v1/apps/{connectionId}/files/window',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const id = parseWith(appIdSchema, (await params).id, ctx.locale);
    const { place } = await parseJsonBody(request, appWindowSchema, { locale: ctx.locale });
    return jsonResponse(
      await container().apps.window(
        user,
        id,
        place,
        (provider) => appRedirectUri(request, provider),
        ctx.locale,
      ),
    );
  },
);
