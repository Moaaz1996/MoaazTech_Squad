import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * ENH-005 (owner decisions 2026-12-04): one live knowledge file per file name. A second upload as knowledge
 * with the name asks "Replace or Cancel?"; Cancel keeps the existing file, Replace leaves one live file (the new
 * one) and puts the old one in the Trash. In English and Arabic. Chat attachments may use any name.
 */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await context.close();
});

async function uploadKnowledge(name: string, text: string): Promise<void> {
  await page.getByTestId('upload-knowledge').setInputFiles({
    name,
    mimeType: 'text/markdown',
    buffer: Buffer.from(text),
  });
}

const rows = (name: string) => page.getByTestId('documents').locator('li', { hasText: name });

for (const [lang, m] of [
  ['en', en],
  ['ar', ar],
] as const) {
  test(`ENH-005 the same file name asks Replace or Cancel; Cancel keeps one, Replace keeps the new one (${lang})`, async () => {
    const name = `ENH-005 ${lang} skill.md`;
    await page.goto(`/${lang}/knowledge`);
    await expect(page.getByRole('heading', { name: m.knowledge.title, level: 1 })).toBeVisible();

    await uploadKnowledge(name, `First version (${lang}).`);
    await expect(rows(name).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');

    // Same name, other content: the dialog; Cancel changes nothing.
    await uploadKnowledge(name, `Second version (${lang}).`);
    const dialog = page.getByTestId('name-conflict');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: m.nameConflict.title })).toBeVisible();
    await expect(dialog).toContainText(name);
    await expectNoSeriousA11yViolations(page);
    await dialog.getByRole('button', { name: m.nameConflict.cancel }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(m.nameConflict.cancelled)).toBeVisible();
    await expect(rows(name)).toHaveCount(1);

    // Again, and Replace: one live document (the new one), the old one in the Trash.
    await uploadKnowledge(name, `Second version (${lang}).`);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: m.nameConflict.replace }).click();
    await expect(page.getByText(m.nameConflict.replaced)).toBeVisible();
    await expect(rows(name)).toHaveCount(1);
    await expect(rows(name).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
    await expect(page.getByTestId('documents-trash').locator('li', { hasText: name })).toHaveCount(1);
  });
}

test('US-061 TC-216 ENH-005 a chat attachment may use the name of a knowledge file', async () => {
  const name = 'ENH-005 chat notes.md';
  await page.goto('/en/knowledge');
  await uploadKnowledge(name, 'Stored first as knowledge.');
  await expect(rows(name).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('attach-input').setInputFiles({
    name,
    mimeType: 'text/markdown',
    buffer: Buffer.from('Attached later, other content.'),
  });
  await expect(page.getByTestId('attachments').getByTestId('file-status')).toHaveAttribute(
    'data-status',
    'ready',
  );
});
