import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-015 (DEF-036, RULE-083): the dictation language choice next to every microphone button: TC-295 (three mic
 * buttons, two options, first default = app language, never auto), TC-296 (remembered on the device, shared, bad
 * storage), TC-299 (shown and locked while recording), TC-300 (keyboard, labels, `lang`, RTL order, 360 px, axe).
 * Chromium's fake microphone records; the fake speech service (added by 11-coordinator.spec.ts) answers.
 * Runs on the desktop and on the 360 px phone project. What the provider receives (language, hint) is TC-297 / TC-298
 * in tests/integration/meetings.test.ts.
 */
test.describe.configure({ mode: 'serial' });

const SCREENS = [
  { name: 'chat', path: '/chat' },
  { name: 'Notes', path: '/coordinator/notes' },
  { name: 'Reminders', path: '/coordinator/reminders' },
] as const;

type Locale = 'en' | 'ar';
const messages = { en, ar };

async function open(page: Page, locale: Locale, screen: (typeof SCREENS)[number]): Promise<void> {
  await page.goto(`/${locale}${screen.path}`);
  if (screen.name === 'chat') {
    await page.getByRole('button', { name: messages[locale].chat.newThread, exact: true }).click();
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  }
  await expect(page.getByTestId('mic')).toBeVisible();
}

/** The `languageHint` of every clip the page posts to API-093. */
function watchClips(page: Page): string[] {
  const sent: string[] = [];
  void page.route('**/api/v1/speech/transcriptions', async (route) => {
    const body = route.request().postDataBuffer()?.toString('latin1') ?? '';
    sent.push(/name="languageHint"\r\n\r\n(\w+)/.exec(body)?.[1] ?? 'missing');
    await route.continue();
  });
  return sent;
}

async function choose(page: Page, language: 'ar' | 'en'): Promise<void> {
  await page.locator(`[data-testid=dictation-language] label[lang=${language}]`).click();
  await expect(page.getByTestId(`dictation-${language}`)).toBeChecked();
}

async function record(page: Page): Promise<void> {
  await page.getByTestId('mic').click();
  await expect(page.getByTestId('mic-stop')).toBeVisible();
  await page.waitForTimeout(1_000);
  await page.getByTestId('mic-stop').click();
  await expect(page.getByTestId('mic')).toBeEnabled();
}

let context: BrowserContext;
let page: Page;
test.beforeEach(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterEach(async () => {
  await context.close();
});

for (const screen of SCREENS) {
  test(`US-018 TC-295 the Arabic / English choice sits next to the ${screen.name} mic; first default is the app language`, async () => {
    for (const locale of ['en', 'ar'] as const) {
      await open(page, locale, screen);
      const group = page.getByRole('group', { name: messages[locale].voice.dictationLabel });
      await expect(group).toBeVisible();
      await expect(group.getByRole('radio')).toHaveCount(2);
      await expect(group.getByRole('radio', { name: 'العربية' })).toHaveAttribute('type', 'radio');
      await expect(group.getByRole('radio', { name: 'English' })).toHaveAttribute('type', 'radio');
      // First use: the app language.
      await expect(page.getByTestId(`dictation-${locale}`)).toBeChecked();
      // Directly before the mic, in the same row.
      const g = (await group.boundingBox())!;
      const m = (await page.getByTestId('mic').boundingBox())!;
      expect(Math.abs(g.y + g.height / 2 - (m.y + m.height / 2))).toBeLessThan(m.height);
      await page.evaluate(() => window.localStorage.clear());
    }
  });
}

test('US-018 TC-295 independent of the app language: Arabic app, English dictation; never "auto"', async () => {
  const sent = watchClips(page);
  await open(page, 'ar', SCREENS[1]);
  await record(page); // first use: the app language
  await choose(page, 'en');
  await record(page);
  await expect(page.getByTestId('note-body')).toHaveValue(/budget/); // English transcript from the fake service
  expect(sent).toEqual(['ar', 'en']);
  expect(sent).not.toContain('auto');
});

test('US-018 TC-295 the chat and Reminders mics send the chosen language too', async () => {
  const sent = watchClips(page);
  await open(page, 'en', SCREENS[0]);
  await choose(page, 'ar'); // English app, Arabic dictation
  await record(page);
  await expect(page.getByTestId('composer')).toHaveValue(/الميزانية/);
  await open(page, 'en', SCREENS[2]);
  await expect(page.getByTestId('dictation-ar')).toBeChecked(); // shared choice
  await record(page);
  expect(sent).toEqual(['ar', 'ar']);
});

test('US-018 TC-296 the choice is remembered on this device and shared by all mic buttons', async () => {
  await open(page, 'en', SCREENS[1]);
  await choose(page, 'ar');
  await open(page, 'en', SCREENS[0]);
  await expect(page.getByTestId('dictation-ar')).toBeChecked();
  await page.reload();
  await expect(page.getByTestId('dictation-ar')).toBeChecked();
  await open(page, 'ar', SCREENS[2]);
  await choose(page, 'en');
  await open(page, 'en', SCREENS[1]);
  await expect(page.getByTestId('dictation-en')).toBeChecked();
});

test('US-018 TC-296 EC-092 blocked or damaged storage falls back to the app language', async () => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  const sent = watchClips(page);
  await open(page, 'ar', SCREENS[1]);
  await expect(page.getByTestId('dictation-ar')).toBeChecked();
  await choose(page, 'en'); // still works for this visit
  await record(page);
  expect(sent).toEqual(['en']);

  const damaged = await context.newPage();
  await damaged.addInitScript(() => window.localStorage.setItem('msq.dictationLanguage', 'auto'));
  await open(damaged, 'en', SCREENS[1]);
  await expect(damaged.getByTestId('dictation-en')).toBeChecked();
});

