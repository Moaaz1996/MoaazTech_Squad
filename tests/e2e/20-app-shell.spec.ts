import { expect, test, type Locator, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { UI_THEMES } from '../../src/lib/theme';
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-011 build part 2 (FR-101, US-064): the side menu that folds to icons (TC-247), the profile menu and the phone
 * drawer (TC-248). The appearance is the owner's shared setting: every test leaves it on Auto.
 */
test.describe.configure({ mode: 'serial' });

const DESKTOP = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** Every entry of the menu, by message key (CR-034: the other destinations are tabs, 36-modern-design.spec.ts). */
const DESTINATIONS = [
  'home',
  'chat',
  'myDay',
  'meetings',
  'reports',
  'knowledge',
  'agents',
  'notifications',
  'settings',
] as const;

const menuNav = (p: Page) => p.getByRole('navigation', { name: en.nav.label });
const sideMenu = (p: Page) => p.getByTestId('app-menu');
const width = async (l: Locator) => Math.round((await l.boundingBox())?.width ?? -1);
const focusedText = (p: Page) => p.evaluate(() => document.activeElement?.textContent?.trim() ?? '');

const savedTheme = (p: Page) => savedSetting(p, 'uiTheme');

async function savedSetting(p: Page, name: 'uiTheme' | 'uiLanguage'): Promise<string> {
  return p.evaluate(async (key) => {
    const res = await fetch('/api/v1/settings', {
      headers: {
        'x-account-id': document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
      },
    });
    return ((await res.json()) as Record<typeof key, string>)[key];
  }, name);
}

async function resetTheme(p: Page) {
  await p.evaluate(async () => {
    await fetch('/api/v1/settings', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'x-account-id': document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
        'x-requested-with': 'msq',
      },
      body: JSON.stringify({ uiTheme: 'auto' }),
    });
  });
}

