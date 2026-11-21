import { expect, test } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations } from './support/helpers';

/** Signed-out pages: language and direction (US-050), no sign-up (TC-002), a11y (NFR-009), headers. */

test('US-001 signed-out visitors are sent to sign-in', async ({ page }) => {
  await page.goto('/en');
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

test('US-050 an Arabic browser is sent to the Arabic version', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'ar-SA',
    extraHTTPHeaders: { 'Accept-Language': 'ar-SA,ar;q=0.9' },
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page).toHaveURL(/\/ar\/sign-in$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await context.close();
});

test('US-001 TC-002 there is no sign-up page or link', async ({ page }) => {
  const res = await page.goto('/en/sign-up');
  expect(res?.status()).toBe(404);
  await page.goto('/en/sign-in');
  await expect(page.getByRole('link', { name: /sign.?up|register/i })).toHaveCount(0);
  await expect(page.getByText(en.signIn.noSignUp)).toBeVisible();
});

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

test('API-001 health answers 200 with the database up', async ({ request }) => {
  const res = await request.get('/api/v1/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: 'ok', db: 'ok' });
});
