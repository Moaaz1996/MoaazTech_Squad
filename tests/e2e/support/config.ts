/**
 * Fixed local ports and the seeded e2e owner (test-only values, not secrets). The owner's password meets the CR-018
 * password rules (RULE-097): a web sign-in with a password that does not would be sent to the forced change.
 */
export const E2E = {
  appPort: Number(process.env.E2E_PORT ?? 3100),
  dbPort: 54329,
  upstreamPort: 54330,
  ownerEmail: 'e2e-owner@example.test',
  ownerPassword: ['E2e', '-', 'Owner', '7', 'Pass'].join(''),
} as const;

export const upstreamOrigin = `http://127.0.0.1:${E2E.upstreamPort}`;
