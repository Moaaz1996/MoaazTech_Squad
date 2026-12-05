import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import { currentCode, signIn } from './support/helpers';

/** US-001 Sign in securely — TC-001 (enrolment and sign-in), sign-out, wrong code. */

test.describe.configure({ mode: 'serial' });

test('US-001 TC-001 first sign-in enrols TOTP, shows 10 recovery codes once and signs in', async ({
  page,
}) => {
  const result = await signIn(page);
  expect(result.enrolled).toBe(true);
  expect(result.recoveryCodes).toHaveLength(10);
  for (const code of result.recoveryCodes) expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  // DEF-023 / ENH-002 (17-one-time-code.spec.ts) signs in once with a recovery code from this run.
  const saved = path.join('test-results', '.auth', 'recovery-codes.json');
  mkdirSync(path.dirname(saved), { recursive: true });
  writeFileSync(saved, JSON.stringify(result.recoveryCodes.slice(-2)));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.shell.welcomeTitle);
  // TC-205 TD-059: the browser accepted the `__Host-` cookie (Secure, Path=/, host-only).
  const cookie = (await page.context().cookies()).find((c) => c.name === '__Host-msq_session');
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  expect(cookie?.domain).toBe('127.0.0.1');
});

test('US-001 TC-001 later sign-ins ask for the 6-digit code; sign-out ends the session', async ({ page }) => {
  const result = await signIn(page);
  expect(result.enrolled).toBe(false);
  // CR-011 FR-101: sign-out lives in the profile menu at the bottom of the side menu.
  await page.getByRole('button', { name: /Account owner/ }).click();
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
