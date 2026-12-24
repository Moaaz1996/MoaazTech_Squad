import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-012 build part 1: the owner's display name (FR-102, US-065: TC-250, TC-251) and agent colours (FR-103,
 * US-066: TC-253, TC-255). Shared owner state: every test leaves the name empty and Finance on Automatic.
 */
test.describe.configure({ mode: 'serial' });

const DESKTOP = { viewport: { width: 1280, height: 800 } };
const COLOURS = ['violet', 'amber', 'pink', 'rose', 'cyan', 'teal', 'lime', 'blue'] as const;

async function apiJson<T>(page: Page, path: string, init?: { method: string; body: unknown }): Promise<T> {
  return page.evaluate(
    async ({ path, init }) => {
      const res = await fetch(`/api/v1${path}`, {
        method: init?.method ?? 'GET',
        headers: {
          'content-type': 'application/json',
          'x-account-id':
            document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
          'x-requested-with': 'msq',
        },
        body: init ? JSON.stringify(init.body) : undefined,
      });
      return (await res.json()) as T;
    },
    { path, init },
  );
}

const clearName = (page: Page) => apiJson(page, '/me', { method: 'PATCH', body: { displayName: null } });

async function finance(page: Page): Promise<{ id: string; colour: string | null }> {
  const agents = await apiJson<{ id: string; slug: string; colour: string | null }[]>(page, '/agents');
  return agents.find((a) => a.slug === 'finance')!;
}

const profileButton = (page: Page) => page.getByTestId('profile-button');

test('US-065 FR-102 TC-250 the name saved in Settings → Profile shows in the profile menu, avatar and folded tooltip, on every device', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  try {
    await page.goto('/en/settings');
    await clearName(page);
    await page.reload();
    // Without a name the e-mail is shown (as before CR-012).
    await expect(profileButton(page).getByTestId('profile-button-name')).toHaveText(E2E.ownerEmail);

    // The profile menu's "Profile" entry opens the Profile section at the top of Settings.
    await profileButton(page).click();
    await page.getByRole('menuitem', { name: en.profileMenu.profile }).click();
    await expect(page).toHaveURL(/\/en\/settings#profile$/);
    const section = page.getByRole('region', { name: en.profile.title });
    await expect(section).toBeVisible();
    await expect(section.getByTestId('profile-email')).toHaveText(E2E.ownerEmail);

    const input = section.getByRole('textbox', { name: en.profile.nameLabel });
    await expect(input).toHaveAttribute('autocomplete', 'off'); // NFR-021 / DEF-018
    await expect(input).toHaveAttribute('data-1p-ignore', 'true');
    await input.fill('  Moaaz  ');
    await section.getByRole('button', { name: en.profile.save }).click();
    await expect(page.getByTestId('toast')).toContainText(en.profile.saved);
    await expect(input).toHaveValue('Moaaz');

    const me = await apiJson<{ displayName: string | null }>(page, '/me');
    expect(me.displayName).toBe('Moaaz');
    await expect(profileButton(page).getByTestId('profile-button-name')).toHaveText('Moaaz');
    await expect(profileButton(page).getByTestId('avatar')).toHaveText('M');
    await profileButton(page).click();
    await expect(page.getByTestId('profile-menu').getByTestId('profile-name')).toHaveText('Moaaz');
    await page.keyboard.press('Escape');

    // Folded menu: the avatar only, with the name as its tooltip on keyboard focus.
    await page.getByRole('button', { name: en.nav.collapse }).click();
    await profileButton(page).hover();
    await expect(page.getByRole('tooltip')).toHaveText('Moaaz');
    await expect(profileButton(page).getByTestId('avatar')).toBeVisible();
    await page.getByRole('button', { name: en.nav.expand }).click();

    // A second browser signed in to the same account shows the same name.
    const other = await signedInContext(browser, DESKTOP);
    const otherPage = await other.newPage();
    await otherPage.goto('/en/chat');
    await expect(profileButton(otherPage).getByTestId('profile-button-name')).toHaveText('Moaaz');
    await other.close();

    // The activity log names the field only.
    await page.goto('/en/settings/activity');
    await expect(page.getByTestId('activity-log')).toContainText(en.activity.event_settings_changed);

    // Clearing the name shows the e-mail again.
    await page.goto('/en/settings#profile');
    await page.getByRole('textbox', { name: en.profile.nameLabel }).fill('   ');
    await page.getByRole('button', { name: en.profile.save }).click();
    await expect(page.getByTestId('toast')).toContainText(en.profile.cleared);
    await expect(profileButton(page).getByTestId('profile-button-name')).toHaveText(E2E.ownerEmail);
  } finally {
    await clearName(page);
    await context.close();
  }
});

test('US-065 TC-251 EC-086 61 characters are refused in the form; Arabic and emoji names keep their own direction and letter', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  try {
    await page.goto('/en/settings#profile');
    const input = page.getByRole('textbox', { name: en.profile.nameLabel });
    await input.fill('a'.repeat(61));
    await page.getByRole('button', { name: en.profile.save }).click();
    await expect(page.getByTestId('display-name-error')).toHaveText(en.profile.tooLong);
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    expect((await apiJson<{ displayName: string | null }>(page, '/me')).displayName).toBeNull();
    await expectNoSeriousA11yViolations(page); // the Profile section with its error, light and dark

    await input.fill('محمد Moaaz');
    await page.getByRole('button', { name: en.profile.save }).click();
    await expect(page.getByTestId('display-name-error')).toBeHidden();
    await expect(profileButton(page).getByTestId('profile-button-name')).toHaveText('محمد Moaaz');
    await expect(profileButton(page).getByTestId('profile-button-name')).toHaveAttribute('dir', 'auto');
    await expect(profileButton(page).getByTestId('avatar')).toHaveText('م');

    const emoji = String.fromCodePoint(0x1f642);
    await input.fill(`${emoji} Moaaz`);
    await page.getByRole('button', { name: en.profile.save }).click();
    await expect(profileButton(page).getByTestId('avatar')).toHaveText(emoji);

    // Arabic page: the section, its labels and the axe check.
    await page.goto('/ar/settings#profile');
    await expect(page.getByRole('region', { name: ar.profile.title })).toBeVisible();
    await expect(page.getByRole('textbox', { name: ar.profile.nameLabel })).toHaveValue(`${emoji} Moaaz`);
    await expectNoSeriousA11yViolations(page);
  } finally {
    await clearName(page);
    await context.close();
  }
});

