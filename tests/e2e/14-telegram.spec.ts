import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { E2E, upstreamOrigin } from './support/config';
import { currentCode, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * Slice 8 against the fake stack: Telegram linking from Settings with a one-time code (US-041), quick commands
 * and chat from Telegram with the expert switch (US-043, FR-048), the daily report and proposal decisions on
 * Telegram (US-027), unlinking with re-authentication and the public privacy policy (ADR-012). The fake stack
 * plays Telegram: it posts updates to the webhook with the secret token and records what the bot sends.
 */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

interface BotMessage {
  chatId: string;
  text: string;
}

async function botMessages(): Promise<BotMessage[]> {
  const res = await page.request.get(`${upstreamOrigin}/__test/telegram`);
  return ((await res.json()) as { messages: BotMessage[] }).messages;
}

/** Sends a message as the owner's Telegram account and waits for a bot message that matches. */
async function tell(text: string, expected: string | RegExp): Promise<string> {
  const before = (await botMessages()).length;
  const res = await page.request.post(`${upstreamOrigin}/__test/telegram/update`, { data: { text } });
  expect(((await res.json()) as { status: number }).status).toBe(200);
  let found = '';
  await expect
    .poll(
      async () => {
        const fresh = (await botMessages()).slice(before).map((m) => m.text);
        found =
          fresh.find((t) => (typeof expected === 'string' ? t.includes(expected) : expected.test(t))) ?? '';
        return found;
      },
      { timeout: 30_000 },
    )
    .not.toBe('');
  return found;
}

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await context.close();
});

test('US-041 TC-130 link Telegram from Settings with a one-time code; both sides confirm', async () => {
  await page.goto('/en/settings');
  const section = page.getByTestId('telegram-settings');
  await expect(section.getByRole('heading', { name: en.telegram.title, exact: true })).toBeVisible();
  await expect(page.locator('input[name="reminder:telegram"]')).toBeDisabled();
  // CR-007 D-2 (TD-058, TC-201): the linking code needs the password and authenticator code first.
  await page.getByTestId('telegram-link-button').click();
  const reauth = page.getByTestId('telegram-link-reauth');
  await expect(reauth).toContainText(en.telegram.linkReauthHelp);
  await reauth.getByLabel(en.telegram.password).fill(E2E.ownerPassword);
  await reauth.getByLabel(en.telegram.code).fill(await currentCode(page));
  await reauth.getByRole('button', { name: en.telegram.continue }).click();
  const code = (await page.getByTestId('telegram-code-value').textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{8}$/);
  await expect(section.getByRole('link', { name: en.telegram.openBot })).toHaveAttribute(
    'href',
    `https://t.me/MsqE2eBot?start=${code}`,
  );
  await expectNoSeriousA11yViolations(page);
  await tell(`/start ${code}`, 'Linked to MoaazTech Squad');
  await expect(page.getByTestId('telegram-link')).toContainText('@e2e_owner', { timeout: 15_000 });
  await expect(page.locator('input[name="reminder:telegram"]')).toBeEnabled();
  // TC-202: the "Telegram linked" security alert is in the notification centre.
  await page.goto('/en/notifications');
  await expect(page.getByText(en.notificationTemplates.telegramLinked.title).first()).toBeVisible();
});

test('US-032 TC-103 a note sent on Telegram is in Notes', async () => {
  await tell('note: call supplier about invoice 552', 'Note saved');
  await page.goto('/en/coordinator/notes');
  await expect(page.getByText('call supplier about invoice 552')).toBeVisible();
});

test('US-043 TC-182 "remind me tomorrow 9am call the bank" creates the reminder and confirms it', async () => {
  await tell('remind me tomorrow 9am call the bank', 'Reminder saved: call the bank, Tomorrow 09:00');
  await page.goto('/en/coordinator/reminders');
  await expect(page.getByText('call the bank').first()).toBeVisible();
});

test('US-015 TC-048 "hello" with no earlier message: the Coordinator answers in Telegram', async () => {
  await tell('hello', /^<b>Coordinator<\/b>/);
});

test('US-043 TC-141 RULE-043 expert access is off by default: "@Finance …" is redirected to the web app', async () => {
  await tell('@Finance summarise the budget', 'Expert questions are answered in the web app');
});

test('US-043 TC-140 after the terms notice, expert access on: Finance answers on Telegram with its disclaimer', async () => {
  await page.goto('/en/settings');
  const experts = page.getByTestId('telegram-experts');
  await expect(experts).toContainText(en.telegram.expertsStateOff);
  await expect(page.getByTestId('telegram-experts-on')).toBeDisabled();
  await experts.getByLabel(en.telegram.termsRead).check();
  await page.getByTestId('telegram-experts-on').click();
  await expect(page.getByTestId('telegram-experts-state')).toHaveText(en.telegram.expertsStateOn);
  const reply = await tell("@Finance summarise this month's budget", /^<b>Finance<\/b>/);
  expect(reply).toContain('This is information, not licensed financial advice.');
});

test('US-043 TC-142 and US-027 TC-088: today\'s report on Telegram, then "accept 1,3"', async () => {
  const report = await tell("send today's report", 'Reply "accept 1,3"');
  expect(report).toContain('E2E proposal one');
  await tell('accept 1,3', 'Accepted: 1, 3.');
  await page.goto('/en/kb');
  await expect(page.getByTestId('kb-items')).toContainText('invoices are paid within 30 days');
});

test('US-041 TC-133 unlink after re-authentication: the bot no longer processes that account', async () => {
  await page.goto('/en/settings');
  await page.getByTestId('telegram-link').getByRole('button', { name: en.telegram.unlink }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(en.telegram.password).fill('e2e only password, not a secret');
  await dialog.getByLabel(en.telegram.code).fill(await currentCode(page));
  await dialog.getByRole('button', { name: en.telegram.unlink }).click();
  await expect(page.getByText(en.telegram.unlinked)).toBeVisible();
  await expect(page.getByTestId('telegram-link')).toHaveCount(0);
  await tell('note: after unlinking', 'This is a private assistant.');
});

test('ADR-012 the privacy policy is public, in English and Arabic, and says Telegram data never trains AI', async ({
  browser,
}) => {
  const anonymous = await browser.newContext();
  const visitor = await anonymous.newPage();
  await visitor.goto('/en/privacy');
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(en.privacyPage.title);
  await expect(visitor.getByTestId('privacy-draft')).toBeVisible();
  await expect(visitor.getByText(en.privacyPage.use2)).toBeVisible();
  await expectNoSeriousA11yViolations(visitor);
  await visitor.goto('/ar/privacy');
  await expect(visitor.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(visitor.getByTestId('privacy-draft')).toContainText('مسودة');
  await expectNoSeriousA11yViolations(visitor);
  await visitor.goto('/en/sign-in');
  await expect(visitor.getByRole('link', { name: en.signIn.privacyLink })).toHaveAttribute(
    'href',
    '/en/privacy',
  );
  await anonymous.close();
});
