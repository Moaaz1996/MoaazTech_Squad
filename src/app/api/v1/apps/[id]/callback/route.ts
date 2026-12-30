import { appRedirectUri } from '@/app/_server/apps';
import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { withApi } from '@/lib/http';
import { appOrigin } from '@/lib/request';
import { parseWith } from '@/lib/validation';
import { appCallbackSchema, appProviderSchema, type LinkAnswer } from '@/modules/apps';

// API-259 (CR-035, US-147; EC-290, EC-291): Microsoft or Google sends the browser back. The answer is the settings page
// with a result, or the page the person came from with the chosen files; codes and texts of the provider stay out of it.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export const GET = withApi<Params>(
  'GET /api/v1/apps/{provider}/callback',
  async (request, ctx, { params }) => {
    // The state was made for this account and session and works once (SEC-103).
    const user = await requireOwner(request, { openedByBrowser: true });
    const c = container();
    const provider = parseWith(appProviderSchema, (await params).id, ctx.locale);
    const answer = appCallbackSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const done: LinkAnswer = answer.success
      ? await c.apps.complete(
          user,
          provider,
          answer.data,
          appRedirectUri(request, provider),
          requestMeta(request),
        )
      : { result: 'failed' };
    // Files that were chosen in Google's window: back to Knowledge or the conversation, where the person adds them.
    const path =
      'result' in done
        ? `settings/apps?result=${done.result}&app=${provider}`
        : `${done.place === 'knowledge' ? 'knowledge' : `chat/${done.place}`}?app=${done.connectionId}&files=${done.picked.map(encodeURIComponent).join()}`;
    const page = new URL(
      `/${done.locale ?? ctx.locale}/${path}`,
      appOrigin(request, c.env.NEXT_PUBLIC_APP_URL),
    );
    return new Response(null, {
      status: 303,
      headers: { location: page.toString(), 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
    });
  },
);
