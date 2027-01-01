import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

import { SESSION_COOKIE } from './src/lib/cookies';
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
  // Microphone for voice input and meeting recording, screen sharing for online meetings: our own origin only (FR-013, FR-035, FR-193).
  {
    key: 'Permissions-Policy',
    value: 'microphone=(self), display-capture=(self), camera=(), geolocation=(), payment=()',
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The PDF writer of the data export (CR-016, RULE-087) is loaded from node_modules at run time, not bundled.
  serverExternalPackages: ['pino', 'postgres', 'unpdf', '@react-pdf/renderer'],
  // Its font files are read from disk: tell the build to ship them with the routes that run the export job.
  outputFileTracingIncludes: Object.fromEntries(
    [
      '/api/v1/privacy/exports',
      '/api/v1/daily-reports/export',
      '/api/v1/internal/jobs/tick',
      '/api/v1/internal/jobs/[jobId]/run',
    ].map((route) => [
      route,
      ['./node_modules/@fontsource/ibm-plex-sans-arabic/files/*-{arabic,latin}-{400,700}-normal.woff'],
    ]),
  ),
  /**
   * CR-029 (FR-179, EC-325): `/ar` and `/en` show the landing page to a visitor without a session cookie; the address stays.
   * With a cookie the app answers as before, also when the session has ended (then the sign-in). On the admin host
   * src/proxy.ts has already sent the bare address to the portal.
   */
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/:locale(ar|en)',
          missing: [{ type: 'cookie' as const, key: SESSION_COOKIE }],
          destination: '/:locale/welcome',
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  // The page behind it has no address of its own.
  async redirects() {
    return [
      { source: '/:locale(ar|en)/welcome', destination: '/:locale', permanent: false },
      // CR-043 (EC-386): the old pages of the Coordinator, in the app and in the workspace of the portal.
      ...['', '/admin/workspace'].flatMap((place) => [
        {
          source: `/:locale(ar|en)${place}/coordinator/notes`,
          destination: `/:locale${place}/my-day#part-undated`,
          permanent: false,
        },
        {
          source: `/:locale(ar|en)${place}/coordinator/:rest*`,
          destination: `/:locale${place}/my-day`,
          permanent: false,
        },
      ]),
    ];
  },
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
