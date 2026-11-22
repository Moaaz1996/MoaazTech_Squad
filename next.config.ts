import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/app/_server/i18n-request.ts');

const isDev = process.env.NODE_ENV !== 'production';

/**
 * Browsers upload documents straight to Cloudflare R2 with presigned PUT URLs (ADR-006), so the R2 S3 endpoint
 * (EU jurisdiction) is allowed in connect-src. The e2e build adds its local fake storage origin, only when the
 * test fakes are switched on and never on a Vercel deployment.
 */
const uploadOrigins = [
  'https://*.r2.cloudflarestorage.com',
  ...(process.env.E2E_FAKES === '1' && !process.env.VERCEL_ENV && process.env.E2E_FAKE_UPSTREAM_ORIGIN
    ? [process.env.E2E_FAKE_UPSTREAM_ORIGIN]
    : []),
].join(' ');

/**
 * Content Security Policy (architecture.md §9). Slice 0 baseline: same-origin only. Later slices add the
 * Supabase Realtime, R2 and Sentry origins when those integrations land, and move scripts to nonces
 * (tracked as tech debt TD-002 in docs/05-development/progress.md).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${uploadOrigins}${isDev ? ' ws:' : ''}`,
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Microphone for voice input and meeting recording on our own origin only (FR-013, FR-035).
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=(), payment=()' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ['pino', 'postgres', 'unpdf'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default withNextIntl(nextConfig);
