import { expect, test } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signIn } from './support/helpers';

/** US-052 (TC-161, TC-162) and US-050 (TC-156) on the settings page. */

test.describe.configure({ mode: 'serial' });

/**
 * Wall-clock minutes of a shown date and time such as "27 Nov 2026, 23:37" (en-GB, Western digits; a 12-hour
 * "Nov 27, 2026, 11:37 PM" is accepted too), so two readings can be compared however many minutes passed
 * between them (phase 06: the old check needed both readings to fall in the same minute).
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function wallClockMinutes(text: string): number {
  const t = text.replace(/\s+/g, ' ').trim();
  const month = MONTHS.findIndex((name) => t.includes(name));
  const year = /\b(\d{4})\b/.exec(t);
  const day = /\b(\d{1,2})\b(?!:)/.exec(t.replace(/\b\d{4}\b/, ''));
  const time = /(\d{1,2}):(\d{2})(?: ?([AP]M))?/.exec(t);
  expect(month >= 0 && year && day && time, `unexpected date format: ${text}`).toBeTruthy();
  let hour = Number(time![1]) % (time![3] ? 12 : 24);
  if (time![3] === 'PM') hour += 12;
  return Date.UTC(Number(year![1]), month, Number(day![1]), hour, Number(time![2])) / 60_000;
}

/** Allowed minutes between two readings of the clock within this test. */
const SLACK_MINUTES = 3;

test('US-052 TC-161 TC-162 default Asia/Riyadh with Western digits; Asia/Dubai shows one hour later', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/en/settings');
  await expect(page.locator('#timeZone')).toHaveValue('Asia/Riyadh');
  const shown = async () => (await page.getByTestId('now-in-zone').textContent())!;
  const before = await shown();
  expect(before).toMatch(/\d{4}/);
  expect(before).not.toMatch(/[٠-٩]/);
  const riyadh = wallClockMinutes(before);

  await page.locator('#timeZone').selectOption('Asia/Dubai');
  await page.getByRole('button', { name: en.settings.save, exact: true }).click();
  await expect(page.getByRole('status')).toHaveText(en.settings.saved);
  await expect(page.locator('#timeZone')).toHaveValue('Asia/Dubai');
  await expect(page.getByTestId('now-in-zone')).not.toHaveText(before);
  // Dubai (UTC+4) is one hour ahead of Riyadh (UTC+3), plus the minutes that passed meanwhile.
  const dubaiAhead = wallClockMinutes(await shown()) - riyadh;
  expect(dubaiAhead).toBeGreaterThanOrEqual(60);
  expect(dubaiAhead).toBeLessThanOrEqual(60 + SLACK_MINUTES);
  await expectNoSeriousA11yViolations(page);

  // Restore the default so the suite can run again (the phone project repeats this file).
  await page.locator('#timeZone').selectOption('Asia/Riyadh');
  await page.getByRole('button', { name: en.settings.save, exact: true }).click();
  await expect(page.locator('#timeZone')).toHaveValue('Asia/Riyadh');
  await expect.poll(async () => wallClockMinutes(await shown()) - riyadh).toBeLessThan(60);
  const back = wallClockMinutes(await shown()) - riyadh;
  expect(back).toBeGreaterThanOrEqual(0);
  expect(back).toBeLessThanOrEqual(SLACK_MINUTES);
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
