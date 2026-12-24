import { expect, test, type Locator, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E, upstreamOrigin } from './support/config';

import {
  currentCode,
  emailedCode,
  expectNoSeriousA11yViolations,
  resetEmailCodes,
  signedInContext,
  signIn,
} from './support/helpers';

/**
 * CR-017 slice B3: change password (US-099, TC-342), forgot password (US-100, TC-352, TC-353) and the forced change
 * (RULE-096, TC-358). CR-018: the live rules list and the disabled button until every rule is met and the confirm
 * value matches, in English and Arabic (US-101, RULE-098, TC-367, TC-368, TC-373), server-only checks after submit
 * (same as current), the forced change for any password that breaks RULE-097 (TC-371), and the certain save result
 * (US-102, RULE-099): "not saved" (TC-375) and "could not confirm yet" finished by the background check (TC-376).
 * The specs share one owner: every test ends with the owner's usual password back (the forgot-password test and the
 * forced change set it again), and `afterAll` puts it back at the fake identity provider (and the normal save mode)
 * if a test failed half-way. The authenticator app is on here (spec 29 leaves it on), so codes come from the app or
 * the fake mailbox. Every session ends with each change; later specs sign in again through `signedInContext`.
 */

test.describe.configure({ mode: 'serial' });

// RULE-097 compliant test values, built from parts.
const NEW_PASSWORD = ['E2e', '#', 'Brand', '42', 'New'].join('');
const RULE_IDS = ['length', 'uppercase', 'lowercase', 'digit', 'special', 'allowed'] as const;

async function setSaveMode(page: Page, mode: 'normal' | 'refuse' | 'silent'): Promise<void> {
  const res = await page.request.post(`${upstreamOrigin}/__test/password-save`, { data: { mode } });
  expect(res.ok()).toBe(true);
}

/** The rules that are met, in list order (RULE-098: each line says met / not met). */
async function metRules(scope: Locator): Promise<string[]> {
  const met: string[] = [];
  for (const id of RULE_IDS) {
    if ((await scope.getByTestId(`password-rule-${id}`).getAttribute('data-met')) === 'true') met.push(id);
  }
  return met;
}

async function setProviderPassword(page: Page, password: string): Promise<void> {
  const res = await page.request.post(`${upstreamOrigin}/__test/password`, { data: { password } });
  expect(res.ok()).toBe(true);
}

/** Password step, then "Use my app" (the app is on) or the e-mailed code. */
async function signInWith(page: Page, password: string): Promise<void> {
  await resetEmailCodes(page);
  await page.goto('/en/sign-in');
  await page.locator('#email').fill(E2E.ownerEmail);
  await page.locator('#password').fill(password);
  await page.locator('form button[type=submit]').click();
  const choose = page.getByTestId('sign-in-choose');
  const code = page.locator('#mfa-code');
  await expect(choose.or(code)).toBeVisible();
  if (await choose.isVisible()) {
    await choose.getByRole('button', { name: en.signIn.useApp }).click();
    await page.locator('#mfa-code').fill(await currentCode(page));
  } else {
    await code.fill(await emailedCode(page));
  }
}

test.afterAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await setSaveMode(page, 'normal');
  await setProviderPassword(page, E2E.ownerPassword);
  await context.close();
});

