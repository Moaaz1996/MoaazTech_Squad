import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { totp } from '../support/totp';
import { E2E, upstreamOrigin } from './support/config';
import { currentCode, expectNoSeriousA11yViolations, signedInContext, signIn } from './support/helpers';

/**
 * CR-016 Wave A (ENH-009): US-096 optional second factor, from Settings → Sign-in security.
 * TC-314 turning off asks for the warning, the password and a current code; TC-315 the password alone then signs in;
 * TC-316 turning on shows the QR code, asks for the first code and shows 10 new recovery codes once; TC-318 other
 * sessions are signed out and an alert e-mail is sent; TC-001 is re-run once the factor is on again.
 *
 * The specs share one owner: the factor is always back ON when this file ends (`afterAll` turns it on again if a
 * test failed half-way), and the new recovery codes replace the ones saved by 02-sign-in.spec.ts. Sign-ins here: three
 * (the endpoint allows 10 a minute per IP, API-002). The main page uses the saved session, which is kept.
 */

test.describe.configure({ mode: 'serial' });

const RECOVERY_FILE = path.join('test-results', '.auth', 'recovery-codes.json');

let context: BrowserContext;
let page: Page;
/** A session signed in with the password alone while the factor is off (signed out by turning it on). */
let passwordOnly: BrowserContext | undefined;

const section = (p: Page) => p.getByTestId('second-factor');
const switchOf = (p: Page) => p.getByTestId('second-factor-switch');

async function openSettings(p: Page, locale: 'en' | 'ar' = 'en') {
  await p.goto(`/${locale}/settings`);
  await expect(section(p)).toBeVisible();
}

/** Signs in with the password only (TC-315): no code step, straight into the app. */
async function signInPasswordOnly(browser: Browser): Promise<BrowserContext> {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  let verifyCalls = 0;
  p.on('request', (r) => {
    if (/\/api\/v1\/auth\/(mfa\/verify|mfa\/enroll|recovery)/.test(r.url())) verifyCalls += 1;
  });
  await p.goto('/en/sign-in');
  await p.locator('#email').fill(E2E.ownerEmail);
  await p.locator('#password').fill(E2E.ownerPassword);
  await p.locator('form button[type=submit]').click();
  await expect(p).toHaveURL(/\/en$/);
  await expect(p.locator('#mfa-code')).toHaveCount(0);
  expect(verifyCalls).toBe(0);
  const cookie = (await ctx.cookies()).find((c) => c.name === '__Host-msq_session');
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  await p.close();
  return ctx;
}

/** TC-316: turns the factor on through the UI and returns the 10 new recovery codes. */
async function turnOn(p: Page): Promise<string[]> {
  await openSettings(p);
  await expect(switchOf(p)).not.toBeChecked();
  await switchOf(p).click();
  const form = p.getByTestId('second-factor-on');
  await expect(form).toBeVisible();
  await form.locator('input[name=password]').fill(E2E.ownerPassword);
  await form.getByRole('button', { name: en.secondFactor.continue }).click();
  const enroll = p.getByTestId('second-factor-enroll');
  await expect(enroll).toBeVisible();
  await expect(enroll.getByRole('img', { name: en.secondFactor.qrAlt })).toBeVisible();
  const secret = (await enroll.getByTestId('second-factor-secret').textContent())!.trim();
  expect(secret).toMatch(/^[A-Z2-7]+=*$/);
  // ENH-002: six digits submit the code by themselves.
  await enroll.locator('input[name=otp]').fill(totp(secret, new Date()));
  const list = p.getByTestId('second-factor-recovery-codes');
  await expect(list).toBeVisible();
  const codes = (await list.locator('li').allTextContents()).map((s) => s.trim());
  // 17-one-time-code.spec.ts (and its retries) sign in with codes from this file: keep it current.
  mkdirSync(path.dirname(RECOVERY_FILE), { recursive: true });
  writeFileSync(RECOVERY_FILE, JSON.stringify(codes.slice(-2)));
  await p.getByRole('button', { name: en.secondFactor.recoveryDone }).click();
  await expect(list).toHaveCount(0);
  await expect(switchOf(p)).toBeChecked();
  return codes;
}

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});

test.afterAll(async () => {
  // Never leave the shared owner with the factor off (a failed test above): later specs sign in with a code.
  try {
    await openSettings(page);
    if (!(await switchOf(page).isChecked())) await turnOn(page);
  } finally {
    await passwordOnly?.close();
    await context.close();
  }
});

