import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { totp } from '../support/totp';
import { upstreamOrigin } from './support/config';
import { expectNoSeriousA11yViolations, signedInContext, signIn } from './support/helpers';

/**
 * CR-017 slice B2 (US-096, RULE-091): the authenticator app switch in Settings → Sign-in security.
 * TC-339 off: a plain switch (no warning, no password, no code), other sessions stay, the next sign-in uses the
 * e-mailed code. TC-338 on: a new QR code and key, the first app code confirms it (a wrong one is refused and the
 * field cleared), no alert e-mail. The specs share one owner: the app is always back ON when this file ends
 * (`afterAll` turns it on again if a test failed half-way). The main page uses the saved session, which is kept.
 */

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

const section = (p: Page) => p.getByTestId('authenticator');
const switchOf = (p: Page) => p.getByTestId('authenticator-switch');

async function openSettings(p: Page, locale: 'en' | 'ar' = 'en') {
  await p.goto(`/${locale}/settings`);
  await expect(section(p)).toBeVisible();
}

async function emailSubjects(p: Page): Promise<string[]> {
  const res = await p.request.get(`${upstreamOrigin}/__test/emails`);
  return ((await res.json()) as { subjects: string[] }).subjects;
}

/** Turns the app on through the switch and the first app code (TC-338). */
async function turnOn(p: Page): Promise<string> {
  await switchOf(p).click();
  const enroll = p.getByTestId('authenticator-enroll');
  await expect(enroll).toBeVisible();
  await expect(enroll.getByRole('img', { name: en.authenticator.qrAlt })).toBeVisible();
  const secret = (await enroll.getByTestId('totp-secret').textContent())!.trim();
  await enroll.locator('input[name=otp]').fill(totp(secret, new Date())); // ENH-002: submits itself
  await expect(section(p).getByText(en.authenticator.doneOn)).toBeVisible();
  await expect(switchOf(p)).toBeChecked();
  return secret;
}

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});

test.afterAll(async () => {
  // Leave the shared owner with the app on, whatever happened above.
  await openSettings(page);
  if (!(await switchOf(page).isChecked())) await turnOn(page);
  await context.close();
});

test('US-096 TC-339 turning the app off is a plain switch; other sessions stay; the next sign-in uses the e-mailed code', async ({
  browser,
}) => {
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  expect((await signIn(otherPage)).method).toBe('totp');

  await openSettings(page);
  await expect(section(page).getByText(en.authenticator.emailAlways)).toBeVisible();
  await expect(section(page).getByText(en.authenticator.honestNote)).toBeVisible();
  await expect(switchOf(page)).toBeChecked();
  const subjects = (await emailSubjects(page)).length;
  await switchOf(page).click();
  await expect(section(page).getByText(en.authenticator.doneOff)).toBeVisible();
  await expect(switchOf(page)).not.toBeChecked();
  // No warning, password or code was asked, and no alert e-mail was sent.
  await expect(section(page).locator('input')).toHaveCount(1); // the switch itself
  await expect(section(page).getByText(en.authenticator.suggestion)).toBeVisible();
  expect((await emailSubjects(page)).length).toBe(subjects);

  // The other session is still signed in.
  await otherPage.goto('/en/settings');
  await expect(otherPage).toHaveURL(/\/en\/settings$/);
  await other.close();

  // The next sign-in goes straight to the e-mailed code (no choice offered).
  const fresh = await browser.newContext();
  const freshPage = await fresh.newPage();
  expect((await signIn(freshPage)).method).toBe('email');
  await fresh.close();
});

test('US-096 TC-338 turning the app on shows a new QR code; a wrong first code is refused and cleared; the right one turns it on', async () => {
  await openSettings(page);
  await expect(switchOf(page)).not.toBeChecked();
  const subjects = (await emailSubjects(page)).length;
  await switchOf(page).click();
  const enroll = page.getByTestId('authenticator-enroll');
  await expect(enroll).toBeVisible();
  await expect(switchOf(page)).not.toBeChecked(); // EC-106: off until the first code
  const secret = (await enroll.getByTestId('totp-secret').textContent())!.trim();
  const right = totp(secret, new Date());
  const field = enroll.locator('input[name=otp]');
  await field.fill(right === '000000' ? '111111' : '000000');
  await expect(enroll.getByRole('alert').filter({ hasText: en.errors.MFA_CODE_INVALID })).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await field.fill(totp(secret, new Date()));
  await expect(section(page).getByText(en.authenticator.doneOn)).toBeVisible();
  await expect(switchOf(page)).toBeChecked();
  expect((await emailSubjects(page)).length).toBe(subjects); // no alert e-mail (Q-12)
});

test('US-096 NFR-009 the Arabic Sign-in security section is right to left and accessible', async () => {
  await openSettings(page, 'ar');
  await expect(section(page).getByText(ar.authenticator.title)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectNoSeriousA11yViolations(page);
});
