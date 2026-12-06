import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import en from '../../../messages/en.json' with { type: 'json' };
import { totp } from '../../support/totp';
import { E2E, upstreamOrigin } from './config';

/** Current TOTP code of the seeded owner (fake stack test endpoint). */
export async function currentCode(page: Page): Promise<string> {
  const res = await page.request.get(`${upstreamOrigin}/__test/totp`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { code: string }).code;
}

/** Signs in through the UI. Enrols TOTP on the very first sign-in (reading the key shown on screen). */
export async function signIn(
  page: Page,
  locale: 'en' | 'ar' = 'en',
): Promise<{ enrolled: boolean; recoveryCodes: string[] }> {
  await page.goto(`/${locale}/sign-in`);
  await page.locator('#email').fill(E2E.ownerEmail);
  await page.locator('#password').fill(E2E.ownerPassword);
  await page.locator('form button[type=submit]').click();
  const enrol = page.getByTestId('totp-secret');
  const code = page.locator('#mfa-code');
  await expect(enrol.or(code)).toBeVisible();
  if (await enrol.isVisible()) {
    const secret = (await enrol.textContent())!.trim();
    // ENH-002: six digits submit the code by themselves (no click).
    await page.locator('#enroll-code').fill(totp(secret, new Date()));
    const list = page.getByTestId('recovery-codes');
    await expect(list).toBeVisible();
    const recoveryCodes = (await list.locator('li').allTextContents()).map((s) => s.trim());
    await page.getByRole('button', { name: en.signIn.recoveryDone }).click();
    await expect(page).toHaveURL(/\/en$/);
    return { enrolled: true, recoveryCodes };
  }
  await code.fill(await currentCode(page)); // ENH-002: submitted automatically at six digits
  await expect(page).toHaveURL(/\/en$/);
  return { enrolled: false, recoveryCodes: [] };
}

/**
 * NFR-009: no serious or critical axe violation. CR-011 TC-245: the page is checked in the light AND the dark
 * theme. The theme is set to Auto on the open page only (nothing is saved) and the device scheme is emulated, so a
 * re-render that re-applies the owner's saved Auto (ThemeSync) cannot switch it half-way. Reduced motion is emulated
 * meanwhile so no colour transition or entry animation is caught half-way.
 */
export async function expectNoSeriousA11yViolations(page: Page) {
  // After a client-side navigation Next.js applies the page metadata (title) asynchronously.
  await expect(page).toHaveTitle(/MoaazTech Squad/);
  const original = await page.evaluate(() => document.documentElement.dataset.theme ?? null);
  try {
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'auto';
      });
      await expect
        .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme))
        .toBe(theme);
      // A colour transition that started before reduced motion was emulated keeps its full duration (changing
      // transition-duration does not shorten a running transition): let it end, so no half-way colour is checked.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a instanceof CSSTransition)
            .map((a) => a.finished.catch(() => undefined)),
        ),
      );
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(
        blocking.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
      ).toEqual([]);
    }
  } finally {
    await page.evaluate((t) => {
      if (t === null) delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = t;
    }, original);
    await page.emulateMedia({ colorScheme: null, reducedMotion: null });
  }
}

/** Saved owner session for this run (test-results is emptied at the start of every run). */
const OWNER_STATE = path.join('test-results', '.auth', 'owner.json');

/**
 * A browser context signed in as the owner, reusing this run's saved session when it is still valid. The
 * sign-in endpoint allows 10 attempts per minute per IP (API-002), so later spec files share one session.
 */
export async function signedInContext(
  browser: Browser,
  override?: { viewport: { width: number; height: number }; isMobile?: boolean; hasTouch?: boolean },
): Promise<BrowserContext> {
  // Keep the project's device settings (the phone project uses a 360 px viewport) unless a test asks for another
  // screen (CR-011 TC-248: a 390 px phone from the desktop project).
  const { viewport, isMobile, hasTouch } = test.info().project.use;
  const device = override ?? { viewport, isMobile, hasTouch };
  if (existsSync(OWNER_STATE)) {
    const context = await browser.newContext({ ...device, storageState: OWNER_STATE });
    const probe = await context.newPage();
    await probe.goto('/en/agents');
    const valid = !probe.url().includes('/sign-in');
    await probe.close();
    if (valid) return context;
    await context.close();
  }
  const context = await browser.newContext(device);
  const page = await context.newPage();
  await signIn(page);
  mkdirSync(path.dirname(OWNER_STATE), { recursive: true });
  await context.storageState({ path: OWNER_STATE });
  await page.close();
  return context;
}

/**
 * CR-011: destructive actions ask in the app's own confirm dialog (an `alertdialog` named by its title) instead of
 * the browser's `window.confirm`. Confirms it with the button of the same name and waits until it has closed.
 */
export async function confirmInDialog(page: Page, name: string) {
  const dialog = page.getByRole('alertdialog', { name });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name, exact: true }).click();
  await expect(dialog).toBeHidden();
}
