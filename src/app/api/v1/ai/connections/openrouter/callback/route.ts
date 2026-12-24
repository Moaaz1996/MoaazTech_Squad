import { container } from '@/app/_server/container';
import { requestMeta, requireOwner } from '@/app/_server/guards';
import { AppError, toProblem } from '@/lib/errors';
import { withApi } from '@/lib/http';
import type { Locale } from '@/lib/i18n/config';
import { directionOf } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';
import { parseSearchParams } from '@/lib/validation';
import { openRouterCallbackSchema } from '@/modules/ai';

// API-017 (US-003, RULE-050, RULE-051): OpenRouter redirects the browser here with ?state=…&code=….
// The browser gets a small HTML page (no code or key in it) that links back to AI settings. Errors keep the
// contract's status codes; clients that do not accept HTML get problem+json as usual.
export const dynamic = 'force-dynamic';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function page(locale: Locale, status: number, title: string, body: string): Response {
  const t = messagesFor(locale).aiSettings;
  const back = `/${locale}/settings/ai`;
  const html = `<!doctype html><html lang="${locale}" dir="${directionOf(locale)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="font-family:system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem">
<main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p><p><a href="${back}">${escapeHtml(t.backToSettings)}</a></p></main>
</body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export const GET = withApi('GET /api/v1/ai/connections/openrouter/callback', async (request, ctx) => {
  const wantsHtml = (request.headers.get('accept') ?? '').includes('text/html');
  const t = messagesFor(ctx.locale).aiSettings;
  try {
    // The `state` was issued for this account and session and works once (EC-184: another open account finds none).
    const user = await requireOwner(request, { openedByBrowser: true });
    const url = new URL(request.url);
    if (!url.searchParams.get('code')) {
      // TC-011: the owner cancelled on OpenRouter, nothing is saved.
      throw new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'code', message: 'missing' }] });
    }
    const query = parseSearchParams(url, openRouterCallbackSchema, ctx.locale);
    await container().ai.completeOpenRouter(user, query.code, query.state, requestMeta(request));
    return page(ctx.locale, 200, t.openRouterConnectedTitle, t.openRouterConnectedBody);
  } catch (error) {
    if (!wantsHtml) throw error;
    const problem = toProblem(error, { locale: ctx.locale, requestId: ctx.requestId });
    return page(ctx.locale, problem.status, t.openRouterFailedTitle, problem.title);
  }
});
