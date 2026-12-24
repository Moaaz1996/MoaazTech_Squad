import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { upstreamOrigin } from './support/config';
import { signedInContext } from './support/helpers';

/**
 * CR-016 (DEF-038, GitHub issue #80; FR-113, NFR-023, US-097): the unread number next to the notification link and
 * the list follow "Mark read", "Mark all read" and new notifications without a reload. The fake stack has no browser
 * Realtime, so a new notification is found by the 60-second refresh, which also runs when the tab becomes visible
 * (EC-108); the test triggers that visibility event instead of waiting a minute.
 */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

async function seed(count: number, title = 'E2E reminder') {
  const res = await page.request.post(`${upstreamOrigin}/__test/notification`, { data: { count, title } });
  expect(res.ok()).toBe(true);
}

/** Same as coming back to the tab: the page refreshes the number and the list. */
async function comeBackToTab() {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
  // Start from "nothing unread": earlier specs may have left alerts.
  await page.goto('/en/notifications');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() =>
    fetch('/api/v1/notifications/read-all', {
      method: 'POST',
      headers: {
        'x-account-id': document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
        'x-requested-with': 'msq',
      },
    }),
  );
});
test.afterAll(async () => {
  await page.request.delete(`${upstreamOrigin}/__test/notification`);
  await context.close();
});

test('DEF-038 TC-319 "Mark all read" clears the number next to the link without a reload', async () => {
  await seed(3);
  await page.goto('/en/notifications');
  const link = page.getByTestId('nav-notifications');
  await expect(link).toContainText('3');
  await expect(page.getByText(en.notifications.unread, { exact: true })).toHaveCount(3);
  await page.getByRole('button', { name: en.notifications.markAllRead }).click();
  await expect(page.getByText(en.notifications.unread, { exact: true })).toHaveCount(0);
  await expect(link).not.toContainText(/\d/); // the number is gone, still on the same page load
});

test('DEF-038 TC-319 "Mark read" lowers the number by one without a reload', async () => {
  await seed(3, 'E2E second');
  await page.goto('/en/notifications');
  const link = page.getByTestId('nav-notifications');
  await expect(link).toContainText('3');
  await page.getByRole('button', { name: new RegExp(`${en.notifications.markRead}: E2E second 1`) }).click();
  await expect(link).toContainText('2');
  await expect(link).not.toContainText('3');
});

test('FR-113 TC-320 a new notification updates the number and the list while the page is open (polling fallback)', async () => {
  await page.goto('/en/notifications');
  const link = page.getByTestId('nav-notifications');
  await expect(link).toContainText('2');
  const shown = await page.getByTestId('notification').count();
  await seed(1, 'E2E arrived');
  await comeBackToTab();
  await expect(link).toContainText('3');
  await expect(page.getByTestId('notification')).toHaveCount(shown + 1);
  await expect(page.getByTestId('notification').filter({ hasText: 'E2E arrived 1' })).toBeVisible();
});
