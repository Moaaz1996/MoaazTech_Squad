import { randomBytes } from 'node:crypto';

import { defineConfig, devices } from '@playwright/test';

import { E2E, upstreamOrigin } from './tests/e2e/support/config';
import { TEAMS_APP } from './tests/support/fake-bot-service';
import { APPS_ENV } from './tests/support/fake-calendars';

/**
 * E2E tests (project-structure.md §5): Chromium desktop and a 360 px phone viewport against the production
 * build, with a local fake stack (tests/e2e/support/fake-stack.ts): PGlite over TCP, fake Supabase Auth and
 * fake AI providers. No network. WebKit and the full UAT suite come in phase 08.
 * Browsers come from PLAYWRIGHT_BROWSERS_PATH (pre-installed locally; installed by the CI e2e job).
 */
const baseURL = `http://127.0.0.1:${E2E.appPort}`;

// Throwaway per-run values, generated here so nothing key-like is committed.
const appEnv = {
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_APP_URL: baseURL,
  NEXT_PUBLIC_SUPABASE_URL: upstreamOrigin,
  SUPABASE_SECRET_KEY: `e2e-fake-${randomBytes(8).toString('hex')}`,
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${E2E.dbPort}/postgres`,
  // PGlite is single-connection: one pooled connection avoids interleaved results through the socket server.
  DATABASE_POOL_MAX: '1',
  APP_KEK: randomBytes(32).toString('base64'),
  IP_HASH_SALT: randomBytes(16).toString('hex'),
  E2E_FAKES: '1',
  // Fake object storage and web search (served by the fake stack); throwaway values. R2 by default;
  // E2E_STORAGE_PROVIDER=supabase runs the same suite on the Supabase Storage adapter (CR-008).
  ...(process.env.E2E_STORAGE_PROVIDER === 'supabase'
    ? {
        STORAGE_PROVIDER: 'supabase',
        SUPABASE_STORAGE_S3_ACCESS_KEY_ID: `e2e-${randomBytes(4).toString('hex')}`,
        SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY: randomBytes(16).toString('hex'),
        SUPABASE_STORAGE_BUCKET: 'msq-e2e',
      }
    : {
        R2_ACCOUNT_ID: 'e2e',
        R2_ACCESS_KEY_ID: `e2e-${randomBytes(4).toString('hex')}`,
        R2_SECRET_ACCESS_KEY: randomBytes(16).toString('hex'),
        R2_BUCKET: 'msq-e2e',
      }),
  TAVILY_API_KEY: `e2e-fake-${randomBytes(4).toString('hex')}`,
  // Job runner and e-mail (slice 5): the fake stack posts signed ticks; e-mail goes to the fake Resend API.
  JOB_HMAC_SECRET: randomBytes(32).toString('hex'),
  RESEND_API_KEY: `e2e-fake-${randomBytes(4).toString('hex')}`,
  EMAIL_FROM: 'MoaazTech Squad <alerts@example.test>',
  E2E_FAKE_UPSTREAM_ORIGIN: upstreamOrigin,
  // Telegram (slice 8): the fake Bot API is served by the fake stack; the stack posts updates with the secret.
  TELEGRAM_BOT_TOKEN: `e2e-fake-${randomBytes(4).toString('hex')}`,
  TELEGRAM_WEBHOOK_SECRET: randomBytes(24).toString('hex'),
  TELEGRAM_BOT_USERNAME: 'MsqE2eBot',
  // CR-036: our app at the test double of Microsoft's bot service (tests/support/fake-bot-service.ts).
  ...TEAMS_APP,
  // CR-035: our registrations at the test double of Microsoft's and Google's calendars (tests/support/fake-calendars.ts).
  ...APPS_ENV,
  // CR-020 C2: the sign-up's bot check. The page's widget script is a fake of the spec; the fake stack verifies.
  TURNSTILE_SITE_KEY: 'e2e-site-key',
  TURNSTILE_SECRET_KEY: `e2e-fake-${randomBytes(4).toString('hex')}`,
  // CR-020 C3: the admin portal on its own host name; the fake stack makes the platform owner with this id.
  APP_HOST: E2E.appHost,
  ADMIN_HOST: `${E2E.adminHost}:${E2E.appPort}`,
  PLATFORM_OWNER_STAFF_ID: E2E.platformOwnerId,
  LOG_LEVEL: 'warn',
};

/** Slice 6: Chromium's fake microphone (a tone) and an automatic "Allow" for recording tests. */
const FAKE_MEDIA = { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] };

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: ['**/*.spec.ts', '**/*.setup.ts'],
  // One shared database and owner: run serially, in file order.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // Public pages and the sign-in specs: the first sign-in enrols TOTP, so these run before anything else.
      name: 'chromium-sign-in',
      use: { ...devices['Desktop Chrome'], launchOptions: FAKE_MEDIA },
      testMatch: [
        '**/01-public.spec.ts',
        '**/02-sign-in.spec.ts',
        '**/03-settings.spec.ts',
        '**/04-ai-connections.spec.ts',
      ],
    },
    {
      // TD-015: signs the owner in once and saves the session for the specs below (tests/e2e/auth.setup.ts).
      name: 'setup',
      use: { ...devices['Desktop Chrome'] },
      testMatch: '**/auth.setup.ts',
      dependencies: ['chromium-sign-in'],
    },
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'], launchOptions: FAKE_MEDIA },
      testIgnore: [
        '**/01-public.spec.ts',
        '**/02-sign-in.spec.ts',
        '**/03-settings.spec.ts',
        '**/04-ai-connections.spec.ts',
        '**/99-delete-everything.spec.ts',
        '**/auth.setup.ts',
      ],
      dependencies: ['setup'],
    },
    {
      name: 'chromium-mobile-360',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: FAKE_MEDIA,
        viewport: { width: 360, height: 740 },
        isMobile: true,
        hasTouch: true,
      },
      // Phone layout checks on the screens that do not change shared state; runs after the desktop suite.
      testMatch: [
        '**/01-public.spec.ts',
        '**/03-settings.spec.ts',
        '**/06-agents-ar.spec.ts',
        '**/08-chat-mobile.spec.ts',
        '**/12-voice-mobile.spec.ts',
        '**/27-dictation-language.spec.ts',
        '**/26-mention-list.spec.ts',
      ],
      dependencies: ['chromium-desktop'],
    },
    {
      // Slice 9: "delete everything" empties the shared account, so it runs after every other check.
      name: 'chromium-delete-everything',
      use: { ...devices['Desktop Chrome'] },
      testMatch: '**/99-delete-everything.spec.ts',
      dependencies: ['chromium-mobile-360'],
    },
  ],
  webServer: [
    {
      command: 'node --import tsx tests/e2e/support/fake-stack.ts',
      url: `${upstreamOrigin}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        JOB_HMAC_SECRET: appEnv.JOB_HMAC_SECRET,
        TELEGRAM_WEBHOOK_SECRET: appEnv.TELEGRAM_WEBHOOK_SECRET,
      },
    },
    {
      command: `npm run build && npx next start -H 127.0.0.1 -p ${E2E.appPort}`,
      url: `${baseURL}/en/sign-in`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: appEnv,
    },
  ],
});
