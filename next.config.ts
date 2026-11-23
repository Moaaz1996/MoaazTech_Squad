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
  serverExternalPackages: ['pino', 'postgres', 'unpdf'],
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/api/:path*', headers: [{ key: 'Content-Security-Policy', value: API_CSP }] },
      { source: '/_next/:path*', headers: [{ key: 'Content-Security-Policy', value: API_CSP }] },
    ];
  },
};

export default withNextIntl(nextConfig);
