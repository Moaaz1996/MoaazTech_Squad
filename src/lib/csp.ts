/**
 * Content Security Policy for pages (architecture.md §9, TD-002). Scripts: only those carrying this request's
 * nonce, and what they load (`'strict-dynamic'`); no `'unsafe-inline'` scripts. Remaining exception: styles keep
 * `'unsafe-inline'`, because Next.js and React may write `style` attributes, which a nonce cannot cover; style
 * injection cannot run code under this script policy. Origins actually used by the browser: Cloudflare R2
 * (presigned uploads, EU jurisdiction endpoint) and the Supabase project for Realtime (https + wss). Sentry is
 * not loaded in the browser (server-side only, ADR-013), so it needs no origin.
 */
export const R2_ORIGIN = 'https://*.r2.cloudflarestorage.com';

export function supabaseOrigins(url: string | undefined): string[] {
  if (!url) return [];
  try {
    const parsed = new URL(url);
    const ws = parsed.protocol === 'http:' ? 'ws:' : 'wss:';
    return [parsed.origin, `${ws}//${parsed.host}`];
  } catch {
    return [];
  }
}

export function contentSecurityPolicy(options: {
  nonce: string;
  dev: boolean;
  supabaseUrl?: string;
  extraConnect?: string[];
}): string {
  const connect = [
    "'self'",
    R2_ORIGIN,
    ...supabaseOrigins(options.supabaseUrl),
    ...(options.extraConnect ?? []),
    ...(options.dev ? ['ws:'] : []),
  ];
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${options.nonce}' 'strict-dynamic'${options.dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${[...new Set(connect)].join(' ')}`,
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(options.dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/** API responses and static files: nothing to run or embed. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