test('US-096 TC-314 TC-318 turning off needs the warning, password and current code; other sessions end; e-mail sent', async ({
  browser,
}) => {
  // Another signed-in session (two steps: the factor is on), which turning off must sign out (Q-12).
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  expect((await signIn(otherPage)).enrolled).toBe(false);

  await openSettings(page);
  await expect(section(page).getByRole('heading', { name: en.secondFactor.title })).toBeVisible();
  await expect(switchOf(page)).toBeChecked();
  await expect(section(page).getByText(en.secondFactor.stateOn)).toBeVisible();
  await switchOf(page).click();
  // The switch only opens the flow: nothing changed yet.
  await expect(switchOf(page)).toBeChecked();
  const form = page.getByTestId('second-factor-off');
  await expect(form).toBeVisible();
  await expect(form.getByText(en.secondFactor.warning)).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const accept = form.getByLabel(en.secondFactor.warningAccept);
  const code = form.locator('input[name=otp]');
  await form.locator('input[name=password]').fill(E2E.ownerPassword);
  // The warning must be accepted first: six digits do not submit an invalid form (ENH-002).
  const good = await currentCode(page);
  await code.fill(good);
  await expect(switchOf(page)).toBeChecked();
  await expect(page.getByText(en.secondFactor.doneOff)).toHaveCount(0);
  await accept.check();
  await code.fill('');

  // TC-318: a wrong code is refused; the field is cleared and the setting stays on.
  await code.fill(good === '000000' ? '111111' : '000000');
  await expect(form.getByRole('alert').filter({ hasText: en.errors.MFA_CODE_INVALID })).toBeVisible();
  await expect(code).toHaveValue('');
  await expect(switchOf(page)).toBeChecked();

  await form.locator('input[name=otp]').fill(await currentCode(page));
  await expect(page.getByText(en.secondFactor.doneOff)).toBeVisible();
  await expect(switchOf(page)).not.toBeChecked();
  await expect(section(page).getByText(en.secondFactor.stateOff)).toBeVisible();

  // Q-12: the other session is signed out; this one is kept.
  await otherPage.goto('/en/settings');
  await expect(otherPage).toHaveURL(/\/en\/sign-in$/);
  await other.close();
  await page.reload();
  await expect(switchOf(page)).not.toBeChecked();

  // Q-13: the security alert goes out by e-mail (sent at the next scheduler tick).
  await expect
    .poll(
      async () =>
        ((await (await page.request.get(`${upstreamOrigin}/__test/emails`)).json()) as { subjects: string[] })
          .subjects,
    )
    .toContain(en.notificationTemplates.secondFactorOff.title);
});

test('US-096 TC-315 with the second factor off, the password alone signs in', async ({ browser }) => {
  passwordOnly = await signInPasswordOnly(browser);
  const p = await passwordOnly.newPage();
  await openSettings(p);
  await expect(switchOf(p)).not.toBeChecked();
  await p.close();
});

test('US-096 TC-316 Arabic: the section is right to left in Arabic and the turn-on step is labelled', async () => {
  await openSettings(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(section(page).getByRole('heading', { name: ar.secondFactor.title })).toBeVisible();
  await expect(page.getByRole('switch', { name: ar.secondFactor.switchLabel })).not.toBeChecked();
  await switchOf(page).click();
  const form = page.getByTestId('second-factor-on');
  await expect(form.getByLabel(ar.secondFactor.password)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await form.getByRole('button', { name: ar.secondFactor.cancel }).click();
  await expect(form).toHaveCount(0);
  await expect(switchOf(page)).not.toBeChecked();
});

test('US-096 TC-316 turning on: QR code, first code, 10 new recovery codes; the password-only session ends', async () => {
  const codes = await turnOn(page);
  expect(codes).toHaveLength(10);
  for (const c of codes) expect(c).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  await expect(page.getByText(en.secondFactor.stateOn)).toBeVisible();
  // Q-12: the session signed in with the password alone is signed out.
  const p = await passwordOnly!.newPage();
  await p.goto('/en/settings');
  await expect(p).toHaveURL(/\/en\/sign-in$/);
  await p.close();
});

test('US-001 TC-001 re-run: with the factor on again, sign-in asks for the password and the 6-digit code', async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const result = await signIn(p);
  // The new factor is verified: no enrolment step, the code step comes after the password.
  expect(result.enrolled).toBe(false);
  await expect(p.getByRole('heading', { level: 1 })).toHaveText(en.shell.welcomeTitle);
  await ctx.close();
});
