import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { UI_THEMES } from '../../src/lib/theme';
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-034: more themes (US-167), movement (US-168), a shorter menu with tabs and the bar of a phone (US-169), the new Home (US-170).
 * The theme is the owner's shared setting: the first test leaves it on Auto.
 */
test.describe.configure({ mode: 'serial' });

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

let context: BrowserContext;
let page: Page;
test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(() => context.close());

const html = (p: Page) => p.locator('html');
const tabs = (p: Page) => p.getByTestId('section-tabs').getByRole('link');
const sideways = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const longMovements = (p: Page) =>
  p.evaluate(
    () =>
      document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().duration ?? 0) > 1000)
        .length,
  );

test('US-167 FR-187 TC-563 ten themes: each applies at once, has its own colours, and is saved', async () => {
  await page.goto('/en/settings');
  const group = page.getByRole('radiogroup', { name: en.appearance.title });
  await expect(group.getByRole('radio')).toHaveCount(UI_THEMES.length);
  const backgrounds = new Set<string>();
  try {
    for (const theme of [...UI_THEMES.slice(1), 'auto'] as const) {
      await group.getByText(en.appearance[theme], { exact: true }).click();
      await expect(html(page)).toHaveAttribute('data-theme', theme);
      await expect(group.getByRole('radio', { name: en.appearance[theme] })).toBeChecked();
      if (theme !== 'auto')
        backgrounds.add(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
    }
    expect(backgrounds.size).toBe(UI_THEMES.length - 1);
    await group.getByText(en.appearance.midnight, { exact: true }).click();
    await expect(page.getByRole('region', { name: en.appearance.title }).getByRole('status')).toHaveText(
      en.appearance.saved,
    );
    await page.goto('/ar/chat');
    await expect(html(page)).toHaveAttribute('data-theme', 'midnight');
  } finally {
    await page.goto('/en/settings');
    await group.getByText(en.appearance.auto, { exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'auto');
    await expect(page.getByRole('region', { name: en.appearance.title }).getByRole('status')).toHaveText(
      en.appearance.saved,
    );
  }
});

test('US-168 FR-188 TC-565 movement can be switched off on this device; the wish of the device wins', async ({
  browser,
}) => {
  await page.goto('/en');
  await expect(page.getByTestId('home-orbit')).toBeVisible();
  expect(await longMovements(page)).toBeGreaterThan(0);
  await page.goto('/en/settings');
  const movement = page.getByRole('switch', { name: en.appearance.motion });
  await expect(movement).toBeChecked();
  await movement.click();
  await expect(html(page)).toHaveAttribute('data-movement', 'off');
  await page.goto('/en');
  await expect(html(page)).toHaveAttribute('data-movement', 'off'); // from the server: nothing moves first
  await expect(page.getByTestId('home-orbit')).toBeVisible();
  expect(await longMovements(page)).toBe(0);
  await page.goto('/en/settings');
  await movement.click();
  await expect(html(page)).toHaveAttribute('data-movement', 'on');

  const calm = await signedInContext(browser);
  const p = await calm.newPage();
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.goto('/en');
  await expect(p.getByTestId('home-orbit')).toBeVisible();
  expect(await longMovements(p)).toBe(0);
  await calm.close();
});

test('US-169 FR-189 TC-566 the pages under Settings and Reports are tabs with their former addresses', async () => {
  await page.goto('/en/settings');
  await expect(tabs(page)).toHaveText([
    en.settingsTabs.general,
    en.settingsTabs.ai,
    en.settingsTabs.apps,
    en.settingsTabs.plan,
    en.settingsTabs.usage,
    en.settingsTabs.security,
    en.settingsTabs.privacy,
    en.settingsTabs.trash,
  ]);
  const menu = page.getByRole('navigation', { name: en.nav.label });
  for (const [name, path] of [
    [en.settingsTabs.ai, '/settings/ai'],
    [en.settingsTabs.usage, '/usage'],
    [en.settingsTabs.security, '/settings/activity'],
    [en.settingsTabs.privacy, '/settings/privacy'],
    [en.settingsTabs.trash, '/trash'],
  ] as const) {
    await tabs(page).filter({ hasText: name }).click();
    await expect(page).toHaveURL(new RegExp(`/en${path}$`));
    await expect(tabs(page).filter({ hasText: name })).toHaveAttribute('aria-current', 'page');
    await expect(menu.getByRole('link', { name: en.nav.settings, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }
  await page.goto('/ar/scheduled-tasks');
  await expect(tabs(page)).toHaveText([ar.reportTabs.daily, ar.reportTabs.tracking, ar.reportTabs.settings]);
  await expect(tabs(page).nth(1)).toHaveAttribute('aria-current', 'page');
  await expectNoSeriousA11yViolations(page);
  await page.goto('/en/chat');
  await expect(page.getByTestId('section-tabs')).toHaveCount(0);
});

test('US-169 FR-190 TC-567 on a phone the main pages are one press away, and no page scrolls sideways', async ({
  browser,
}) => {
  const phone = await signedInContext(browser, PHONE);
  const p = await phone.newPage();
  await p.goto('/en');
  const bar = p.getByRole('navigation', { name: en.nav.quick });
  await expect(bar.getByRole('link')).toHaveCount(5);
  await expect(bar.getByRole('link', { name: en.nav.home })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: en.nav.knowledge }).click();
  await expect(p).toHaveURL(/\/en\/knowledge$/);
  await expect(bar.getByRole('link', { name: en.nav.knowledge })).toHaveAttribute('aria-current', 'page');
  for (const locale of ['en', 'ar'])
    for (const path of ['', '/settings', '/usage', '/trash', '/reports', '/agents', '/chat']) {
      await p.goto(`/${locale}${path}`);
      expect(await sideways(p), `${locale}${path}`).toBeLessThanOrEqual(0);
    }
  await phone.close();
  await page.goto('/en');
  await expect(page.getByTestId('quick-bar')).toBeHidden();
});

test('US-170 FR-191 TC-568 Home: a press on an expert opens a conversation with that expert', async () => {
  await page.goto('/en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.home.title);
  await expectNoSeriousA11yViolations(page);
  const expert = page.getByRole('button', { name: en.home.startWith.replace('{name}', 'Finance') });
  await expert.focus(); // the ring stands still while it is used
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/en\/chat\/[0-9a-f-]{36}/);
  await expect(page.getByTestId('composer')).toHaveValue('@Finance ');
  await page.goto('/ar');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar.home.title);
  await expect(page.getByTestId('home-recent').getByRole('link').first()).toBeVisible();
  await page.getByRole('button', { name: ar.home.start, exact: true }).click();
  await expect(page).toHaveURL(/\/ar\/chat\/[0-9a-f-]{36}/);
  await expect(page.getByTestId('composer')).toHaveValue('');
});