test('US-099 US-101 TC-342 TC-367 TC-368 TC-373 Change password: the live rules list, the button stays off until every rule and the confirm match; then the code; every session ends', async ({
  browser,
}) => {
  const other = await signedInContext(browser);
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page);
  await page.goto('/en/settings#change-password');
  const form = page.getByTestId('change-password');
  await expect(form).toBeVisible();
  const rules = form.getByTestId('password-rules');
  const submit = form.getByTestId('change-password-submit');
  // RULE-098: the owner's exact texts (CR-018 §3.5), every rule not met yet, the button off.
  await expect(rules).toContainText(en.passwordRules.title);
  for (const id of RULE_IDS)
    await expect(rules.getByTestId(`password-rule-${id}`)).toContainText(en.passwordRules[id]);
  await expect(submit).toBeDisabled();
  await expectNoSeriousA11yViolations(page);

  // Each line changes while typing (TC-367: S, Sq, Squad, Squad#, Squad#2026).
  await form.locator('input[name=currentPassword]').fill(E2E.ownerPassword);
  const input = form.locator('input[name=newPassword]');
  const steps: [string, string[]][] = [
    ['S', ['uppercase', 'allowed']],
    ['Sq', ['uppercase', 'lowercase', 'allowed']],
    ['Squad', ['uppercase', 'lowercase', 'allowed']],
    ['Squad#', ['uppercase', 'lowercase', 'special', 'allowed']],
    [['Squad#', '2026'].join(''), [...RULE_IDS]],
  ];
  for (const [value, met] of steps) {
    await input.fill(value);
    await expect.poll(() => metRules(rules)).toEqual(met);
    await expect(submit).toBeDisabled(); // the confirm field is still empty
  }
  await expect(form.getByTestId('password-rules-status')).toHaveText('6 of 6 password rules met.');
  // A space breaks the "allowed characters" rule at once.
  await input.fill(['Squad# ', '2026'].join(''));
  await expect(rules.getByTestId('password-rule-allowed')).toHaveAttribute('data-met', 'false');

  // TC-373: the confirm value must match exactly (letter case too); the hint says so; the button stays off.
  await input.fill(NEW_PASSWORD);
  const confirm = form.locator('input[name=confirmPassword]');
  await confirm.fill(NEW_PASSWORD.toLowerCase());
  await expect(form.getByTestId('confirm-hint')).toHaveText(en.passwordRules.reason_confirm_mismatch);
  await expect(confirm).toHaveAttribute('aria-invalid', 'true');
  await expect(submit).toBeDisabled();
  await confirm.fill('');
  await expect(form.getByTestId('confirm-hint')).toHaveText(en.passwordRules.confirmRequired);

  // Server-only checks after submit (RULE-098): the same as the current password.
  await input.fill(E2E.ownerPassword);
  await confirm.fill(E2E.ownerPassword);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(form.getByTestId('password-reasons')).toContainText(en.passwordRules.reason_same_as_current);

  await input.fill(NEW_PASSWORD);
  await confirm.fill(NEW_PASSWORD);
  await expect(form.getByTestId('confirm-hint')).toHaveText('');
  await submit.click();
  // App on: the owner chooses; nothing is e-mailed until then.
  await expect(form.getByTestId('change-password-choose')).toBeVisible();
  await form.getByTestId('change-password-use-app').click();
  await form.locator('input[name=otp]').fill(await currentCode(page)); // submits at six digits

  await expect(page).toHaveURL(/\/en\/sign-in\?changed=1$/);
  await expect(page.getByText(en.signIn.passwordChanged)).toBeVisible();

  // Every session ended, the other browser too.
  const probe = await other.newPage();
  await probe.goto('/en/agents');
  await expect(probe).toHaveURL(/\/en\/sign-in/);
  await other.close();

  await signInWith(page, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/en$/);
  await context.close();
});

