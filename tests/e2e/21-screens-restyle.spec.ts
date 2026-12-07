import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-011 build part 3 (every screen in the Night Studio design, NFR-022): the app's own confirm dialog (focus trap,
 * Esc cancels without acting, focus goes back), the save toast, contrast with both open (TC-245), reduced motion
 * for the new animations (TC-246), DEV-123 (only messages that arrive after a thread opened slide in) and the
 * restyled screens at 1280 and 390 px.
 */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let threadUrl = '';

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await context.close();
});

/** Seconds of a computed duration list such as "0.28s, 1e-05s" (the longest). */
function longest(durations: string): number {
  return Math.max(
    ...durations.split(',').map((d) => {
      const v = d.trim();
      return v.endsWith('ms') ? parseFloat(v) / 1000 : parseFloat(v);
    }),
  );
}

const focusInside = (p: Page, testId: string) =>
  p.evaluate(
    (id) => document.querySelector(`[data-testid="${id}"]`)?.contains(document.activeElement) ?? false,
    testId,
  );

test('NFR-022 DEV-123 messages already in a thread do not slide in when it opens; a new one does', async () => {
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).first().click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  threadUrl = page.url();
  await page.getByTestId('composer').fill('@Finance what is VAT in KSA?');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('agent-message').last()).toHaveAttribute('data-status', 'complete');
  await expect(page.getByTestId('owner-message').last()).toHaveAttribute('data-animated', 'true');

  await page.reload();
  const messages = page.locator('[data-testid=owner-message], [data-testid=agent-message]');
  await expect(messages).toHaveCount(2);
  for (const message of await messages.all()) {
    await expect(message).not.toHaveAttribute('data-animated', /.*/);
    expect(await message.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  }
  await page.getByTestId('composer').fill('@Finance and zakat?');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('owner-message').last()).toHaveAttribute('data-animated', 'true');
  await expect(page.getByTestId('agent-message').last()).toHaveAttribute('data-status', 'complete');
});

test('NFR-022 the confirm dialog traps focus, Esc and Cancel close it without moving the thread to the Trash', async () => {
  await page.goto(threadUrl);
  const trash = page.getByRole('button', { name: en.chat.delete });
  await trash.click();
  const dialog = page.getByRole('alertdialog', { name: en.chat.delete });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(en.chat.deleteConfirm);
  // A destructive confirmation starts on Cancel.
  await expect(dialog.getByRole('button', { name: en.ui.cancel })).toBeFocused();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await focusInside(page, 'confirm-dialog')).toBe(true);
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focusInside(page, 'confirm-dialog')).toBe(true);
  }
  // TC-245: no contrast or name violation with the dialog open, in both themes.
  await expectNoSeriousA11yViolations(page);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trash).toBeFocused();
  await expect(page).toHaveURL(threadUrl);

  await trash.click();
  await dialog.getByRole('button', { name: en.ui.cancel }).click();
  await expect(dialog).toBeHidden();
  await expect(trash).toBeFocused();
  // Nothing was moved: the thread still opens with its messages.
  await page.goto(threadUrl);
  await expect(page.getByTestId('owner-message')).toHaveCount(2);
});

test('NFR-022 a save confirmation is a toast (role status) that can be dismissed; contrast holds with it open', async () => {
  await page.goto('/en/coordinator/notes');
  await page.getByTestId('note-body').fill('Restyle check note');
  await page.getByTestId('note-add').click();
  const note = page.locator('li', { hasText: 'Restyle check note' });
  await expect(note).toBeVisible();
  await note.getByRole('button', { name: en.coordinator.delete, exact: true }).click();
  const status = page.getByRole('status');
  await expect(status).toHaveText(en.coordinator.noteTrashed);
  await expect(page.getByTestId('toast')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('toast').getByRole('button', { name: en.ui.dismiss }).click();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('NFR-022 TC-246 with reduced motion the dialog, toast, typing dots and tab indicator do not animate', async ({
  browser,
}) => {
  const reduced = await browser.newContext({
    storageState: await context.storageState(),
    reducedMotion: 'reduce',
  });
  const p = await reduced.newPage();
  const timing = (selector: string) =>
    p
      .locator(selector)
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { animation: s.animationDuration, transition: s.transitionDuration };
      });

  await p.goto('/en/chat');
  const indicator = await timing('[data-testid=tab-indicator]');
  expect(longest(indicator.transition)).toBeLessThanOrEqual(0.00001);

  await p.goto(threadUrl);
  await p.getByRole('button', { name: en.chat.delete }).click();
  await expect(p.getByRole('alertdialog')).toBeVisible();
  const dialog = await timing('[data-testid=confirm-dialog]');
  expect(longest(dialog.animation)).toBeLessThanOrEqual(0.00001);
  await p.keyboard.press('Escape');

  // The typing dots (shown while a reply streams; too short-lived in the fake stack to catch reliably): the same
  // utility class on a probe element, so the reduced-motion rule is what is checked.
  const dots = await p.evaluate(() => {
    const probe = document.createElement('span');
    probe.className = 'animate-typing';
    document.body.append(probe);
    const { animationName, animationDuration } = getComputedStyle(probe);
    probe.remove();
    return { animationName, animationDuration };
  });
  expect(dots.animationName).toBe('typing');
  expect(longest(dots.animationDuration)).toBeLessThanOrEqual(0.00001);

  await p.goto('/en/coordinator/notes');
  await p.getByTestId('note-body').fill('Reduced motion note');
  await p.getByTestId('note-add').click();
  await p
    .locator('li', { hasText: 'Reduced motion note' })
    .getByRole('button', { name: en.coordinator.delete, exact: true })
    .click();
  await expect(p.getByTestId('toast')).toBeVisible();
  const toast = await timing('[data-testid=toast]');
  expect(longest(toast.animation)).toBeLessThanOrEqual(0.00001);
  const running = await p.evaluate(() =>
    document
      .getAnimations()
      .map((a) => Number(a.effect?.getComputedTiming().duration ?? 0))
      .filter((d) => d > 0.01),
  );
  expect(running).toEqual([]);
  await reduced.close();
});

const RESTYLED = [
  '/en',
  '/en/chat',
  '/en/knowledge',
  '/en/knowledge/items',
  '/en/knowledge/suggestions',
  '/en/coordinator',
  '/en/coordinator/reminders',
  '/en/coordinator/tasks',
  '/en/coordinator/notes',
  '/ar/coordinator',
];

for (const width of [1280, 390]) {
  test(`NFR-009 NFR-022 TC-245 restyled screens at ${width} px: no contrast or name violation in both themes, no sideways page scroll`, async ({
    browser,
  }) => {
    const sized = await browser.newContext({
      storageState: await context.storageState(),
      viewport: { width, height: width < 640 ? 844 : 900 },
    });
    const p = await sized.newPage();
    for (const path of [...RESTYLED, threadUrl.replace(/^https?:\/\/[^/]+/, '')]) {
      await p.goto(path);
      await expect(p.locator('main')).toBeVisible();
      await expectNoSeriousA11yViolations(p);
      const fits = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(fits, path).toBe(true);
    }
    if (width < 640) {
      // §7.2: on a phone the top bar shows the thread title and its agents.
      await p.goto(threadUrl);
      await expect(p.getByTestId('topbar-thread')).toBeVisible();
      await expect(p.getByTestId('topbar-thread').getByRole('img')).toHaveAttribute('aria-label', /Finance/);
    }
    await sized.close();
  });
}
