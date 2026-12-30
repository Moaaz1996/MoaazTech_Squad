import { appRedirectUri } from '@/app/_server/apps';
import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { parseJsonBody, parseWith } from '@/lib/validation';
import { appProviderSchema, appStartSchema } from '@/modules/apps';

// API-258 (CR-035, US-147; RULE-149, RULE-012): a fresh confirmation of the own login, the agreement, then the address of
// Microsoft or Google. PKCE, one-time state bound to the session, 10 minutes.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export const POST = withApi<Params>(
  'POST /api/v1/apps/{provider}/start',
  async (request, ctx, { params }) => {
    const user = await requireOwner(request);
    const c = container();
    await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
    const provider = parseWith(appProviderSchema, (await params).id, ctx.locale);
    const body = await parseJsonBody(request, appStartSchema, { locale: ctx.locale });
    return jsonResponse(
      await c.apps.start(user, provider, body, appRedirectUri(request, provider), ctx.locale),
    );
  },
);
