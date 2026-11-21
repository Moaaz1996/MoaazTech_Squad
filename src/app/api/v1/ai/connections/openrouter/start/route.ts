import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { appOrigin } from '@/lib/request';
import { parseJsonBody } from '@/lib/validation';
import { openRouterStartSchema } from '@/modules/ai';

// API-016 (US-003, RULE-012, RULE-049): PKCE S256, state bound to the session, valid 10 minutes.
export const dynamic = 'force-dynamic';

export const POST = withApi('POST /api/v1/ai/connections/openrouter/start', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  await c.auth.assertRecentReauth(user, request.headers.get('x-reauth-token'));
  const body = await parseJsonBody(request, openRouterStartSchema, { locale: ctx.locale });
  const callback =
    c.env.OPENROUTER_CALLBACK_URL ??
    `${appOrigin(request, c.env.NEXT_PUBLIC_APP_URL)}/api/v1/ai/connections/openrouter/callback`;
  return jsonResponse(await c.ai.startOpenRouter(user, body, callback));
});
