/** Fixed local ports and the seeded e2e owner (test-only values, not secrets). */
export const E2E = {
  appPort: Number(process.env.E2E_PORT ?? 3100),
  dbPort: 54329,
  upstreamPort: 54330,
  ownerEmail: 'e2e-owner@example.test',
  ownerPassword: 'e2e only password, not a secret',
} as const;

export const upstreamOrigin = `http://127.0.0.1:${E2E.upstreamPort}`;
