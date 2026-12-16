import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { signedInContext } from './support/helpers';

/**
 * DEF-018 (phase 08 staging): the browser filled the owner's e-mail into "Label (optional)" and the saved sign-in
 * password into "API key" on Settings → AI connections. Only real credential fields may carry a credential
 * autocomplete; every other field and form carries `autocomplete="off"` and the password-manager ignore hints.
 */
test.describe.configure({ mode: 'serial' });

const IGNORE_HINTS = {
  'data-1p-ignore': 'true',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
};

/** Every page with form fields that needs no record id (both locales share the components). */
const PAGES = [
  '/settings',
  '/settings/ai',
  '/settings/privacy',
  '/agents',
  '/agents/new',
  '/chat',
  '/knowledge',
  '/knowledge/items',
  '/knowledge/suggestions',
  '/meetings',
  '/coordinator',
  '/coordinator/tasks',
  '/coordinator/notes',
  '/coordinator/reminders',
  '/reports',
  '/scheduled-tasks',
  '/notifications',
  '/usage',
  '/trash',
];

interface FieldInfo {
  tag: string;
  type: string;
  name: string;
  id: string;
  autocomplete: string | null;
  hints: Record<string, string | null>;
}

async function fieldsOn(page: Page): Promise<{ fields: FieldInfo[]; forms: FieldInfo[] }> {
  return page.evaluate((hintNames) => {
    const info = (el: Element): FieldInfo => ({
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type') ?? '',
      name: el.getAttribute('name') ?? '',
      id: el.id,
      autocomplete: el.getAttribute('autocomplete'),
      hints: Object.fromEntries(hintNames.map((h) => [h, el.getAttribute(h)])),
    });
    const fields = [...document.querySelectorAll('input, textarea, select')]
      .filter(
        (el) => !['hidden', 'submit', 'button', 'reset', 'image'].includes(el.getAttribute('type') ?? ''),
      )
      .map(info);
    const forms = [...document.querySelectorAll('form')]
      .filter((f) => !f.querySelector('[autocomplete="current-password"], [autocomplete="one-time-code"]'))
      .map(info);
    return { fields, forms };
  }, Object.keys(IGNORE_HINTS));
}

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await context.close();
});

test('DEF-018 AI connections: Label and API key are never auto-filled and the key is a masked text field', async () => {
  await page.goto('/en/settings/ai');
  const label = page.locator('input[name=label]');
  const apiKey = page.locator('input[name=apiKey]');
  for (const field of [label, apiKey]) {
    await expect(field).toHaveAttribute('autocomplete', 'off');
    for (const [k, v] of Object.entries(IGNORE_HINTS)) await expect(field).toHaveAttribute(k, v);
    await expect(field).toHaveValue('');
  }
  // Not a password field, so no browser offers or fills the saved sign-in password, yet the key is masked.
  await expect(apiKey).toHaveAttribute('type', 'text');
  await expect(apiKey).toHaveAttribute('spellcheck', 'false');
  expect(await apiKey.evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-text-security'))).toBe(
    'disc',
  );
  await expect(page.locator('form:has(input[name=apiKey])')).toHaveAttribute('autocomplete', 'off');
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await expect(page.locator('[autocomplete=username], [autocomplete=email]')).toHaveCount(0);
});

for (const locale of ['en', 'ar'] as const) {
  test(`DEF-018 every field outside sign-in and re-authentication carries the no-autofill attributes (${locale})`, async () => {
    const problems: string[] = [];
    let count = 0;
    for (const path of PAGES) {
      await page.goto(`/${locale}${path}`);
      await expect(page.locator('main')).toBeVisible();
      const { fields, forms } = await fieldsOn(page);
      for (const f of fields) {
        count += 1;
        const label = `${path} <${f.tag} name=${f.name} id=${f.id}>`;
        // Re-authentication fields (privacy centre) are credentials: password and TOTP code only. CR-017 B3: the
        // Change password card (Settings → Security) adds the new password twice, for password managers.
        const credential =
          (f.type === 'password' && f.autocomplete === 'current-password') ||
          (path === '/settings' && f.type === 'password' && f.autocomplete === 'new-password') ||
          (f.name === 'otp' && f.autocomplete === 'one-time-code' && f.type === 'text');
        if (credential) continue;
        if (f.autocomplete !== 'off') problems.push(`${label} autocomplete=${f.autocomplete}`);
        for (const [k, v] of Object.entries(IGNORE_HINTS))
          if (f.hints[k] !== v) problems.push(`${label} ${k}`);
        if (f.type === 'password' || f.type === 'email') problems.push(`${label} type=${f.type}`);
        if (/e.?mail|user|login|pass/i.test(`${f.name} ${f.id}`))
          problems.push(`${label} credential-like name`);
      }
      for (const f of forms) {
        if (f.autocomplete !== 'off') problems.push(`${path} <form> autocomplete=${f.autocomplete}`);
      }
    }
    expect(problems).toEqual([]);
    expect(count).toBeGreaterThan(20);
  });
}

test('DEF-018 the sign-in form keeps the credential autocomplete for password managers', async ({
  browser,
}) => {
  const anonymous = await browser.newContext();
  const signIn = await anonymous.newPage();
  await signIn.goto('/en/sign-in');
  await expect(signIn.locator('#email')).toHaveAttribute('autocomplete', 'username');
  await expect(signIn.locator('#password')).toHaveAttribute('autocomplete', 'current-password');
  await expect(signIn.locator('#email')).not.toHaveAttribute('data-1p-ignore', /.*/);
  await anonymous.close();
});
