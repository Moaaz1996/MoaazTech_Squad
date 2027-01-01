import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

import en from '../../../messages/en.json' with { type: 'json' };
import { E2E, upstreamOrigin } from './config';

/** Current TOTP code of the seeded owner (fake stack test endpoint). */
export async function currentCode(page: Page): Promise<string> {
  const res = await page.request.get(`${upstreamOrigin}/__test/totp`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { code: string }).code;
}

/**
 * CR-017: the NEW one-time code e-mailed by the app since the last one read (fake Resend mailbox). Waits for it and
 * fails clearly when none arrives (rate-limited, or no code was requested); a code is never returned twice.
 */
export async function emailedCode(page: Page): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`${upstreamOrigin}/__test/email-code`);
        code = res.ok() ? ((await res.json()) as { code: string }).code : undefined;
        return code !== undefined;
      },
      {
        message: 'no NEW e-mailed one-time code arrived (code request refused or rate-limited?)',
        timeout: 10_000,
      },
    )
    .toBe(true);
  return code!;
}

/**
 * CR-017 harness: clears the owner's e-mailed-code history (RULE-090 resend and hourly limits) and marks codes
 * mailed so far as stale. Call before a test that requests a code. Test side only; the app's limits stay as they are.
 */
export async function resetEmailCodes(page: Page): Promise<void> {
  const res = await page.request.delete(`${upstreamOrigin}/__test/email-codes`);
  expect(res.ok()).toBe(true);
}

/**
 * CR-017: in a re-authentication dialog (password already filled), chooses "Use my app" and types the current app
 * code; ENH-002 submits the form at six digits.
 */
export async function confirmWithApp(dialog: Locator | Page, page: Page): Promise<void> {
  await dialog.getByTestId('reauth-use-app').click();
  await dialog.locator('input[name=otp]').fill(await currentCode(page));
}

/**
 * Signs in through the UI (CR-017: password, then always a code). With the authenticator app on the owner chooses
 * "Use my app"; with it off the e-mailed code is read from the fake mailbox.
 */
export async function signIn(page: Page, locale: 'en' | 'ar' = 'en'): Promise<{ method: 'totp' | 'email' }> {
  await resetEmailCodes(page);
  await page.goto(`/${locale}/sign-in`);
  await page.locator('#email').fill(E2E.ownerEmail);
  await page.locator('#password').fill(E2E.ownerPassword);
  await page.locator('form button[type=submit]').click();
  const choose = page.getByTestId('sign-in-choose');
  const code = page.locator('#mfa-code');
  await expect(choose.or(code)).toBeVisible();
  if (await choose.isVisible()) {
    await choose.getByRole('button', { name: en.signIn.useApp }).click();
    await page.locator('#mfa-code').fill(await currentCode(page)); // ENH-002: submitted automatically at six digits
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
    return { method: 'totp' };
  }
  await code.fill(await emailedCode(page));
  await expect(page).toHaveURL(new RegExp(`/${locale}$`));
  return { method: 'email' };
}

/**
 * NFR-009: no serious or critical axe violation. CR-011 TC-245: the page is checked in the light AND the dark
 * theme. The theme is set to Auto on the open page only (nothing is saved) and the device scheme is emulated, so a
 * re-render that re-applies the owner's saved Auto (ThemeSync) cannot switch it half-way. Reduced motion is emulated
 * meanwhile so no colour transition or entry animation is caught half-way. A page with one look only (the landing page is always dark) names its theme.
 */
export async function expectNoSeriousA11yViolations(
  page: Page,
  themes: readonly ('light' | 'dark')[] = ['light', 'dark'],
) {
  // After a client-side navigation Next.js applies the page metadata (title) asynchronously.
  await expect(page).toHaveTitle(/MoaazTech Squad/);
  const original = await page.evaluate(() => document.documentElement.dataset.theme ?? null);
  try {
    for (const theme of themes) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'auto';
      });
      await expect
        .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme))
        .toBe(theme);
      // A colour transition that started before reduced motion was emulated keeps its full duration (changing
      // transition-duration does not shorten a running transition): let it end, so no half-way colour is checked.
      // The end of one can start the next (a child that inherits the colour), so wait until two frames show none.
      await page.evaluate(async () => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
        for (let quiet = 0; quiet < 2;) {
          // What is not shown is left out: a transition inside a closed <details> never ends, and axe skips it too.
          const running = document
            .getAnimations()
            .filter((a) => a instanceof CSSTransition)
            .filter((a) => (a.effect as KeyframeEffect).target?.checkVisibility());
          quiet = running.length === 0 ? quiet + 1 : 0;
          await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
          await frame();
        }
      });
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

/**
 * CR-020 C2: a stand-in for Cloudflare's Turnstile script (no network in e2e). It hands out a token at once and a new
 * one after every reset; the fake stack accepts each once.
 */
export async function fakeTurnstile(page: Page): Promise<void> {
  await page.context().route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `(() => {
        const widgets = new Map(); let n = 0;
        const give = (id) => setTimeout(() => widgets.get(id)?.callback('e2e-good-' + crypto.randomUUID()), 20);
        window.turnstile = {
          render(el, options) { const id = 'w' + ++n; widgets.set(id, options); el.textContent = 'bot check'; give(id); return id; },
          reset(id) { give(id); },
          remove(id) { widgets.delete(id); },
        };
      })();`,
    }),
  );
}

/** Writes into the box of My day and saves what it proposes (RULE-189). */
export async function addEntry(page: Page, text: string): Promise<void> {
  await page.getByTestId('day-box').fill(text);
  await page.getByRole('button', { name: en.myDay.add, exact: true }).click();
  const proposal = page.getByTestId('day-proposal');
  await proposal.getByRole('button', { name: en.myDay.save, exact: true }).click();
  await expect(proposal).toHaveCount(0);
}
export const dayEntry = (page: Page, text: string) => page.getByTestId('day-entry').filter({ hasText: text });
