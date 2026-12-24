import { NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';

import { contentSecurityPolicy } from './lib/csp';
import { adminHomePath, hostConfigFromEnv, hostDecision } from './lib/host-guard';
import { routing } from './lib/i18n/routing';

const intl = createMiddleware(routing);

/**
 * Pages: locale detection and /ar · /en prefixes, plus a fresh CSP nonce per request (TD-002). Next.js reads the
 * nonce from the request's Content-Security-Policy header and puts it on its own scripts; pages are rendered
 * per request (`force-dynamic` in the locale layout), so every page gets its nonce. API routes and static
 * files are not matched (their CSP comes from next.config.ts).
 */
export default function proxy(request: NextRequest): NextResponse {
  // CR-020 C1 (ADR-038 §1): pages on the wrong host (or an unknown host) answer 404 before routing.
  const home = adminHomePath(hostConfigFromEnv(), request.headers.get('host'), request.nextUrl.pathname);
  if (home) return NextResponse.redirect(new URL(home, request.url));
  if (
    hostDecision(hostConfigFromEnv(), request.headers.get('host'), request.nextUrl.pathname) === 'not_found'
  ) {
    return new NextResponse('Not Found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = contentSecurityPolicy({
    nonce,
    dev: process.env.NODE_ENV !== 'production',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    r2AccountId: process.env.R2_ACCOUNT_ID,
    storageProvider: process.env.STORAGE_PROVIDER,
    extraConnect: e2eOrigins(),
    botCheck: Boolean(process.env.TURNSTILE_SITE_KEY),
  });
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);
  const response = intl(new NextRequest(request, { headers }));
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

/** The e2e build's local fake storage origin, only with the test fakes on and never on Vercel. */
function e2eOrigins(): string[] {
  return process.env.E2E_FAKES === '1' && !process.env.VERCEL_ENV && process.env.E2E_FAKE_UPSTREAM_ORIGIN
    ? [process.env.E2E_FAKE_UPSTREAM_ORIGIN]
    : [];
}

export const config = {
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