test('US-066 FR-103 TC-253 Finance set to Lime is saved at once and coloured everywhere, also in another browser', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  await page.goto('/en/agents');
  const { id } = await finance(page);
  try {
    await page.goto(`/en/agents/${id}`);
    const picker = page.getByRole('radiogroup', { name: en.agentColour.title });
    await expect(
      picker.getByRole('radio', { name: `${en.agentColour.automatic} (${en.agentColour.teal})` }),
    ).toBeChecked();
    await picker.locator('label[data-colour-option="lime"]').click(); // a click on the swatch
    await expect(page.getByTestId('toast')).toContainText(en.agentColour.saved);
    await expect(page.getByTestId('agent-colour-preview').getByTestId('agent-avatar')).toHaveAttribute(
      'data-colour',
      'lime',
    );
    await expect.poll(async () => (await finance(page)).colour).toBe('lime');

    // The Agents list and the chat composer's suggestions use the chosen colour.
    await page.goto('/en/agents');
    await expect(page.locator('[data-slug="finance"]').getByTestId('agent-avatar')).toHaveAttribute(
      'data-colour',
      'lime',
    );
    await page.goto('/en/chat');
    await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
    await page.getByTestId('composer').fill('@Fin');
    await expect(
      page
        .getByTestId('mention-options')
        .getByRole('option', { name: /Finance/ })
        .getByTestId('agent-avatar'),
    ).toHaveAttribute('data-colour', 'lime');

    // Another browser sees the same colour after loading the page.
    const other = await signedInContext(browser, DESKTOP);
    const otherPage = await other.newPage();
    await otherPage.goto(`/en/agents/${id}`);
    await expect(
      otherPage
        .getByRole('radiogroup', { name: en.agentColour.title })
        .getByRole('radio', { name: en.agentColour.lime, exact: true }),
    ).toBeChecked();
    await other.close();

    // Back to Automatic: the default (teal) colour again.
    await page.goto(`/en/agents/${id}`);
    await page.locator('label[data-colour-option="automatic"]').click();
    await expect.poll(async () => (await finance(page)).colour).toBeNull();
    await expect(page.getByTestId('agent-colour-preview').getByTestId('agent-avatar')).toHaveAttribute(
      'data-colour',
      'teal',
    );
  } finally {
    await apiJson(page, `/agents/${id}/colour`, { method: 'PUT', body: { colour: null } });
    await context.close();
  }
});

test('US-066 NFR-009 TC-255 the colour picker is one radio group of 9 named options, works with arrow keys, and passes axe in both themes and languages', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  await page.goto('/en/agents');
  const { id } = await finance(page);
  try {
    for (const [locale, m] of [
      ['en', en],
      ['ar', ar],
    ] as const) {
      await page.goto(`/${locale}/agents/${id}`);
      const picker = page.getByRole('radiogroup', { name: m.agentColour.title });
      const radios = picker.getByRole('radio');
      await expect(radios).toHaveCount(9);
      const names = await radios.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
      expect(names).toEqual([
        `${m.agentColour.automatic} (${m.agentColour.teal})`,
        ...COLOURS.map((c) => m.agentColour[c]),
      ]);
      await expectNoSeriousA11yViolations(page);
    }
    expect(['بنفسجي', 'كهرماني', 'وردي', 'زهري', 'سماوي', 'فيروزي', 'ليموني', 'أزرق']).toEqual(
      COLOURS.map((c) => ar.agentColour[c]),
    ); // the names approved by the owner (CR-012 Q-2)

    // Keyboard: focus the checked option, arrows move and select (native radios); the tooltip names the colour.
    await page.goto(`/en/agents/${id}`);
    const picker = page.getByRole('radiogroup', { name: en.agentColour.title });
    const automatic = picker.getByRole('radio', {
      name: `${en.agentColour.automatic} (${en.agentColour.teal})`,
    });
    await automatic.focus();
    await page.keyboard.press('ArrowRight');
    const violet = picker.getByRole('radio', { name: en.agentColour.violet, exact: true });
    await expect(violet).toBeFocused();
    await expect(violet).toBeChecked();
    await expect(page.getByRole('tooltip')).toHaveText(en.agentColour.violet);
    await expect.poll(async () => (await finance(page)).colour).toBe('violet');
    await page.keyboard.press('ArrowRight');
    await expect(picker.getByRole('radio', { name: en.agentColour.amber, exact: true })).toBeChecked();
    await expect.poll(async () => (await finance(page)).colour).toBe('amber');
    // The focused option shows the focus ring (visible focus).
    const outline = await picker
      .locator('label[data-colour-option="amber"]')
      .evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
    await expectNoSeriousA11yViolations(page); // with a colour chosen and the check mark on it
  } finally {
    await apiJson(page, `/agents/${id}/colour`, { method: 'PUT', body: { colour: null } });
    await context.close();
  }
});
