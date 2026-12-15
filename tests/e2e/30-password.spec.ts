import { expect, test, type Page } from '@playwright/test';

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
 * of a password shorter than 8 characters (RULE-096, TC-358). The specs share one owner: every test ends with the
 * owner's usual password back (the forgot-password test and the forced change set it again), and `afterAll` puts
 * it back at the fake identity provider if a test failed half-way. The authenticator app is on here (spec 29 leaves
 * it on), so codes come from the app or the fake mailbox. Every session ends with each change; later specs sign in
 * again through `signedInContext`.
 */

test.describe.configure({ mode: 'serial' });

const NEW_PASSWORD = 'e2e brand new passphrase';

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
  await setProviderPassword(page, E2E.ownerPassword);
  await context.close();
});

test('US-099 TC-342 Settings → Security → Change password: checks first, then the code; every session ends; sign in with the new password', async ({
  browser,
}) => {
  const other = await signedInContext(browser);
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page);
  await page.goto('/en/settings#change-password');
  const form = page.getByTestId('change-password');
  await expect(form).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // The two new values must match (compared in the browser).
  await form.locator('input[name=currentPassword]').fill(E2E.ownerPassword);
  await form.locator('input[name=newPassword]').fill(NEW_PASSWORD);
  await form.locator('input[name=confirmPassword]').fill(`${NEW_PASSWORD}x`);
  await form.getByRole('button', { name: en.changePassword.submit }).click();
  await expect(form.getByText(en.changePassword.mismatch)).toBeVisible();

  // Policy refusals come back with every reason before any code (TC-343).
  await form.locator('input[name=newPassword]').fill('short');
  await form.locator('input[name=confirmPassword]').fill('short');
  await form.getByRole('button', { name: en.changePassword.submit }).click();
  await expect(form.getByTestId('password-reasons')).toContainText(en.changePassword.reason_too_short);

  await form.locator('input[name=newPassword]').fill(NEW_PASSWORD);
  await form.locator('input[name=confirmPassword]').fill(NEW_PASSWORD);
  await form.getByRole('button', { name: en.changePassword.submit }).click();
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

  const step = page.getByTestId('forgot-new');
  await expect(step).toBeVisible();
  await step.locator('input[name=newPassword]').fill(E2E.ownerPassword);
  await step.locator('input[name=confirmPassword]').fill(E2E.ownerPassword);
  await step.getByRole('button', { name: en.forgotPassword.submitNew }).click();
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

test('US-099 TC-358 a password shorter than 8 characters: only the change screen and Sign out until it is changed', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await setProviderPassword(page, 'e2e-6c');
  await signInWith(page, 'e2e-6c');
  await expect(page).toHaveURL(/\/en\/change-password$/);
  await expect(page.getByText(en.changePassword.forcedBody)).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Every other page sends the session back here; the API refuses with PASSWORD_CHANGE_REQUIRED.
  await page.goto('/en/agents');
  await expect(page).toHaveURL(/\/en\/change-password$/);
  // In-page fetch: the browser sends the `__Host-` session cookie (spec 19 reads the API the same way).
  const api = await page.evaluate(async () => {
    const res = await fetch('/api/v1/settings');
    return { status: res.status, body: (await res.json()) as { code?: string } };
  });
  expect(api.status).toBe(403);
  expect(api.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  const me = await page.evaluate(
    async () => (await (await fetch('/api/v1/me')).json()) as { passwordChangeRequired: boolean },
  );
  expect(me.passwordChangeRequired).toBe(true);

  const form = page.getByTestId('change-password');
  await form.locator('input[name=currentPassword]').fill('e2e-6c');
  await form.locator('input[name=newPassword]').fill(E2E.ownerPassword);
  await form.locator('input[name=confirmPassword]').fill(E2E.ownerPassword);
  await form.getByRole('button', { name: en.changePassword.submit }).click();
  await form.getByTestId('change-password-use-app').click();
  await form.locator('input[name=otp]').fill(await currentCode(page));
  await expect(page).toHaveURL(/\/en\/sign-in\?changed=1$/);

  // The next sign-in with the 8+ character password is not marked.
  await signIn(page);
  await page.goto('/en/settings');
  await expect(page).toHaveURL(/\/en\/settings$/);
  await context.close();
});
