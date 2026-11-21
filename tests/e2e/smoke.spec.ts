import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };

/** Slice 0 smoke: the app shell renders in both languages and the switch flips the document direction. */

test('US-050 English shell is left-to-right and switches to Arabic right-to-left', async ({ page }) => {
  await page.goto('/en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.shell.welcomeTitle);

  await page.getByTestId('language-ar').click();
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar.shell.welcomeTitle);

  await page.getByTestId('language-en').click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('US-050 an Arabic browser is sent to the Arabic version', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'ar-SA',
    extraHTTPHeaders: { 'Accept-Language': 'ar-SA,ar;q=0.9' },
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await context.close();
});

test('the language switch is keyboard reachable and marks the current language', async ({ page }) => {
  await page.goto('/en');
  const current = page.getByTestId('language-en');
  await expect(current).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('language-ar')).not.toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Tab'); // skip link
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('language-ar')).toBeFocused();
});

for (const locale of ['ar', 'en'] as const) {
  test(`NFR-009 no serious or critical accessibility violations (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}`);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(blocking.map((v) => v.id)).toEqual([]);
  });
}

test('security headers are sent with pages', async ({ request }) => {
  const res = await request.get('/en');
  expect(res.status()).toBe(200);
  const headers = res.headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-powered-by']).toBeUndefined();
});

test('API-001 health answers problem+json 503 when no database is configured', async ({ request }) => {
  // The smoke server runs without DATABASE_URL, so the health check must fail safely (no stack trace).
  const res = await request.get('/api/v1/health');
  expect(res.status()).toBe(503);
  expect(res.headers()['content-type']).toContain('application/problem+json');
  const body = (await res.json()) as Record<string, unknown>;
  expect(body.code).toBe('SERVICE_UNAVAILABLE');
});