test('US-064 FR-101 TC-247 the side menu folds to icons with names and tooltips, and stays folded on this device only', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  await page.goto('/en/chat');

  // Expanded by default: 240 px, every destination named, the current page marked.
  const collapse = page.getByRole('button', { name: en.nav.collapse });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  expect(await width(sideMenu(page))).toBe(240);
  // The wordmark fits next to the logo and the button (not cut off).
  expect(
    await page
      .getByTestId('logo')
      .locator('[dir=ltr]')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  for (const key of DESTINATIONS) {
    await expect(
      menuNav(page).getByRole('link', { name: en.nav[key], exact: key !== 'notifications' }),
    ).toBeVisible();
  }
  await expect(menuNav(page).getByRole('link', { name: en.nav.chat, exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(menuNav(page).getByTestId('active-marker')).toHaveCount(1);

  // Fold: icons only (76 px), the button now says "Expand menu" with aria-expanded=false.
  await collapse.click();
  const expand = page.getByRole('button', { name: en.nav.expand });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => width(sideMenu(page))).toBe(76);
  for (const key of DESTINATIONS) {
    const link = menuNav(page).getByRole('link', { name: en.nav[key], exact: key !== 'notifications' });
    await expect(link).toBeVisible(); // still named for screen readers
    expect(await width(link)).toBeLessThanOrEqual(56); // icon only
  }
  await expect(page.getByTestId('logo').locator('[dir=ltr]')).toHaveCSS('opacity', '0');

  // Keyboard focus shows the name as a tooltip; Esc hides it; hover shows it too.
  await expand.focus();
  await page.keyboard.press('Tab');
  expect(await focusedText(page)).toBe(en.nav.home);
  await expect(page.getByRole('tooltip')).toHaveText(en.nav.home);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tooltip')).toHaveText(en.nav.chat);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await menuNav(page).getByRole('link', { name: en.nav.agents, exact: true }).hover();
  await expect(page.getByRole('tooltip')).toHaveText(en.nav.agents);
  await page.mouse.move(900, 400);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  // The device cookie: one year, site-wide, SameSite=Lax, readable by the page.
  const cookie = (await context.cookies()).find((c) => c.name === 'msq_sidebar');
  expect(cookie).toMatchObject({ value: 'collapsed', path: '/', sameSite: 'Lax', httpOnly: false });
  expect(cookie!.expires * 1000 - Date.now()).toBeGreaterThan(364 * 24 * 3600 * 1000);

  // No serious accessibility issue while folded (light and dark).
  await expectNoSeriousA11yViolations(page);

  // Still folded after a reload, already in the server-rendered page (no jump).
  await page.reload();
  await expect(page.getByRole('button', { name: en.nav.expand })).toHaveAttribute('aria-expanded', 'false');
  expect(await width(sideMenu(page))).toBe(76);
  await expect(page.locator('[data-sidebar]')).toHaveAttribute('data-sidebar', 'collapsed');

  // Another browser (no cookie) is unaffected.
  const other = await signedInContext(browser, DESKTOP);
  const otherPage = await other.newPage();
  await otherPage.goto('/en/chat');
  await expect(otherPage.getByRole('button', { name: en.nav.collapse })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  expect(await width(sideMenu(otherPage))).toBe(240);
  await other.close();

  // Unfold again.
  await page.getByRole('button', { name: en.nav.expand }).click();
  await expect(page.getByRole('button', { name: en.nav.collapse })).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => width(sideMenu(page))).toBe(240);
  expect((await context.cookies()).find((c) => c.name === 'msq_sidebar')?.value).toBe('expanded');
  await context.close();
});

test('US-064 FR-101 TC-248 the profile menu works with the keyboard; appearance and language change from it', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  try {
    await page.goto('/en/agents');
    const profile = page.getByRole('button', { name: new RegExp(en.accounts.individual) });
    await expect(profile).toHaveAttribute('aria-haspopup', 'menu');
    await expect(profile).toHaveAttribute('aria-expanded', 'false');

    // Open with the keyboard: focus goes to the first item.
    await profile.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: en.profileMenu.label });
    await expect(menu).toBeVisible();
    await expect(profile).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('menuitemradio', { name: en.accounts.individual })).toBeFocused();

    // In order: the accounts (CR-020 C2, US-105), Profile, Security & sessions, Appearance, Movement, Language, Sign out.
    expect(
      await menu.locator('[data-menu-entry]').evaluateAll((els) => els.map((e) => e.dataset.menuEntry)),
    ).toEqual(['account', 'profile', 'security', 'appearance', 'motion', 'language', 'sign-out']);
    await expect(menu.getByRole('menuitem')).toHaveText([
      en.profileMenu.profile,
      en.profileMenu.security,
      en.profileMenu.signOut,
    ]);
    await expect(menu.getByRole('group')).toHaveCount(4);
    await expect(
      menu.getByRole('group', { name: en.profileMenu.appearance }).getByRole('menuitemradio'),
    ).toHaveText(UI_THEMES.map((theme) => en.appearance[theme]));
    await expect(
      menu.getByRole('group', { name: en.profileMenu.language }).getByRole('menuitemradio'),
    ).toHaveText([ar.languageSwitch.ar, en.languageSwitch.en]);
    await expect(menu.getByRole('menuitemradio', { name: en.languageSwitch.en })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // CR-012 (DEV-135): Profile opens the Profile section at the top of Settings.
    await expect(menu.getByRole('menuitem', { name: en.profileMenu.profile })).toHaveAttribute(
      'href',
      '/en/settings#profile',
    );
    await expect(menu.getByRole('menuitem', { name: en.profileMenu.security })).toHaveAttribute(
      'href',
      '/en/settings/activity',
    );

    // Arrow keys move through every item and wrap; Home / End jump.
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: en.profileMenu.profile })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: en.profileMenu.security })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitemradio', { name: en.appearance.auto })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(menu.getByRole('menuitemradio', { name: en.appearance.light })).toBeFocused();
    await page.keyboard.press('End');
    await expect(menu.getByRole('menuitem', { name: en.profileMenu.signOut })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitemradio', { name: en.accounts.individual })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(menu.getByRole('menuitem', { name: en.profileMenu.signOut })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(menu.getByRole('menuitemradio', { name: en.accounts.individual })).toBeFocused();

    // No serious accessibility issue with the menu open (light and dark).
    await expectNoSeriousA11yViolations(page);
    await expect(menu).toBeVisible();

    // Esc closes and focus returns to the button.
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(profile).toBeFocused();
    await expect(profile).toHaveAttribute('aria-expanded', 'false');

    // A click outside closes it too, and focus returns to the button.
    await profile.click();
    await expect(menu).toBeVisible();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(menu).toHaveCount(0);
    await expect(profile).toBeFocused();

    // Appearance from the menu: Dark applies at once and is saved (API-010), then Auto again.
    await profile.focus();
    await page.keyboard.press('ArrowUp'); // opens on the last item
    await menu.getByRole('menuitem', { name: en.profileMenu.security }).focus();
    for (let i = 0; i <= UI_THEMES.indexOf('dark'); i++) await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitemradio', { name: en.appearance.dark })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(menu.getByRole('menuitemradio', { name: en.appearance.dark })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect.poll(() => savedTheme(page)).toBe('dark');
    await menu.getByRole('menuitemradio', { name: en.appearance.auto }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'auto');
    await expect.poll(() => savedTheme(page)).toBe('auto');

    // The Settings page follows a choice made in the menu (the same setting, FR-100).
    await page.keyboard.press('Escape');
    await page.goto('/en/settings');
    await profile.click();
    await menu.getByRole('menuitemradio', { name: en.appearance.light }).click();
    await expect(
      page
        .getByRole('region', { name: en.appearance.title })
        .getByRole('radio', { name: en.appearance.light }),
    ).toBeChecked();
    await menu.getByRole('menuitemradio', { name: en.appearance.auto }).click();
    await expect.poll(() => savedTheme(page)).toBe('auto');
    await expect(
      page
        .getByRole('region', { name: en.appearance.title })
        .getByRole('radio', { name: en.appearance.auto }),
    ).toBeChecked();
    await page.keyboard.press('Escape');

    // Language from the menu keeps the page: العربية, right to left.
    await profile.focus();
    await page.keyboard.press('ArrowUp'); // opens on the last item
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(menu.getByRole('menuitemradio', { name: ar.languageSwitch.ar })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/ar\/settings$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    // DEF-063: the choice is saved, so the next sign-in opens in it (the sign-in goes to the saved language).
    expect(await savedSetting(page, 'uiLanguage')).toBe('ar');
    await expect(page.locator('#uiLanguage')).toHaveValue('ar');
    const arProfile = page.getByRole('button', { name: new RegExp(ar.accounts.individual) });
    await expect(arProfile).toBeVisible();
    await arProfile.click();
    const arMenu = page.getByRole('menu', { name: ar.profileMenu.label });
    await expect(arMenu.getByRole('menuitem')).toHaveText([
      ar.profileMenu.profile,
      ar.profileMenu.security,
      ar.profileMenu.signOut,
    ]);
    // Right to left: Left moves forward inside a choice.
    await arMenu.getByRole('menuitemradio', { name: ar.appearance.light }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(arMenu.getByRole('menuitemradio', { name: ar.appearance.sky })).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await arMenu.getByRole('menuitemradio', { name: en.languageSwitch.en }).click();
    await expect(page).toHaveURL(/\/en\/settings$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    expect(await savedSetting(page, 'uiLanguage')).toBe('en');
  } finally {
    await resetTheme(page);
    await context.close();
  }
});

test('US-064 FR-101 TC-248 on a 390 px phone the menu is a drawer: focus inside, closes on a choice, Esc and the backdrop', async ({
  browser,
}) => {
  const context = await signedInContext(browser, PHONE);
  const page = await context.newPage();
  await page.goto('/en/agents');

  const button = page.getByRole('button', { name: en.nav.openMenu, exact: true });
  const drawer = page.getByRole('dialog', { name: en.nav.drawerLabel });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(menuNav(page)).toBeHidden(); // closed: not visible and not reachable
  await expect(page.getByRole('button', { name: en.nav.collapse })).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Opens: focus moves inside, the page behind does not scroll, the profile entry is at the bottom.
  await button.click();
  await expect(drawer).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(drawer).toHaveAttribute('aria-modal', 'true');
  await expect
    .poll(() => page.evaluate(() => document.getElementById('app-menu')!.contains(document.activeElement)))
    .toBe(true);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  for (const key of DESTINATIONS) {
    await expect(
      drawer.getByRole('link', { name: en.nav[key], exact: key !== 'notifications' }),
    ).toBeVisible();
  }
  const profile = drawer.getByRole('button', { name: new RegExp(en.accounts.individual) });
  await expect(profile).toBeVisible();
  const lastLink = await drawer.getByRole('link', { name: en.nav.settings, exact: true }).boundingBox();
  expect((await profile.boundingBox())!.y).toBeGreaterThan(lastLink!.y);

  // Focus stays in the drawer, forwards and backwards.
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => document.getElementById('app-menu')!.contains(document.activeElement)),
    ).toBe(true);
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(
      await page.evaluate(() => document.getElementById('app-menu')!.contains(document.activeElement)),
    ).toBe(true);
  }

  // No serious accessibility issue with the drawer open (light and dark).
  await expectNoSeriousA11yViolations(page);

  // Esc closes and focus returns to the menu button; the page scrolls again.
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

  // A choice closes it and opens the page; focus returns to the menu button.
  await button.click();
  await drawer.getByRole('link', { name: en.nav.knowledge, exact: true }).click();
  await expect(page).toHaveURL(/\/en\/knowledge$/);
  await expect(drawer).toBeHidden();
  await expect(button).toBeFocused();

  // A tap on the backdrop closes it.
  await button.click();
  await expect(drawer).toBeVisible();
  await page.getByTestId('drawer-backdrop').click({ position: { x: 370, y: 400 } });
  await expect(drawer).toBeHidden();
  await expect(button).toBeFocused();

  // In Arabic the drawer comes from the right (inline start).
  await page.goto('/ar/agents');
  await page.getByRole('button', { name: ar.nav.openMenu, exact: true }).click();
  const arDrawer = page.getByRole('dialog', { name: ar.nav.drawerLabel });
  await expect(arDrawer).toBeVisible();
  await expect
    .poll(async () => {
      const box = await arDrawer.boundingBox();
      return Math.round(box!.x + box!.width);
    })
    .toBe(390);
  // The profile menu inside the drawer: Esc closes only the menu, then the drawer.
  await arDrawer.getByRole('button', { name: new RegExp(ar.accounts.individual) }).click();
  await expect(page.getByRole('menu', { name: ar.profileMenu.label })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: ar.profileMenu.label })).toHaveCount(0);
  await expect(arDrawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(arDrawer).toBeHidden();
  await context.close();
});
