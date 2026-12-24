const appPort = Number(process.env.E2E_PORT ?? 3100);

/**
 * Fixed local ports and the seeded e2e owner (test-only values, not secrets). The owner's password meets the CR-018
 * password rules (RULE-097): a web sign-in with a password that does not would be sent to the forced change.
 */
export const E2E = {
  appPort,
  // CR-020 C3 (ADR-038): the same server under two host names, one for customers and one for the admin portal.
  appHost: '127.0.0.1',
  adminHost: 'localhost',
  dbPort: 54329,
  upstreamPort: 54330,
  ownerEmail: 'e2e-owner@example.test',
  ownerPassword: ['E2e', '-', 'Owner', '7', 'Pass'].join(''),
  platformOwnerId: '0c3e0000-0000-4000-8000-000000000001',
  platformOwnerEmail: 'e2e-platform@example.test',
} as const;

export const adminOrigin = `http://${E2E.adminHost}:${appPort}`;

export const upstreamOrigin = `http://127.0.0.1:${E2E.upstreamPort}`;
