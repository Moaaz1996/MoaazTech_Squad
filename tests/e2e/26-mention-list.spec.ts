import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { signedInContext } from './support/helpers';

/**
 * DEF-034 (US-013, US-014, TC-024): the @-mention list in the chat composer. It stays inside the viewport in a
 * new chat, shows "@alias" in reading order next to an Arabic name, and lists @team once. Runs on the desktop
 * and the 360 px phone project, in English and Arabic.
 */
for (const locale of ['en', 'ar'] as const) {
  test(`US-013 US-014 DEF-034 ${locale}: the @-mention list stays inside the viewport in a new chat`, async ({
    browser,
  }) => {
    const context = await signedInContext(browser);
    const page = await context.newPage();
    await openNewChat(page, locale);
    const box = page.getByTestId('composer');
    await box.fill('@');
    const list = page.getByTestId('mention-options');
    await expect(list).toBeVisible();
    await page.waitForTimeout(300); // let the open animation finish before measuring
    const view = page.viewportSize()!;
    const rect = (await list.boundingBox())!;
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.height).toBeLessThanOrEqual(view.height);
    expect(rect.x + rect.width).toBeLessThanOrEqual(view.width);
    expect(rect.height).toBeGreaterThan(0);
    // The first option can be clicked (Playwright refuses when it is outside the viewport) and the list scrolls
    // when it is shorter than its content.
    await list.getByRole('option').first().click({ trial: true });
    const last = list.getByRole('option').last();
    await last.scrollIntoViewIfNeeded();
    const lastRect = (await last.boundingBox())!;
    expect(lastRect.y + lastRect.height).toBeLessThanOrEqual(view.height);
    await context.close();
  });

  test(`US-013 US-014 DEF-034 ${locale}: option rows read "name @alias" in order and @team appears once`, async ({
    browser,
  }) => {
    const context = await signedInContext(browser);
    const page = await context.newPage();
    await openNewChat(page, locale);
    await page.getByTestId('composer').fill('@');
    const list = page.getByTestId('mention-options');
    await expect(list).toBeVisible();
    const rows = list.getByRole('option');
    const count = await rows.count();
    for (let i = 0; i < count; i++) {
      const row = rows.nth(i);
      const text = (await row.innerText()).replace(/\s+/g, ' ');
      const handles = (await row.getByTestId('mention-alias').allTextContents()).join('').match(/@/g) ?? [];
      expect(handles.length, `row "${text}" shows one @`).toBe(1);
      const geometry = await row.evaluate((el) => {
        const name = el.querySelector('[data-testid="mention-name"]')!.getBoundingClientRect();
        const alias = el.querySelector('[data-testid="mention-alias"]');
        if (!alias) return { name: { left: name.left, right: name.right }, alias: null, at: null };
        const chars: { char: string; left: number }[] = [];
        const walker = document.createTreeWalker(alias, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
          for (let index = 0; index < node.length; index++) {
            range.setStart(node, index);
            range.setEnd(node, index + 1);
            chars.push({ char: node.data[index]!, left: range.getBoundingClientRect().left });
          }
        }
        const a = alias.getBoundingClientRect();
        return {
          name: { left: name.left, right: name.right },
          alias: { left: a.left, right: a.right },
          at: { atLeft: chars[0]!.left, nextLeft: chars[1]!.left, chars: chars.map((c) => c.char).join('') },
        };
      });
      // The @ sits on the left of the alias letters (the alias is always read left to right) ...
      if (geometry.at)
        expect(geometry.at.atLeft, `row "${text}": @ before the alias`).toBeLessThan(geometry.at.nextLeft);
      // ... and the alias comes after the name in reading order: to its right in English, to its left in Arabic.
      if (geometry.alias) {
        if (locale === 'ar')
          expect(geometry.alias.right, `row "${text}"`).toBeLessThanOrEqual(geometry.name.left + 1);
        else expect(geometry.alias.left, `row "${text}"`).toBeGreaterThanOrEqual(geometry.name.right - 1);
      }
    }
    // @team is one row that shows "@team" once (Arabic: "@الفريق"); the avatar's @ is decorative (aria-hidden).
    await page.getByTestId('composer').fill(locale === 'ar' ? '@الف' : '@team');
    const teamRow = list.getByRole('option');
    await expect(teamRow).toHaveCount(1);
    expect(((await teamRow.first().textContent()) ?? '').match(/@/g)?.length).toBe(2); // avatar glyph + label
    await expect(
      teamRow.first().getByText(locale === 'ar' ? '@الفريق' : '@team', { exact: true }),
    ).toHaveCount(1);
    await context.close();
  });
}

test('US-013 US-014 DEF-034 picking a mention inserts exactly one mention and one trailing space', async ({
  browser,
}) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  await openNewChat(page, 'en');
  const box = page.getByTestId('composer');
  const options = page.getByTestId('mention-options');
  await box.fill('@');
  await expect(options).toBeVisible();
  const firstLabel = (
    await options.getByRole('option').first().getByTestId('mention-alias').innerText()
  ).trim();
  await options.getByRole('option').first().click();
  await expect(box).toHaveValue(`${firstLabel} `);
  expect(((await box.inputValue()).match(/@/g) ?? []).length).toBe(1);
  await expect(options).toBeHidden();
  // Same with the keyboard, after typing part of a name.
  await box.fill('hello @Fi');
  await box.press('Enter');
  await expect(box).toHaveValue('hello @Fin ');
  await context.close();
});

async function openNewChat(page: Page, locale: 'en' | 'ar') {
  await page.goto(`/${locale}/chat`);
  await page.getByRole('button', { name: (locale === 'en' ? en : ar).chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
}
