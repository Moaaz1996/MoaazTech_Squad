import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * ENH-005 (owner decision 2026-12-04): one live document per file name. A second upload with the name asks
 * "Replace or Cancel?"; Cancel keeps the existing document, Replace leaves one live document (the new one)
 * and puts the old one in the Trash. In English and Arabic.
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

async function uploadOnly(name: string, text: string): Promise<void> {
  await page.getByTestId('upload-only').setInputFiles({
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
    await page.goto(`/${lang}/documents`);
    await expect(page.getByRole('heading', { name: m.documents.title, level: 1 })).toBeVisible();

    await uploadOnly(name, `First version (${lang}).`);
    await expect(rows(name).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');

    // Same name, other content: the dialog; Cancel changes nothing.
    await uploadOnly(name, `Second version (${lang}).`);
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
    await uploadOnly(name, `Second version (${lang}).`);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: m.nameConflict.replace }).click();
    await expect(page.getByText(m.nameConflict.replaced)).toBeVisible();
    await expect(rows(name)).toHaveCount(1);
    await expect(rows(name).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
    await expect(page.getByTestId('documents-trash').locator('li', { hasText: name })).toHaveCount(1);
  });
}

test('ENH-005 the chat composer has no dialog: a taken file name is refused with a message', async () => {
  const name = 'ENH-005 chat notes.md';
  await page.goto('/en/documents');
  await uploadOnly(name, 'Stored first.');
  await expect(rows(name).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('attach-input').setInputFiles({
    name,
    mimeType: 'text/markdown',
    buffer: Buffer.from('Attached later, other content.'),
  });
  const status = page.getByTestId('attachments').getByTestId('file-status');
  await expect(status).toHaveAttribute('data-status', 'rejected');
  await expect(status).toContainText(en.files.reject_DOCUMENT_NAME_EXISTS);
});
