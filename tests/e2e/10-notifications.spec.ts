import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { upstreamOrigin } from './support/config';
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * Slice 5 notifications (US-039, US-040) against the fake stack: the job runner is driven by signed ticks
 * (pg_cron stand-in), e-mail goes to a fake Resend API that refuses one subject so a failed delivery shows.
 * The alerts come from a real AI reply going over a tiny token budget (RULE-054).
 */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await setBudget(null); // leave no budget behind for the phone project
  await context.close();
});

/** API-010 from the page (same origin, CSRF header), like the settings screen does. */
async function setBudget(budget: unknown): Promise<string> {
  await page.waitForLoadState('networkidle');
  return page.evaluate(async (body) => {
    const res = await fetch('/api/v1/settings', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'x-account-id': document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
        'x-requested-with': 'msq',
      },
      body: JSON.stringify({ budget: body }),
    });
    return `${res.status} ${await res.text()}`;
  }, budget);
}

test('US-039 TC-126 preferences: in-app always on without a control; e-mail chosen for system alerts', async () => {
  await page.goto('/en/settings');
  const table = page.getByRole('table', { name: en.notifications.prefsTitle });
  await expect(table).toBeVisible();
  // In-app: "Always on", no checkbox (RULE-038).
  await expect(table.locator('input[name$=":in_app"]')).toHaveCount(0);
  await expect(table.getByText(en.notifications.alwaysOn)).toHaveCount(4);
  // Telegram needs a linked account (slice 8): disabled.
  await expect(table.locator('input[name="reminder:telegram"]')).toBeDisabled();
  await table.locator('input[name="system_alert:inbox"]').check();
  await page.getByRole('button', { name: en.notifications.prefsSave }).click();
  await expect(page.getByText(en.notifications.prefsSaved)).toBeVisible();
  await page.reload();
  await expect(table.locator('input[name="system_alert:inbox"]')).toBeChecked();
  await expectNoSeriousA11yViolations(page);
});

test('US-039 TC-127 US-040 alerts reach the centre and e-mail; a failed delivery is shown', async () => {
  // RULE-054: a 1-token monthly budget, so the next AI reply crosses 80 % and 100 %.
  expect(await setBudget({ unit: 'tokens', tokens: 1, hardStop: false })).toMatch(/^200 /);
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('composer').fill('@BA what is a budget?');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('agent-message').last()).toContainText('budget', { timeout: 20_000 });

  // The header shows unread alerts once delivered (jobs run within about a second).
  await expect(async () => {
    await page.goto('/en/notifications');
    await expect(page.getByTestId('notification')).toHaveCount(2);
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId('nav-notifications')).toContainText('2');
  const reached = page.getByTestId('notification').filter({ hasText: 'Monthly AI budget reached' });
  const eighty = page.getByTestId('notification').filter({ hasText: '80 % of your monthly AI budget used' });
  await expect(reached).toBeVisible();
  await expect(eighty).toBeVisible();
  await expect(reached.getByText(en.notifications.unread)).toBeVisible();
  // The fake e-mail service refused this one: the failure is shown (RULE-044, FR-041).
  await expect(reached.getByTestId('delivery-failures')).toContainText(
    en.notifications.deliveryFailed.replace('{channel}', en.notifications.channel_email),
  );
  await expect(eighty.getByTestId('delivery-failures')).toHaveCount(0);
  const sent = (await (await page.request.get(`${upstreamOrigin}/__test/emails`)).json()) as {
    subjects: string[];
  };
  expect(sent.subjects).toContain('80 % of your monthly AI budget used');
  await expectNoSeriousA11yViolations(page);

  // Read one, then all.
  await reached.getByRole('button', { name: new RegExp(en.notifications.markRead) }).click();
  await expect(reached.getByText(en.notifications.unread)).toHaveCount(0);
  await page.getByLabel(en.notifications.unreadOnly).check();
  await expect(page.getByTestId('notification')).toHaveCount(1);
  await page.getByRole('button', { name: en.notifications.markAllRead }).click();
  await expect(page.getByTestId('notification')).toHaveCount(0);
  await expect(page.getByText(en.notifications.empty)).toBeVisible();
});

test('US-039 US-050 the notification centre in Arabic (RTL)', async () => {
  await page.goto('/ar/notifications');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: ar.notifications.title, level: 1 })).toBeVisible();
  await expect(page.getByTestId('notification')).toHaveCount(2);
  await expectNoSeriousA11yViolations(page);
});
