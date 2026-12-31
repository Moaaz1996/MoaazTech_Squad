import { supabaseStorageOrigin } from './storage/supabase-endpoint';

/**
 * Content Security Policy for pages (architecture.md §9, TD-002). Scripts: only those carrying this request's
 * nonce, and what they load (`'strict-dynamic'`); no `'unsafe-inline'` scripts. Remaining exception: styles keep
 * `'unsafe-inline'`, because Next.js and React may write `style` attributes, which a nonce cannot cover; style
 * injection cannot run code under this script policy. Origins actually used by the browser: the object storage
 * (Cloudflare R2 EU endpoint, or the project's Supabase Storage host with CR-008) for presigned uploads and export
 * downloads, and the Supabase project for Realtime (https + wss). Sentry is
 * not loaded in the browser (server-side only, ADR-013), so it needs no origin.
 */
export const R2_ORIGIN = 'https://*.r2.cloudflarestorage.com';

/**
 * SEC-008: the browser only ever talks to the app's own R2 account (EU jurisdiction endpoint, ADR-006). With the
 * account id known, only that host is allowed, so a script could not send data to another R2 bucket; without
 * it (local development) the generic R2 pattern stays.
 */
export function r2Origin(accountId: string | undefined): string {
  return accountId && /^[0-9a-f]{32}$/iu.test(accountId)
    ? `https://${accountId.toLowerCase()}.eu.r2.cloudflarestorage.com`
    : R2_ORIGIN;
}

/**
 * SEC-008 / CR-008: the object storage origin the browser uses for presigned uploads and export downloads. R2 as
 * above; Supabase Storage only the project's own storage host (`https://<ref>.storage.supabase.co`), derived from
 * the project URL, or nothing when it cannot be derived (never a wildcard).
 */
export function storageOrigins(options: {
  provider?: string;
  supabaseUrl?: string;
  r2AccountId?: string;
}): string[] {
  if (options.provider === 'supabase') {
    const origin = supabaseStorageOrigin(options.supabaseUrl);
    return origin ? [origin] : [];
  }
  return [r2Origin(options.r2AccountId)];
}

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

/**
 * CR-020 C2 (ADR-039 §1): Cloudflare Turnstile. Its script is loaded by our own nonced script (`'strict-dynamic'`); the
 * host is named for browsers without it, and for its frame. The policy of the first page stays while the person moves
 * inside the app, so every page has it when the bot check is configured.
 */
export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

export function contentSecurityPolicy(options: {
  nonce: string;
  dev: boolean;
  supabaseUrl?: string;
  r2AccountId?: string;
  /** `STORAGE_PROVIDER` (CR-008): 'r2' (default) or 'supabase'. */
  storageProvider?: string;
  extraConnect?: string[];
  /** CR-020 C2 (ADR-039 §1): the bot check is configured, so its frame may be shown on the sign-up page. */
  botCheck?: boolean;
}): string {
  const storage = storageOrigins({
    provider: options.storageProvider,
    supabaseUrl: options.supabaseUrl,
    r2AccountId: options.r2AccountId,
  });
  const connect = [
    "'self'",
    ...storage,
    ...supabaseOrigins(options.supabaseUrl),
    ...(options.extraConnect ?? []),
    ...(options.dev ? ['ws:'] : []),
  ];
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${options.nonce}' 'strict-dynamic'${options.botCheck ? ` ${TURNSTILE_ORIGIN}` : ''}${options.dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${[...new Set(connect)].join(' ')}`,
    ...(options.botCheck ? [`frame-src ${TURNSTILE_ORIGIN}`] : []),
    // CR-037 (RULE-178): recordings are played from their signed addresses in the object storage.
    `media-src ${[...new Set(["'self'", 'blob:', ...storage, ...(options.extraConnect ?? [])])].join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(options.dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/** API responses and static files: nothing to run or embed. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
