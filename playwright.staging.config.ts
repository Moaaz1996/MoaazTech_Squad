import { defineConfig, devices } from '@playwright/test';

/**
 * Staging smoke test (owner decision 2026-12-11; docs/08-qa-uat/staging-smoke-howto.md). Read-only checks of the
 * signed-in pages on the deployed staging site. Run only by hand through the "Staging smoke" workflow.
 *
 * Safety choices, all deliberate:
 * - no retries and `maxFailures: 1`: one failed sign-in must be the last attempt (5 failures in 15 minutes lock the
 *   account, FR-063);
 * - one worker, serial: a single sign-in for the whole run;
 * - no trace, video or screenshot, and no HTML report: nothing that could contain credentials or personal data is
 *   written to disk, so nothing is uploaded.
 * The normal config (playwright.config.ts) only looks in tests/e2e, so `npm run test:e2e` never runs this.
 */
export default defineConfig({
  testDir: 'tests/staging-smoke',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  maxFailures: 1,
  forbidOnly: true,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    locale: 'ar',
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
});