test('US-100 TC-352 TC-353 Forgot password from the sign-in page: the same answer, the e-mailed code, the app code (app on), the new password twice', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await resetEmailCodes(page);
  await page.goto('/en/sign-in');
  await page.getByTestId('forgot-link').click();
  await expect(page).toHaveURL(/\/en\/forgot-password$/);
  await expect(page.getByRole('heading', { name: en.forgotPassword.title })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.locator('input[name=email]').fill(E2E.ownerEmail);
  await page.getByRole('button', { name: en.forgotPassword.submit }).click();
  await expect(page.getByText(en.forgotPassword.sent)).toBeVisible();
  await page.locator('input[name=otp]').fill(await emailedCode(page));

  await expect(page.getByTestId('forgot-app')).toBeVisible();
  await expect(page.getByText(en.forgotPassword.phoneLost)).toBeVisible();
  await page.locator('input[name=otp]').fill(await currentCode(page));

  // RULE-098 on the reset screen too: the rules list, the button off until every rule is met and the confirm matches.
  const step = page.getByTestId('forgot-new');
  await expect(step).toBeVisible();
  const submitNew = step.getByRole('button', { name: en.forgotPassword.submitNew });
  await expect(step.getByTestId('password-rules')).toContainText(en.passwordRules.length);
  await expect(submitNew).toBeDisabled();
  await step.locator('input[name=newPassword]').fill(E2E.ownerPassword);
  await expect.poll(() => metRules(step)).toEqual([...RULE_IDS]);
  await expect(submitNew).toBeDisabled();
  await step.locator('input[name=confirmPassword]').fill(E2E.ownerPassword);
  await expect(submitNew).toBeEnabled();
  await submitNew.click();
  await expect(page).toHaveURL(/\/en\/sign-in\?reset=1$/);
  await expect(page.getByText(en.signIn.passwordReset)).toBeVisible();

  // The usual password is back: the shared sign-in helper works again.
  await signIn(page);
  await context.close();
});

test('US-100 TC-354 an unknown address gets the same answer (no account enumeration); Arabic page', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/ar/forgot-password');
  await expect(page.getByRole('heading', { name: ar.forgotPassword.title })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.locator('input[name=email]').fill('nobody@example.test');
  await page.getByRole('button', { name: ar.forgotPassword.submit }).click();
  await expect(page.getByText(ar.forgotPassword.sent)).toBeVisible();
  await context.close();
});

test("US-101 TC-367 TC-368 Arabic, 360 px: the rules list in the owner's Arabic texts, live, the button off until every rule and the confirm match", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await signIn(page); // the helper picks "Use my app" by its English name; the Arabic page is opened next
  await page.goto('/ar/settings#change-password');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const form = page.getByTestId('change-password');
  const rules = form.getByTestId('password-rules');
  await expect(rules).toContainText(ar.passwordRules.title);
  for (const id of RULE_IDS)
    await expect(rules.getByTestId(`password-rule-${id}`)).toContainText(ar.passwordRules[id]);
  const submit = form.getByTestId('change-password-submit');
  await expect(submit).toHaveText(ar.changePassword.submit);
  await expect(submit).toBeDisabled();
  await form.locator('input[name=currentPassword]').fill(E2E.ownerPassword);
  const input = form.locator('input[name=newPassword]');
  // Arabic letters and digits are not allowed (RULE-097).
  await input.fill(['Squad#', '2026', 'ب'].join(''));
  await expect(rules.getByTestId('password-rule-allowed')).toHaveAttribute('data-met', 'false');
  await input.fill(NEW_PASSWORD);
  await expect.poll(() => metRules(rules)).toEqual([...RULE_IDS]);
  await expect(form.getByTestId('password-rules-status')).toHaveText(
    ar.passwordRules.status.replace('{met}', '6').replace('{total}', '6'),
  );
  await form.locator('input[name=confirmPassword]').fill(`${NEW_PASSWORD}x`);
  await expect(form.getByTestId('confirm-hint')).toHaveText(ar.passwordRules.reason_confirm_mismatch);
  await expect(submit).toBeDisabled();
  await form.locator('input[name=confirmPassword]').fill(NEW_PASSWORD);
  await expect(submit).toBeEnabled();
  // The rules list fits the 360 px screen (no sideways scrolling).
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yViolations(page);
  await context.close(); // nothing submitted: the password is unchanged
});

