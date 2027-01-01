import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { upstreamOrigin } from './support/config';
import {
  emailedCode,
  expectNoSeriousA11yViolations,
  fakeTurnstile,
  resetEmailCodes,
} from './support/helpers';

/**
 * CR-020 C2 and CR-021 (US-103, US-105, US-106, US-127): the free sign-up as a user, whose trial starts by itself, an
 * organization that waits, the switch between them, a tab that still shows the former account (TC-398), and the 30-minute sign-out
 * (RULE-065). Every person here is new; the shared owner is not touched.
 */
test.describe.configure({ mode: 'serial' });

const PASSWORD = ['E2e', '-', 'Sara', '7', 'Pass'].join('');
const SARA = 'sara.e2e@example.test';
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

/** What the API answers when the open page adds a note. */
async function addNote(): Promise<string> {
  return page.evaluate(async () => {
    const account = document.querySelector('meta[name="msq-account-id"]')!.getAttribute('content')!;
    const res = await fetch('/api/v1/tasks', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'msq',
        'x-account-id': account,
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify({ title: 'Call the bank' }),
    });
    return `${res.status} ${((await res.json()) as { code?: string }).code ?? ''}`.trim();
  });
}

const accountButton = (p: Page) => p.getByTestId('profile-button');

test('US-103 TC-380 TC-498 a person signs up as a user, confirms the e-mailed code and works on the trial at once', async () => {
  await resetEmailCodes(page);
  await page.goto('/en/sign-up');
  const form = page.getByTestId('sign-up-form');
  await form.locator('input[name=email]').fill(SARA);
  await form.locator('input[name=newPassword]').fill(PASSWORD);
  await form.locator('input[name=confirmPassword]').fill(PASSWORD);
  const submit = form.locator('button[type=submit]');
  // RULE-101: no account type and no organization name is asked; the terms must be accepted.
  await expect(form.locator('input[type=radio], input[name=organizationName]')).toHaveCount(0);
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
  await expect(page.getByTestId('profile-button-account')).toHaveText(en.accounts.individual);
  await expect(page.getByTestId('account-waiting')).toHaveCount(0);
  const mail = async () => {
    const res = await page.request.get(`${upstreamOrigin}/__test/mail?to=${encodeURIComponent(SARA)}`);
    return ((await res.json()) as { subject: string }).subject;
  };
  await expect.poll(mail).toMatch(/Your account is active\. Your trial runs until/u);
  expect(await addNote()).toBe('201');
  await expectNoSeriousA11yViolations(page);
});

test('US-103 RULE-119 an account without a plan can look around but not change anything', async () => {
  await page.request.post(`${upstreamOrigin}/__test/organization`, {
    data: { email: SARA, name: ORGANIZATION },
  });
  await page.goto('/en');
  await accountButton(page).click();
  await page.getByTestId('account-list').getByRole('menuitemradio', { name: ORGANIZATION }).click();
  await expect(page.getByTestId('profile-button-account')).toHaveText(ORGANIZATION);
  await expect(page.getByTestId('account-waiting')).toContainText(en.accounts.waitingTitle);
  await expectNoSeriousA11yViolations(page);
  await page.goto('/en/settings');
  await page.getByTestId('organization-name-setting').fill('Sara Consulting');
  await page
    .getByRole('region', { name: en.accounts.organizationTitle })
    .getByRole('button', { name: en.accounts.save })
    .click();
  await expect(
    page.getByRole('region', { name: en.accounts.organizationTitle }).getByRole('alert'),
  ).toHaveText(en.errors.ACCOUNT_READ_ONLY);
  expect(await addNote()).toBe('403 ACCOUNT_READ_ONLY');
});

test('US-106 US-105 TC-397 two accounts, the switch, and the tab that still shows the first (TC-383, TC-398)', async () => {
  await page.goto('/en');
  const former = await page.getByTestId('profile-button-account').innerText();
  const second = await context.newPage();
  await second.goto('/en');
  await accountButton(second).click();
  // RULE-100, RULE-138: she has her personal account, and a team is made only by its payment.
  await expect(second.getByRole('menuitem', { name: en.accounts.create })).toHaveCount(0);
  await second
    .getByTestId('account-list')
    .getByRole('menuitemradio', { name: en.accounts.individual })
    .click();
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
  // RULE-100: only one personal account per login.
  await page.goto('/ar/accounts/new');
  await expect(page).toHaveURL(/\/ar$/);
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
