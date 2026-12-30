import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext, signIn } from './support/helpers';

/**
 * CR-011 build part 1 (design system "Night Studio"): appearance Light / Dark / Auto (US-063, FR-100, TC-243,
 * TC-244), contrast in both themes (TC-245), reduced motion (TC-246) and the logo and icons (TC-249, NFR-022).
 * The appearance is the owner's shared setting: every test leaves it on Auto.
 */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

const LIGHT_BG = 'rgb(246, 246, 251)'; // --bg light #f6f6fb
const DARK_BG = 'rgb(11, 11, 26)'; // --bg dark #0b0b1a

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await setTheme(page, 'auto');
  await context.close();
});

/** API-010 from the page (same origin, CSRF header), like the appearance control does. */
async function setTheme(p: Page, uiTheme: string): Promise<number> {
  if (!p.url().startsWith('http')) await p.goto('/en/settings');
  return p.evaluate(async (value) => {
    const res = await fetch('/api/v1/settings', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'x-account-id': document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
        'x-requested-with': 'msq',
      },
      body: JSON.stringify({ uiTheme: value }),
    });
    return res.status;
  }, uiTheme);
}

const html = (p: Page) => p.locator('html');
const appearanceStatus = (p: Page) =>
  p.getByRole('region', { name: en.appearance.title }).getByRole('status');
const background = (p: Page) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Seconds of a computed duration list such as "0.28s, 1e-05s" (the longest). */
function longest(durations: string): number {
  return Math.max(
    ...durations.split(',').map((d) => {
      const v = d.trim();
      return v.endsWith('ms') ? parseFloat(v) / 1000 : parseFloat(v);
    }),
  );
}

test('US-063 TC-243 choosing Dark applies at once without a reload, on every screen and in a new browser', async ({
  browser,
}) => {
  await page.goto('/en/settings');
  await expect(html(page)).toHaveAttribute('data-theme', 'auto');
  // A marker on the window: it survives only if the page is not reloaded.
  await page.evaluate(() => ((window as unknown as { msqNoReload: boolean }).msqNoReload = true));
  const group = page.getByRole('radiogroup', { name: en.appearance.title });
  await group.getByText(en.appearance.dark, { exact: true }).click(); // the visible label, as a person does
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  expect(await background(page)).toBe(DARK_BG);
  await expect(appearanceStatus(page)).toHaveText(en.appearance.saved);
  expect(await page.evaluate(() => (window as unknown as { msqNoReload?: boolean }).msqNoReload)).toBe(true);
  await expect(group.getByRole('radio', { name: en.appearance.dark })).toBeChecked();

  // API-009 returns the choice.
  const saved = await page.evaluate(
    async () =>
      (await (
        await fetch('/api/v1/settings', {
          headers: {
            'x-account-id':
              document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
          },
        })
      ).json()) as object,
  );
  expect(saved).toMatchObject({ uiTheme: 'dark' });

  for (const path of ['/en/chat', '/en/knowledge', '/en/settings']) {
    await page.goto(path);
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await background(page)).toBe(DARK_BG);
  }

  // A second browser where the owner signs in (light device): it opens dark too.
  const second = await browser.newContext({ colorScheme: 'light' });
  const other = await second.newPage();
  await signIn(other);
  await expect(html(other)).toHaveAttribute('data-theme', 'dark');
  expect(await background(other)).toBe(DARK_BG);
  await other.reload();
  await expect(html(other)).toHaveAttribute('data-theme', 'dark');
  await second.close();

  // Light, then back to Auto, from the control.
  await group.getByText(en.appearance.light, { exact: true }).click(); // the visible label, as a person does
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  expect(await background(page)).toBe(LIGHT_BG);
  await group.getByText(en.appearance.auto, { exact: true }).click(); // the visible label, as a person does
  await expect(html(page)).toHaveAttribute('data-theme', 'auto');
  await expect(appearanceStatus(page)).toHaveText(en.appearance.saved);
});

test('US-063 TC-244 Auto follows the device scheme without a reload, also on the signed-out sign-in page', async ({
  browser,
}) => {
  expect(await setTheme(page, 'auto')).toBe(200);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/en/settings');
  await expect(html(page)).toHaveAttribute('data-theme', 'auto');
  expect(await background(page)).toBe(LIGHT_BG);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => background(page)).toBe(DARK_BG);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  await page.emulateMedia({ colorScheme: null });

  const signedOut = await browser.newContext({ colorScheme: 'dark' });
  const visitor = await signedOut.newPage();
  await visitor.goto('/en/sign-in');
  await expect(html(visitor)).toHaveAttribute('data-theme', 'auto');
  expect(await background(visitor)).toBe(DARK_BG);
  await visitor.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => background(visitor)).toBe(LIGHT_BG);
  await signedOut.close();
});

test('US-063 TC-244 a signed-out page stays on Auto even when the owner chose Dark', async ({ browser }) => {
  expect(await setTheme(page, 'dark')).toBe(200);
  const signedOut = await browser.newContext({ colorScheme: 'light' });
  const visitor = await signedOut.newPage();
  await visitor.goto('/ar/sign-in');
  await expect(html(visitor)).toHaveAttribute('data-theme', 'auto');
  expect(await background(visitor)).toBe(LIGHT_BG);
  await signedOut.close();
  expect(await setTheme(page, 'auto')).toBe(200);
});