test('US-102 TC-375 TC-376 the save result is never unknown: "not saved" keeps the session; "could not confirm yet" is finished by the background check', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page);
  await page.goto('/en/settings#change-password');
  const form = page.getByTestId('change-password');

  async function change(): Promise<void> {
    await form.locator('input[name=currentPassword]').fill(E2E.ownerPassword);
    await form.locator('input[name=newPassword]').fill(NEW_PASSWORD);
    await form.locator('input[name=confirmPassword]').fill(NEW_PASSWORD);
    await form.getByTestId('change-password-submit').click();
    await form.getByTestId('change-password-use-app').click();
    await form.locator('input[name=otp]').fill(await currentCode(page));
  }

  // TC-375: a definite refusal: "Your password was not changed. Try again."; the form is back; still signed in.
  await setSaveMode(page, 'refuse');
  await change();
  await expect(form.getByText(en.errors.PASSWORD_NOT_SAVED)).toBeVisible();
  await expect(form.getByTestId('change-password-check')).toBeVisible();
  await expect(page).toHaveURL(/\/en\/settings/);
  await page.goto('/en/agents');
  await expect(page).toHaveURL(/\/en\/agents$/);

  // TC-376: no answer: "could not confirm yet"; then the provider answers and the page follows the result.
  await page.goto('/en/settings#change-password');
  await setSaveMode(page, 'silent');
  await change();
  const pending = form.getByTestId('password-save-pending');
  await expect(pending).toContainText(en.passwordRules.savePendingNow);
  // A new attempt while the save is pending is refused (API-122 409 PASSWORD_SAVE_PENDING) ...
  const meBody = await page.evaluate(
    async () => (await (await fetch('/api/v1/me')).json()) as { passwordSavePending: boolean },
  );
  expect(meBody.passwordSavePending).toBe(true);
  await setSaveMode(page, 'normal');
  // ... and the background check (2 s in the e2e stack) saves it: every session ends, this page goes to sign-in.
  await expect(page).toHaveURL(/\/en\/sign-in\?changed=1$/, { timeout: 20_000 });
  await signInWith(page, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/en$/);
  await setProviderPassword(page, E2E.ownerPassword);
  await context.close();
});

test('US-099 US-101 TC-358 TC-371 a password that breaks the rules (here no capital letter): only the change screen and Sign out until it is changed', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const old = ['e2e', '-', 'no', '-', 'capital', '1'].join(''); // 15 characters, no capital letter
  await setProviderPassword(page, old);
  await signInWith(page, old);
  await expect(page).toHaveURL(/\/en\/change-password$/);
  await expect(page.getByText(en.changePassword.forcedBody)).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Every other page sends the session back here; the API refuses with PASSWORD_CHANGE_REQUIRED.
  await page.goto('/en/agents');
  await expect(page).toHaveURL(/\/en\/change-password$/);
  // In-page fetch: the browser sends the `__Host-` session cookie (spec 19 reads the API the same way).
  const api = await page.evaluate(async () => {
    const res = await fetch('/api/v1/settings', {
      headers: {
        'x-account-id': document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
      },
    });
    return { status: res.status, body: (await res.json()) as { code?: string } };
  });
  expect(api.status).toBe(403);
  expect(api.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  const me = await page.evaluate(
    async () => (await (await fetch('/api/v1/me')).json()) as { passwordChangeRequired: boolean },
  );
  expect(me.passwordChangeRequired).toBe(true);

  // The forced change screen has the same rules list (RULE-098); the old password is accepted as the current one.
  const form = page.getByTestId('change-password');
  await expect(form.getByTestId('password-rules')).toBeVisible();
  await form.locator('input[name=currentPassword]').fill(old);
  await form.locator('input[name=newPassword]').fill(E2E.ownerPassword);
  await form.locator('input[name=confirmPassword]').fill(E2E.ownerPassword);
  await form.getByTestId('change-password-submit').click();
  await form.getByTestId('change-password-use-app').click();
  await form.locator('input[name=otp]').fill(await currentCode(page));
  await expect(page).toHaveURL(/\/en\/sign-in\?changed=1$/);

  // The next sign-in with the compliant password is not marked.
  await signIn(page);
  await page.goto('/en/settings');
  await expect(page).toHaveURL(/\/en\/settings$/);
  await context.close();
});
