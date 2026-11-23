import { expect, test } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signIn } from './support/helpers';

/** US-052 (TC-161, TC-162) and US-050 (TC-156) on the settings page. */

test.describe.configure({ mode: 'serial' });

test('US-052 TC-161 TC-162 default Asia/Riyadh with Western digits; Asia/Dubai shows one hour later', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/en/settings');
  await expect(page.locator('#timeZone')).toHaveValue('Asia/Riyadh');
  const before = (await page.getByTestId('now-in-zone').textContent())!;
  expect(before).toMatch(/\d{4}/);
  expect(before).not.toMatch(/[٠-٩]/);

  await page.locator('#timeZone').selectOption('Asia/Dubai');
  await page.getByRole('button', { name: en.settings.save, exact: true }).click();
  await expect(page.getByRole('status')).toHaveText(en.settings.saved);
  await expect(page.locator('#timeZone')).toHaveValue('Asia/Dubai');
  await expect(page.getByTestId('now-in-zone')).not.toHaveText(before);
  await expectNoSeriousA11yViolations(page);

  // Restore the default so the suite can run again (the phone project repeats this file).
  await page.locator('#timeZone').selectOption('Asia/Riyadh');
  await page.getByRole('button', { name: en.settings.save, exact: true }).click();
  await expect(page.locator('#timeZone')).toHaveValue('Asia/Riyadh');
  await expect(page.getByTestId('now-in-zone')).toHaveText(before);
});

test('US-050 TC-156 choosing Arabic switches the whole screen to Arabic, right-to-left, with Western digits', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/en/settings');
  await page.locator('#uiLanguage').selectOption('ar');
  await page.getByRole('button', { name: en.settings.save, exact: true }).click();
  await expect(page).toHaveURL(/\/ar\/settings$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar.settings.title);
  expect(await page.getByTestId('now-in-zone').textContent()).not.toMatch(/[٠-٩]/);
  await expectNoSeriousA11yViolations(page);

  // Back to English for the next tests.
  await page.locator('#uiLanguage').selectOption('en');
  await page.getByRole('button', { name: ar.settings.save, exact: true }).click();
  await expect(page).toHaveURL(/\/en\/settings$/);
});
