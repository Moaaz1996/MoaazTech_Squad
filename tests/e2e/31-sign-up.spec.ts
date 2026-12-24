import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import {
  emailedCode,
  expectNoSeriousA11yViolations,
  fakeTurnstile,
  resetEmailCodes,
} from './support/helpers';

/**
 * CR-020 C2 (US-103, US-105, US-106): the free sign-up through the screens, the account that waits for activation, a
 * second account and the switch, a tab that still shows the former account (TC-398), and the 30-minute sign-out
 * (RULE-065). Every person here is new; the shared owner is not touched.
 */
test.describe.configure({ mode: 'serial' });

const PASSWORD = ['E2e', '-', 'Sara', '7', 'Pass'].join('');
const ORGANIZATION = 'شركة سارة & Co';
let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
  await fakeTurnstile(page);
});
test.afterAll(async () => {
  await context.close();
});

const accountButton = (p: Page) => p.getByTestId('profile-button');

test('US-103 TC-380 TC-381 an organization signs up, confirms the e-mailed code and is signed in', async () => {
  await resetEmailCodes(page);
  await page.goto('/en/sign-up');
  const form = page.getByTestId('sign-up-form');
  await form.getByTestId('account-type-organization').check();
  await form.locator('input[name=email]').fill('sara.e2e@example.test');
  await form.locator('input[name=newPassword]').fill(PASSWORD);
  await form.locator('input[name=confirmPassword]').fill(PASSWORD);
  const submit = form.locator('button[type=submit]');
  await submit.click();
  // RULE-101: an organization needs a name, and the terms must be accepted.
  await expect(form.getByText(en.newAccount.nameInvalid)).toBeVisible();
  await form.getByTestId('organization-name').fill(ORGANIZATION);
  await submit.click();
  await expect(form.getByText(en.signUp.acceptFirst)).toBeVisible();
  await form.locator('input[name=acceptTerms]').check();
  await submit.click();

  const step = page.getByTestId('sign-up-code');
  await expect(step).toContainText('s***@e***.test');
  await expectNoSeriousA11yViolations(page);
  const code = await emailedCode(page);
  await step.locator('input[name=otp]').fill(code === '000000' ? '111111' : '000000');
  await expect(step.getByRole('alert')).toHaveText(en.errors.MFA_CODE_INVALID);
  await step.locator('input[name=otp]').fill(code);
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByTestId('account-waiting')).toContainText(en.accounts.waitingTitle);
  await expect(page.getByTestId('profile-button-account')).toHaveText(ORGANIZATION);
  await expectNoSeriousA11yViolations(page);
});

test('US-103 RULE-119 an account that waits for activation can look around but not change anything', async () => {
  await page.goto('/en/settings');
  await page.getByTestId('organization-name-setting').fill('Sara Consulting');
  await page
    .getByRole('region', { name: en.accounts.organizationTitle })
    .getByRole('button', { name: en.accounts.save })
    .click();
  await expect(
    page.getByRole('region', { name: en.accounts.organizationTitle }).getByRole('alert'),
  ).toHaveText(en.errors.ACCOUNT_READ_ONLY);
  const status = await page.evaluate(async () => {
    const account = document.querySelector('meta[name="msq-account-id"]')!.getAttribute('content')!;
    const res = await fetch('/api/v1/notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-requested-with': 'msq', 'x-account-id': account },
      body: JSON.stringify({ body: 'not allowed yet' }),
    });
    return `${res.status} ${((await res.json()) as { code: string }).code}`;
  });
  expect(status).toBe('403 ACCOUNT_READ_ONLY');
});

test('US-106 US-105 TC-397 a second account, the switch, and the tab that still shows the first (TC-383, TC-398)', async () => {
  await page.goto('/en');
  const former = await page.getByTestId('profile-button-account').innerText();
  const second = await context.newPage();
  await second.goto('/en');
  await accountButton(second).click();
  await second.getByRole('menuitem', { name: en.accounts.create }).click();
  await expect(second).toHaveURL(/\/en\/accounts\/new$/);
  await expectNoSeriousA11yViolations(second);
  await second.getByTestId('account-type-individual').check();
  await second.getByRole('button', { name: en.newAccount.submit }).click();
  await expect(second).toHaveURL(/\/en$/);
  await expect(second.getByTestId('profile-button-account')).toHaveText(en.accounts.individual);

  // EC-184: the first tab still shows the organization; it can only show the open account.
  await expect(page.getByTestId('account-switched')).toBeVisible();
  await page.getByTestId('account-switched-reload').click();
  await expect(page.getByTestId('profile-button-account')).toHaveText(en.accounts.individual);

  // Back to the organization from the menu; the page shows it everywhere.
  await accountButton(page).click();
  const list = page.getByTestId('account-list');
  await expect(list.getByRole('menuitemradio')).toHaveCount(2);
  await expect(list.getByRole('menuitemradio', { name: en.accounts.individual })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expectNoSeriousA11yViolations(page);
  await list.getByRole('menuitemradio', { name: former }).click();
  await expect(page.getByTestId('profile-button-account')).toHaveText(former);
  await second.close();
  // RULE-100: only one individual account per login.
  await page.goto('/ar/accounts/new');
  await expect(page.getByTestId('account-type-individual')).toBeDisabled();
  await expect(page.getByText(ar.newAccount.individualTaken)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('US-001 TC-476 RULE-065 the warning two minutes before the end, "Stay signed in", then the sign-out', async () => {
  await page.clock.install();
  await page.goto('/en');
  await expect(page.getByTestId('profile-button')).toBeVisible();
  await page.clock.fastForward('27:50');
  await expect(page.getByTestId('idle-warning')).toBeHidden();
  await page.clock.fastForward('00:15');
  await expect(page.getByTestId('idle-warning')).toBeVisible();
  await page.getByTestId('idle-stay').click();
  await expect(page.getByTestId('idle-warning')).toBeHidden();
  await page.clock.fastForward('28:05');
  await expect(page.getByTestId('idle-warning')).toBeVisible();
  await page.clock.fastForward('02:00');
  await expect(page).toHaveURL(/\/en\/sign-in\?idle=1$/);
  await expect(page.getByText(en.signIn.signedOutIdle.replace('{minutes}', '30'))).toBeVisible();
  await page.goto('/en/settings'); // the server session ended too
  await expect(page).toHaveURL(/\/en\/sign-in$/);
});
