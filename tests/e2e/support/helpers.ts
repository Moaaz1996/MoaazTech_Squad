import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import en from '../../../messages/en.json' with { type: 'json' };
import { totp } from '../../support/totp';
import { E2E, upstreamOrigin } from './config';

/** Current TOTP code of the seeded owner (fake stack test endpoint). */
export async function currentCode(page: Page): Promise<string> {
  const res = await page.request.get(`${upstreamOrigin}/__test/totp`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { code: string }).code;
}

/** Signs in through the UI. Enrols TOTP on the very first sign-in (reading the key shown on screen). */
export async function signIn(
  page: Page,
  locale: 'en' | 'ar' = 'en',
): Promise<{ enrolled: boolean; recoveryCodes: string[] }> {
  await page.goto(`/${locale}/sign-in`);
  await page.locator('#email').fill(E2E.ownerEmail);
  await page.locator('#password').fill(E2E.ownerPassword);
  await page.locator('form button[type=submit]').click();
  const enrol = page.getByTestId('totp-secret');
  const code = page.locator('#code');
  await expect(enrol.or(code)).toBeVisible();
  if (await enrol.isVisible()) {
    const secret = (await enrol.textContent())!.trim();
    await page.locator('#enroll-code').fill(totp(secret, new Date()));
    await page.locator('form button[type=submit]').click();
    const list = page.getByTestId('recovery-codes');
    await expect(list).toBeVisible();
    const recoveryCodes = (await list.locator('li').allTextContents()).map((s) => s.trim());
    await page.getByRole('button', { name: en.signIn.recoveryDone }).click();
    await expect(page).toHaveURL(/\/en$/);
    return { enrolled: true, recoveryCodes };
  }
  await code.fill(await currentCode(page));
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/en$/);
  return { enrolled: false, recoveryCodes: [] };
}

export async function expectNoSeriousA11yViolations(page: Page) {
  // After a client-side navigation Next.js applies the page metadata (title) asynchronously.
  await expect(page).toHaveTitle(/MoaazTech Squad/);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}
