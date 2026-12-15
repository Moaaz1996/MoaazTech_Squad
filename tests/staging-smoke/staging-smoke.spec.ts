import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import { totp } from '../support/totp';

/**
 * Staging smoke test: the owner's own staging account, read-only (docs/08-qa-uat/staging-smoke-howto.md).
 * Covers US-001 / TC-001 (sign-in with password and a one-time code), US-031 / API-001 (health) and a "does every
 * main page load" check in the Arabic UI. It never creates, edits, deletes or sends anything.
 *
 * Credentials come from environment variables filled from GitHub Secrets and are never printed:
 *   STAGING_SMOKE_EMAIL, STAGING_SMOKE_PASSWORD, STAGING_SMOKE_TOTP_SECRET
 * Address: SMOKE_URL_STAGING (the repository variable; a full health URL or the bare site address both work).
 */

const STEP_MS = 30_000;
/** Do not generate the code when fewer than this many ms are left in its 30 s step (it could expire in flight). */
const MIN_STEP_LEFT_MS = 8_000;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (it comes from a GitHub Secret).`);
  return value;
}

/** Health-only mode (workflow input health_only, the default): only /api/v1/health is checked and no secrets are read. */
const healthOnly = process.env.SMOKE_HEALTH_ONLY === 'true';

const origin = new URL(process.env.SMOKE_URL_STAGING || 'https://moaaztech-squad-staging.vercel.app').origin;

/** Main signed-in pages: path and the heading (h1) the Arabic UI must show. */
const PAGES: { path: string; heading: string }[] = [
  { path: '/ar', heading: ar.shell.welcomeTitle },
  { path: '/ar/agents', heading: ar.agents.title },
  { path: '/ar/chat', heading: ar.chat.title },
  { path: '/ar/coordinator', heading: ar.coordinator.title },
  { path: '/ar/knowledge', heading: ar.knowledge.title },
  { path: '/ar/notifications', heading: ar.notifications.title },
  { path: '/ar/meetings', heading: ar.meetings.title },
  { path: '/ar/reports', heading: ar.reports.title },
  { path: '/ar/scheduled-tasks', heading: ar.tracking.title },
  { path: '/ar/usage', heading: ar.usage.title },
  { path: '/ar/trash', heading: ar.trash.title },
  { path: '/ar/settings', heading: ar.settings.title },
  { path: '/ar/settings/ai', heading: ar.aiSettings.title },
];

/** An alert with text in it. Next.js's own (empty or title-only) route announcer is not an error banner. */
function errorBanner(p: Page) {
  return p.locator('[role=alert]:not(#__next-route-announcer__)').filter({ hasText: /\S/ });
}

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let consoleErrors: string[] = [];
const blockedWrites: string[] = [];

test.beforeAll(async ({ browser }) => {
  // Fail before any network call if a credential is missing, so a mistake never costs a sign-in attempt.
  if (!healthOnly) {
    required('STAGING_SMOKE_EMAIL');
    required('STAGING_SMOKE_PASSWORD');
    required('STAGING_SMOKE_TOTP_SECRET');
  }
  context = await browser.newContext({ baseURL: origin, locale: 'ar' });
  page = await context.newPage();
  page.on('console', (m) => {
    // Only the type, the page path and a short message: never request bodies or anything typed.
    if (m.type() === 'error')
      consoleErrors.push(`${new URL(page.url()).pathname}: ${m.text().slice(0, 160)}`);
  });
  page.on('pageerror', (e) =>
    consoleErrors.push(`${new URL(page.url()).pathname}: uncaught ${e.message.slice(0, 160)}`),
  );
});

test.afterAll(async () => {
  await context?.close();
});

test('API-001 US-031 health answers 200 with the database up', async () => {
  // First, so a staging outage stops the run before any sign-in attempt.
  const res = await page.request.get(`${origin}/api/v1/health`);
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { status?: string; db?: string };
  expect(body).toMatchObject({ status: 'ok', db: 'ok' });
});

test('US-001 TC-001 sign in once with password and one-time code (single attempt, no retry)', async () => {
  test.skip(healthOnly, 'health-only mode');
  await page.goto('/ar/sign-in');
  await page.locator('#email').fill(required('STAGING_SMOKE_EMAIL'));
  await page.locator('#password').fill(required('STAGING_SMOKE_PASSWORD'));
  await page.locator('form button[type=submit]').click();

  const codeField = page.locator('#mfa-code');
  // CR-017: with the authenticator app on the owner chooses "Use my app" (no e-mail is sent); with it off the
  // page goes straight to an e-mailed code, which a smoke test cannot read.
  const choose = page.getByTestId('sign-in-choose');
  const emailOnly = page.getByTestId('sign-in-code');
  const refused = errorBanner(page);
  await expect(choose.or(emailOnly).or(refused).first()).toBeVisible();
  // A refused password: stop now. The one attempt is used; never try again.
  expect(await refused.isVisible(), 'sign-in was refused (wrong e-mail or password); not retrying').toBe(
    false,
  );
  expect(
    await choose.isVisible(),
    'the authenticator app is off for this account (e-mailed code only); the smoke test needs the app on',
  ).toBe(true);
  await choose.getByRole('button', { name: ar.signIn.useApp }).click();
  await expect(codeField).toBeVisible();

  // Never submit a code that may expire in flight: wait for the next 30 s step when fewer than 8 s remain.
  const left = STEP_MS - (Date.now() % STEP_MS);
  if (left < MIN_STEP_LEFT_MS) await page.waitForTimeout(left + 1_000);
  await codeField.fill(totp(required('STAGING_SMOKE_TOTP_SECRET').replace(/\s+/g, ''), new Date())); // submits at six digits

  await expect(page).toHaveURL(/\/ar\/?$/, { timeout: 20_000 });

  // From here on the run is strictly read-only: any request that is not a read is blocked and fails the run.
  await context.route('**/*', async (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue();
    blockedWrites.push(`${method} ${new URL(route.request().url()).pathname}`);
    return route.abort();
  });
});

for (const { path, heading } of PAGES) {
  test(`US-001 ${path} loads in Arabic with its heading, no error banner and no console errors`, async () => {
    test.skip(healthOnly, 'health-only mode');
    consoleErrors = [];
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBeLessThan(400);
    await expect(page).not.toHaveURL(/sign-in/); // still signed in
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await page.waitForLoadState('load');
    await expect(errorBanner(page)).toHaveCount(0); // no error banner
    await expect(page.locator('nextjs-portal')).toHaveCount(0); // no framework error overlay
    expect(consoleErrors, 'console errors on this page').toEqual([]);
  });
}

test('the run stayed read-only', () => {
  test.skip(healthOnly, 'health-only mode');
  expect(blockedWrites, 'requests that were not reads (blocked)').toEqual([]);
});
