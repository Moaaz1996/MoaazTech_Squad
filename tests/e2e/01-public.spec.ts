import { expect, test } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, fakeTurnstile } from './support/helpers';

/** Signed-out pages: language and direction (US-050), no sign-up (TC-002), a11y (NFR-009), headers. */

test('US-001 signed-out visitors are sent to sign-in', async ({ page }) => {
  await page.goto('/en/chat');
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.signIn.title);
});

test('US-050 TC-156 English is left-to-right and the switch flips to Arabic right-to-left', async ({
  page,
}) => {
  await page.goto('/en/sign-in');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await page.getByTestId('language-ar').click();
  await expect(page).toHaveURL(/\/ar\/sign-in$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar.signIn.title);
});

test('DEF-050 DEF-051 an unknown address has our own page in its language, and signed-out pages fit a phone', async ({
  page,
}) => {
  await fakeTurnstile(page);
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [locale, words] of [
    ['en', en],
    ['ar', ar],
  ] as const) {
    expect((await page.goto(`/${locale}/no-such/page`))!.status()).toBe(404);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.notFoundPage.title);
    await expectNoSeriousA11yViolations(page);
    for (const path of ['no-such', 'sign-in', 'sign-up', 'forgot-password', 'privacy', 'terms']) {
      await page.goto(`/${locale}/${path}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, `${locale}/${path}`).toBeLessThanOrEqual(0);
    }
  }
});

test('US-050 an Arabic browser is sent to the Arabic version', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'ar-SA',
    extraHTTPHeaders: { 'Accept-Language': 'ar-SA,ar;q=0.9' },
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page).toHaveURL(/\/ar$/); // the landing page (CR-029)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await context.close();
});

test('US-103 TC-002 the sign-in page leads to the free sign-up and the texts it needs', async ({ page }) => {
  await fakeTurnstile(page);
  await page.goto('/en/sign-in');
  await page.getByTestId('sign-up-prompt').getByRole('link').click();
  await expect(page).toHaveURL(/\/en\/sign-up$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.signUp.title);
  for (const path of ['terms', 'privacy']) {
    await expect(page.locator(`a[href="/en/${path}"]`)).toHaveAttribute('target', '_blank');
  }
  for (const [path, title] of [
    ['/en/terms', en.termsPage.title],
    ['/ar/terms', ar.termsPage.title],
    ['/en/privacy', en.privacyPage.title],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  }
});

for (const locale of ['ar', 'en'] as const) {
  test(`NFR-009 US-103 sign-up and terms have no serious accessibility violations (${locale})`, async ({
    page,
  }) => {
    await fakeTurnstile(page);
    for (const path of ['sign-up', 'terms']) {
      await page.goto(`/${locale}/${path}`);
      await expectNoSeriousA11yViolations(page);
    }
  });
}

for (const locale of ['ar', 'en'] as const) {
  test(`NFR-009 sign-in page has no serious accessibility violations (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}/sign-in`);
    await expectNoSeriousA11yViolations(page);
  });
}

test('security headers are sent with pages', async ({ request }) => {
  const res = await request.get('/en/sign-in');
  expect(res.status()).toBe(200);
  const headers = res.headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-powered-by']).toBeUndefined();
});

test('TD-002 pages use a per-request script nonce and no inline-script allowance', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  const first = await page.goto('/en/sign-in');
  const csp = first!.headers()['content-security-policy'] ?? '';
  const script = csp.split('; ').find((d) => d.startsWith('script-src')) ?? '';
  expect(script).toMatch(/'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(script).not.toContain("'unsafe-inline'");
  const nonce = /'nonce-([^']+)'/.exec(script)![1];
  // Every script Next.js rendered carries this request's nonce; the next request gets another one.
  const nonces = await page
    .locator('script')
    .evaluateAll((els) => els.map((e) => (e as HTMLScriptElement).nonce));
  expect(nonces.length).toBeGreaterThan(0);
  expect(nonces.every((n) => n === nonce)).toBe(true);
  const second = await page.request.get('/en/sign-in');
  expect(second.headers()['content-security-policy']).not.toContain(nonce);
  // The page is interactive (hydrated scripts ran) and nothing was blocked.
  await page.locator('#email').fill('someone@example.test');
  await expect(page.locator('#email')).toHaveValue('someone@example.test');
  expect(violations).toEqual([]);
  const api = await page.request.get('/api/v1/health');
  expect(api.headers()['content-security-policy']).toContain("default-src 'none'");
});

test('API-001 health answers 200 with the database up', async ({ request }) => {
  const res = await request.get('/api/v1/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: 'ok', db: 'ok' });
});

test('US-001 the eye shows and hides the password; the next field and the form stay as they are', async ({
  page,
}) => {
  for (const [lang, m] of [
    ['en', en],
    ['ar', ar],
  ] as const) {
    await page.goto(`/${lang}/sign-in`);
    const field = page.locator('#password');
    await field.fill('Secret#123');
    await expect(field).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: m.ui.showPassword }).click();
    await expect(field).toHaveAttribute('type', 'text');
    await expect(field).toHaveValue('Secret#123');
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: m.ui.hidePassword }).click();
    await expect(field).toHaveAttribute('type', 'password');
    await expect(page).toHaveURL(new RegExp(`/${lang}/sign-in$`));
  }
});