test('US-018 TC-299 EC-091 the language is shown while recording and the choice is locked', async () => {
  await open(page, 'en', SCREENS[1]);
  await choose(page, 'ar');
  await page.getByTestId('mic').click();
  const stop = page.getByTestId('mic-stop');
  await expect(stop).toContainText('· Arabic');
  await expect(stop).toHaveAccessibleName(/Stop recording, \d:\d\d of 5:00, Arabic/);
  await expect(page.getByTestId('dictation-ar')).toBeDisabled();
  await expect(page.getByTestId('dictation-en')).toBeDisabled();
  await stop.click();
  await expect(page.getByTestId('mic')).toBeEnabled();
  await expect(page.getByTestId('dictation-en')).toBeEnabled();

  await open(page, 'ar', SCREENS[1]);
  await choose(page, 'en');
  await page.getByTestId('mic').click();
  await expect(page.getByTestId('mic-stop')).toContainText('· English');
  await expect(page.getByTestId('mic-stop')).toHaveAccessibleName(/إيقاف التسجيل، \d:\d\d من 5:00، English/);
  await page.getByTestId('mic-stop').click();
  await expect(page.getByTestId('mic')).toBeEnabled();
});

test('US-018 TC-300 one tab stop, arrow keys, lang, RTL order, fits the screen, axe clean', async () => {
  for (const locale of ['en', 'ar'] as const) {
    await open(page, locale, SCREENS[1]);
    const first = page.getByTestId(`dictation-${locale}`);
    await first.focus();
    await expect(first).toBeFocused();
    // One tab stop: Tab leaves the group (the other option is not a stop).
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('dictation-language').locator(':focus')).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    await expect(first).toBeFocused();
    // Arrow keys change the choice.
    const other = locale === 'en' ? 'ar' : 'en';
    await page.keyboard.press(locale === 'ar' ? 'ArrowLeft' : 'ArrowRight');
    await expect(page.getByTestId(`dictation-${other}`)).toBeChecked();
    await expect(page.locator('[data-testid=dictation-language] label[lang=ar]')).toBeVisible();
    await expect(page.locator('[data-testid=dictation-language] label[lang=en]')).toBeVisible();
    // Order follows the page direction: Arabic on the right in Arabic, English on the left in English.
    const arBox = (await page.locator('[data-testid=dictation-language] label[lang=ar]').boundingBox())!;
    const enBox = (await page.locator('[data-testid=dictation-language] label[lang=en]').boundingBox())!;
    if (locale === 'ar') expect(arBox.x).toBeGreaterThan(enBox.x);
    else expect(enBox.x).toBeLessThan(arBox.x);
    // Fits without sideways scrolling, also on a 360 px phone.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const group = (await page.getByTestId('dictation-language').boundingBox())!;
    expect(group.x).toBeGreaterThanOrEqual(0);
    expect(group.x + group.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await expectNoSeriousA11yViolations(page);
    await page.evaluate(() => window.localStorage.clear());
  }
});

test('US-018 TC-300 the chat mic row fits a narrow screen and passes axe', async () => {
  await open(page, 'ar', SCREENS[0]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yViolations(page);
});
