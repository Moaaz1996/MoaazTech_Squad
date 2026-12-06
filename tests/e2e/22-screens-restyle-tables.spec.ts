import { expect, test, type BrowserContext } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-011 build part 3b (NFR-022): the remaining screens and every table on the shared Table. Tables are named by
 * their caption, have column headers, and on a 390 px phone they become cards or scroll inside their own box: the
 * page itself never scrolls sideways. TC-245: no contrast or name violation in light and dark at 1280 and 390 px.
 */
test.describe.configure({ mode: 'serial' });
// Each test checks many pages, each in both themes with axe: more than the default 30 s on CI runners.
test.setTimeout(240_000);

let context: BrowserContext;

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
});
test.afterAll(async () => {
  await context.close();
});

const SCREENS = [
  '/en/usage',
  '/en/settings',
  '/en/settings/activity',
  '/en/settings/ai',
  '/en/settings/privacy',
  '/en/agents',
  '/en/agents/new',
  '/en/trash',
  '/en/notifications',
  '/en/reports',
  '/en/scheduled-tasks',
  '/en/meetings',
  '/ar/usage',
  '/ar/settings/activity',
];

const TABLES: { path: string; name: string; testId: string }[] = [
  { path: '/en/usage', name: en.usage.perAgent, testId: 'usage-agents' },
  { path: '/en/usage', name: en.usage.perModel, testId: 'usage-models' },
  { path: '/en/usage', name: en.usage.perDay, testId: 'usage-days' },
  { path: '/en/settings/activity', name: en.activity.title, testId: 'activity-log' },
  { path: '/en/settings', name: en.notifications.prefsTitle, testId: 'notification-preferences' },
];

for (const width of [1280, 390]) {
  test(`NFR-009 NFR-022 TC-245 remaining screens at ${width} px: no contrast or name violation in both themes, no sideways page scroll`, async ({
    browser,
  }) => {
    const sized = await browser.newContext({
      storageState: await context.storageState(),
      viewport: { width, height: width < 640 ? 844 : 900 },
    });
    const page = await sized.newPage();
    for (const path of SCREENS) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(fits, path).toBe(true);
    }
    await sized.close();
  });

  test(`NFR-022 tables at ${width} px are named, have column headers and never widen the page`, async ({
    browser,
  }) => {
    const sized = await browser.newContext({
      storageState: await context.storageState(),
      viewport: { width, height: width < 640 ? 844 : 900 },
    });
    const page = await sized.newPage();
    for (const { path, name, testId } of TABLES) {
      await page.goto(path);
      const table = page.getByRole('table', { name });
      await expect(table).toBeVisible();
      await expect(table.getByRole('columnheader').first()).toBeAttached();
      const box = page.getByTestId(testId);
      const mode = await box.getAttribute('data-mobile');
      if (width < 640 && mode === 'scroll') {
        // The table scrolls inside its own box, which is no wider than the page.
        const fitsBox = await box.evaluate(
          (el) => el.getBoundingClientRect().right <= window.innerWidth + 0.5,
        );
        expect(fitsBox, testId).toBe(true);
      }
      if (width < 640 && mode === 'cards') {
        // Each row is a card: the header row is only for screen readers.
        const header = await table.locator('thead').evaluate((el) => getComputedStyle(el).position);
        expect(header, testId).toBe('absolute');
      }
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(fits, `${path} ${testId}`).toBe(true);
    }
    if (width >= 640) {
      // The header row sticks while a long table scrolls inside its box.
      await page.goto('/en/settings/activity');
      const th = page.getByRole('table', { name: en.activity.title }).getByRole('columnheader').first();
      expect(await th.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    }
    await sized.close();
  });
}