test('NFR-009 NFR-022 TC-245 no contrast or name violations in Light and Dark on the main screens', async ({
  browser,
}) => {
  // expectNoSeriousA11yViolations checks each page in both themes (CR-011).
  for (const path of [
    '/en',
    '/en/chat',
    '/en/knowledge',
    '/en/knowledge/suggestions',
    '/en/coordinator',
    '/en/agents',
    '/en/settings',
    '/ar/settings',
  ]) {
    await page.goto(path);
    await expectNoSeriousA11yViolations(page);
  }
  // A thread with a message (the knowledge card is checked in both themes by 09-knowledge.spec.ts, US-062).
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('composer').fill('@Finance what is VAT?');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('agent-message').last()).toHaveAttribute('data-status', 'complete');
  await expectNoSeriousA11yViolations(page);

  const signedOut = await browser.newContext();
  const visitor = await signedOut.newPage();
  for (const locale of ['en', 'ar']) {
    await visitor.goto(`/${locale}/sign-in`);
    await expectNoSeriousA11yViolations(visitor);
  }
  await signedOut.close();
});

test('NFR-022 TC-246 with reduced motion no animation or transition lasts longer than 0.01 s', async ({
  browser,
}) => {
  const reduced = await browser.newContext({
    storageState: await context.storageState(),
    reducedMotion: 'reduce',
  });
  const p = await reduced.newPage();
  await p.goto('/en/chat');
  await p.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(p).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await p.getByTestId('composer').fill('@Finance explain zakat');
  await p.getByRole('button', { name: en.chat.send, exact: true }).click();
  const owner = p.getByTestId('owner-message').last();
  await expect(owner).toBeVisible();
  const motion = (selector: string) =>
    p
      .locator(selector)
      .last()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { animation: s.animationDuration, transition: s.transitionDuration, name: s.animationName };
      });
  const message = await motion('[data-testid=owner-message]');
  expect(message.name).toBe('message-in'); // the animation exists, cut short
  expect(longest(message.animation)).toBeLessThanOrEqual(0.00001);
  expect(longest(message.transition)).toBeLessThanOrEqual(0.00001);

  await p.goto('/en/settings/ai');
  const indicator = await motion('[data-testid=segmented-indicator]');
  expect(longest(indicator.transition)).toBeLessThanOrEqual(0.00001);
  // Nothing on the page runs a longer animation.
  const running = await p.evaluate(() =>
    document
      .getAnimations()
      .map((a) => Number(a.effect?.getComputedTiming().duration ?? 0))
      .filter((d) => d > 0.01),
  );
  expect(running).toEqual([]);
  await reduced.close();

  // Without the reduced-motion request the same message animates for 280 ms.
  await page.goto('/en/settings');
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await page.getByTestId('composer').fill('@Finance explain sukuk');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('owner-message').last()).toBeVisible();
  const normal = await page
    .getByTestId('owner-message')
    .last()
    .evaluate((el) => getComputedStyle(el).animationDuration);
  expect(longest(normal)).toBeCloseTo(0.28, 3);
});

test('NFR-022 TC-249 the logo is in the header and on sign-in, the wordmark is left to right in Arabic; icons are served', async ({
  browser,
}) => {
  for (const locale of ['ar', 'en'] as const) {
    await page.goto(`/${locale}/settings`);
    const header = page.getByRole('banner');
    const logo = header.getByTestId('logo');
    await expect(logo).toBeVisible();
    await expect(logo.getByTestId('logo-full')).toBeVisible();
    const wordmark = logo.locator('[dir=ltr]');
    await expect(wordmark).toHaveText('MoaazTech Squad');
    expect(await wordmark.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
    expect(await html(page).getAttribute('dir')).toBe(locale === 'ar' ? 'rtl' : 'ltr');
    // Readex Pro on headings, IBM Plex Sans Arabic on text.
    expect(
      await page.getByRole('heading', { level: 1 }).evaluate((el) => getComputedStyle(el).fontFamily),
    ).toMatch(/^"?Readex Pro/);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(
      /^"?IBM Plex Sans Arabic/,
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      (locale === 'ar' ? ar : en).settings.title,
    );
  }

  const signedOut = await browser.newContext();
  const visitor = await signedOut.newPage();
  await visitor.goto('/ar/sign-in');
  await expect(visitor.getByTestId('logo')).toBeVisible();
  await expect(visitor.getByTestId('logo').locator('[dir=ltr]')).toHaveText('MoaazTech Squad');
  // Browser tab and home-screen icons (Next.js file-based icons and the manifest).
  await expect(visitor.locator('head link[rel=icon][href^="/icon.svg"]')).toHaveCount(1);
  await expect(visitor.locator('head link[rel=icon][href^="/favicon.ico"]')).toHaveCount(1);
  await expect(visitor.locator('head link[rel=apple-touch-icon]')).toHaveCount(1);
  await expect(visitor.locator('head link[rel=manifest]')).toHaveCount(1);
  for (const [path, type] of [
    ['/icon.svg', 'image/svg+xml'],
    ['/favicon.ico', 'image/'],
    ['/apple-icon.png', 'image/png'],
    ['/icons/icon-192.png', 'image/png'],
    ['/icons/maskable-512.png', 'image/png'],
    ['/brand/logo-mark.svg', 'image/svg+xml'],
  ] as const) {
    const res = await visitor.request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()['content-type'], path).toContain(type);
  }
  const manifest = (await (await visitor.request.get('/manifest.webmanifest')).json()) as {
    icons: { src: string; purpose: string }[];
  };
  expect(manifest.icons.map((i) => `${i.src} ${i.purpose}`)).toEqual([
    '/icons/icon-192.png any',
    '/icons/icon-512.png any',
    '/icons/maskable-512.png maskable',
  ]);
  await signedOut.close();
});
