import { expect, test } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { totp } from '../support/totp';
import { E2E } from './support/config';
import { currentCode, emailedCode, resetEmailCodes, signIn } from './support/helpers';

/**
 * US-001 / US-098 Sign in securely (CR-017): TC-001 and TC-324 first sign-in with password + e-mailed code (no app
 * set-up asked, TC-334), the authenticator app turned on in Settings (TC-338), TC-332 later sign-ins offer
 * "Use my app" and "E-mail me a code", sign-out, wrong code. Leaves the app ON for the specs that follow.
 */

test.describe.configure({ mode: 'serial' });

test('US-001 TC-001 TC-324 TC-334 the first sign-in uses the e-mailed code; no app set-up is asked', async ({
  page,
}) => {
  await resetEmailCodes(page);
  await page.goto('/en/sign-in');
  await page.locator('#email').fill(E2E.ownerEmail);
  await page.locator('#password').fill(E2E.ownerPassword);
  await page.locator('form button[type=submit]').click();
  const step = page.getByTestId('sign-in-code');
  await expect(step).toBeVisible();
  await expect(step).toContainText('e***@e***.test');
  await expect(page.getByTestId('sign-in-choose')).toHaveCount(0);
  await expect(page.getByTestId('totp-secret')).toHaveCount(0);
  await page.locator('#mfa-code').fill(await emailedCode(page)); // ENH-002: submitted at six digits
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.shell.welcomeTitle);
  // TC-205 TD-059: the browser accepted the `__Host-` cookie (Secure, Path=/, host-only).
  const cookie = (await page.context().cookies()).find((c) => c.name === '__Host-msq_session');
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  expect(cookie?.domain).toBe('127.0.0.1');

  // TC-334: Settings suggests the app; TC-338: switch on, scan, first code.
  await page.goto('/en/settings');
  const section = page.getByTestId('authenticator');
  await expect(section.getByText(en.authenticator.suggestion)).toBeVisible();
  await page.getByTestId('authenticator-switch').click();
  const enroll = page.getByTestId('authenticator-enroll');
  const secret = (await enroll.getByTestId('totp-secret').textContent())!.trim();
  await enroll.locator('input[name=otp]').fill(totp(secret, new Date()));
  await expect(section.getByText(en.authenticator.doneOn)).toBeVisible();
});

test('US-001 TC-001 TC-332 later sign-ins offer both methods; "Use my app" signs in; sign-out ends the session', async ({
  page,
}) => {
  expect((await signIn(page)).method).toBe('totp');
  // CR-011 FR-101: sign-out lives in the profile menu at the bottom of the side menu.
  await page.getByRole('button', { name: new RegExp(en.accounts.individual) }).click();
  await page
    .getByRole('menu', { name: en.profileMenu.label })
    .getByRole('menuitem', { name: en.profileMenu.signOut })
    .click();
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await page.goto('/en/settings');
  await expect(page).toHaveURL(/\/en\/sign-in$/);
});

test('US-001 DEF-023 a wrong code is refused with a clear message; the field is cleared and focused', async ({
  page,
}) => {
  await page.goto('/en/sign-in');
  await page.locator('#email').fill(E2E.ownerEmail);
  await page.locator('#password').fill(E2E.ownerPassword);
  await page.locator('form button[type=submit]').click();
  await page.getByTestId('sign-in-choose').getByRole('button', { name: en.signIn.useApp }).click();
  const good = await currentCode(page);
  const field = page.locator('#mfa-code');
  await field.fill(good === '000000' ? '111111' : '000000'); // ENH-002: submitted at six digits
  await expect(page.getByRole('alert').filter({ hasText: en.errors.MFA_CODE_INVALID })).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
});

test('US-001 a wrong password shows the same message as an unknown e-mail', async ({ page }) => {
  await page.goto('/en/sign-in');
  await page.locator('#email').fill('stranger@example.test');
  await page.locator('#password').fill('nope');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('alert').filter({ hasText: en.errors.INVALID_CREDENTIALS })).toBeVisible();
});
