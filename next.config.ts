import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

import { API_CSP } from './src/lib/csp';

const withNextIntl = createNextIntlPlugin('./src/app/_server/i18n-request.ts');

/**
 * Pages get their Content Security Policy with a per-request nonce from src/proxy.ts (TD-002, src/lib/csp.ts).
 * Everything else (API routes, static files) gets a policy that allows nothing to run or embed.
 */
const securityHeaders = [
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
  // The PDF writer of the data export (CR-016, RULE-087) is loaded from node_modules at run time, not bundled.
  serverExternalPackages: ['pino', 'postgres', 'unpdf', '@react-pdf/renderer'],
  // Its font files are read from disk: tell the build to ship them with the routes that run the export job.
  outputFileTracingIncludes: Object.fromEntries(
    ['/api/v1/privacy/exports', '/api/v1/internal/jobs/tick', '/api/v1/internal/jobs/[jobId]/run'].map(
      (route) => [
        route,
        ['./node_modules/@fontsource/ibm-plex-sans-arabic/files/*-{arabic,latin}-{400,700}-normal.woff'],
      ],
    ),
  ),
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // CR-020 C2b (SEC-077 b): the address of an invitation holds its token. The last match wins.
      {
        source: '/:locale/invitations/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      // CR-020 C3 (ADR-038 §3a): so does the address of a staff set-up link.
      { source: '/:locale/setup/:path*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
      { source: '/api/:path*', headers: [{ key: 'Content-Security-Policy', value: API_CSP }] },
      { source: '/_next/:path*', headers: [{ key: 'Content-Security-Policy', value: API_CSP }] },
    ];
  },
};

export default withNextIntl(nextConfig);
