import path from 'node:path';

import { defineConfig } from 'vitest/config';

/**
 * Tests against a real Supabase local stack (DEV-15, TD-011): pg_cron + pg_net + Vault tick, Realtime
 * authorisation for the `msq_realtime` token and live Broadcast, Supabase Auth TOTP. Run by the
 * `supabase` CI job after `supabase start`; not part of `npm test` (PGlite).
 */
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    environment: 'node',
    include: ['tests/supabase/**/*.test.ts'],
    testTimeout: 90_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: { LOG_LEVEL: 'silent' },
  },
});
