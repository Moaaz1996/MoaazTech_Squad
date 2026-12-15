import { expect, test, type Browser, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import { currentCode, emailedCode, resetEmailCodes } from './support/helpers';

/**
 * DEF-023 (phase 08 staging): on sign-in step 2 the browser showed part of the saved password in "Verification
 * code". ENH-002 (owner request 2026-12-01): six digits sign in without a click. CR-017: the authenticator app is
 * on (turned on in 02-sign-in.spec.ts), so after the password the owner chooses "Use my app" or "E-mail me a code";
 * recovery codes no longer exist (TC-336). Each test signs in from a fresh, signed-out browser context.
 */
test.describe.configure({ mode: 'serial' });

const VERIFY = '/api/v1/auth/mfa/verify';
const toArabicIndic = (digits: string) =>
  digits.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));

/** Signed-out page at the code step (after the password and the method choice), counting code requests. */
async function passwordStep(browser: Browser, locale: 'en' | 'ar' = 'en', method: 'app' | 'email' = 'app') {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  await resetEmailCodes(page); // RULE-090 limits of earlier tests must not starve this one
  const verifyCalls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes(VERIFY)) verifyCalls.push(r.postData() ?? '');
  });
  await page.goto(`/${locale}/sign-in`);
  await page.locator('#email').fill(E2E.ownerEmail);
  await page.locator('#password').fill(E2E.ownerPassword);
  await page.locator('form button[type=submit]').click();
  const t = locale === 'ar' ? ar : en;
  const choose = page.getByTestId('sign-in-choose');
  await expect(choose).toBeVisible();
  // CR-017 TC-332: no default; nothing is e-mailed until "E-mail me a code".
  await expect(choose.getByRole('button', { name: t.signIn.useApp })).toBeVisible();
  await expect(choose.getByRole('button', { name: t.signIn.emailMe })).toBeVisible();
  await choose.getByRole('button', { name: method === 'app' ? t.signIn.useApp : t.signIn.emailMe }).click();
  await expect(page.locator('#mfa-code')).toBeVisible();
  return { context, page, verifyCalls };
}

async function expectSignedIn(page: Page) {
  await expect(page).not.toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('TC-211 DEF-023 step 2 starts with an empty one-time-code text field and no password field', async ({
  browser,
}) => {
  const { context, page } = await passwordStep(browser);
  const field = page.locator('#mfa-code');
  // Before the fix this field was the password <input> re-used by React, still holding the password.
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('type', 'text');
  await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(field).toHaveAttribute('inputmode', 'numeric');
  await expect(field).toHaveAttribute('name', 'otp');
  await expect(field).toHaveAttribute('data-1p-ignore', 'true');
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await expect(page.locator('[autocomplete=current-password], [autocomplete=username]')).toHaveCount(0);
  await expect(page.locator('#password, #email')).toHaveCount(0);
  await context.close();
});

test('TC-211 ENH-002 US-001 typing 5 digits does nothing; the 6th digit signs in without a click', async ({
  browser,
}) => {
  const { context, page, verifyCalls } = await passwordStep(browser);
  const code = await currentCode(page);
  const field = page.locator('#mfa-code');
  await field.pressSequentially(code.slice(0, 5));
  await page.waitForTimeout(1_000);
  expect(verifyCalls).toEqual([]); // partial input never counts as an attempt
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await field.pressSequentially(code.slice(5));
  await expectSignedIn(page);
  expect(verifyCalls).toHaveLength(1); // exactly one request: no double submit
  expect(JSON.parse(verifyCalls[0]!)).toMatchObject({ code });
  await context.close();
});

test('TC-211 ENH-002 US-001 pasting 6 digits (Arabic page, Arabic-Indic digits with a space) signs in', async ({
  browser,
}) => {
  const { context, page, verifyCalls } = await passwordStep(browser, 'ar');
  await expect(page.getByText(ar.signIn.appCodeHelp)).toBeVisible();
  const code = await currentCode(page);
  const pasted = `${toArabicIndic(code.slice(0, 3))} ${toArabicIndic(code.slice(3))}`;
  await page.evaluate((text) => navigator.clipboard.writeText(text), pasted);
  await page.locator('#mfa-code').focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expectSignedIn(page);
  expect(verifyCalls).toHaveLength(1);
  expect(JSON.parse(verifyCalls[0]!)).toMatchObject({ code });
  await context.close();
});

test('TC-336 TC-332 US-098 the e-mailed code, pasted with spaces in Persian digits, signs in; there is no recovery-code option', async ({
  browser,
}) => {
  const { context, page, verifyCalls } = await passwordStep(browser, 'en', 'email');
  await expect(page.getByTestId('sign-in-code')).toContainText('e***@e***.test');
  await expect(page.getByText(/recovery/i)).toHaveCount(0);
  const code = await emailedCode(page);
  const persian = code.replace(/[0-9]/g, (d) => String.fromCharCode(0x06f0 + Number(d)));
  await page.evaluate(
    (text) => navigator.clipboard.writeText(text),
    `${persian.slice(0, 3)} ${persian.slice(3)}`,
  );
  await page.locator('#mfa-code').focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expectSignedIn(page);
  expect(verifyCalls).toHaveLength(1);
  expect(JSON.parse(verifyCalls[0]!)).toMatchObject({ method: 'email', code });
  expect(page.url()).not.toContain(code); // RULE-094: never in the URL
  await context.close();
});
