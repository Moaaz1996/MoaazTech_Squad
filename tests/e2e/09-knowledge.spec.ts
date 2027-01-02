import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { confirmInDialog, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * Slice 4 knowledge (US-019, US-020, US-022, US-023, US-025, US-046, US-048) and the CR-009 Knowledge page
 * (US-058, US-059, US-061) and in-chat knowledge question (US-062) against the fake stack: uploads go to a fake R2 with presigned URLs, web lookups to a
 * fake Tavily, replies come from the fake AI provider.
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

async function newThread(): Promise<void> {
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
}

async function send(text: string) {
  await page.getByTestId('composer').fill(text);
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
}

const lastReply = () => page.getByTestId('agent-message').last();

async function addKbItem(body: string) {
  const form = page.getByTestId('kb-body');
  if (!(await form.isVisible())) await page.getByTestId('kb-add-open').click();
  await form.fill(body);
  await page.getByRole('button', { name: en.kb.add, exact: true }).click();
}

/** API-052 from the page itself, with its account and headers. */
async function createItem(body: Record<string, unknown>): Promise<number> {
  await page.waitForLoadState('networkidle');
  return page.evaluate(async (data) => {
    const res = await fetch('/api/v1/kb/items', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-account-id': document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
        'x-requested-with': 'msq',
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify(data),
    });
    return res.status;
  }, body);
}

test('US-058 TC-213 one Knowledge menu item, its tabs, one upload action; old links redirect', async () => {
  await page.goto('/en');
  const nav = page.getByRole('navigation', { name: en.nav.label });
  await expect(nav.getByRole('link', { name: en.nav.knowledge, exact: true })).toHaveCount(1);
  await expect(nav.getByRole('link', { name: 'Documents', exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: en.nav.knowledge, exact: true }).click();
  await expect(page).toHaveURL(/\/en\/knowledge$/);
  await expect(page.getByRole('heading', { name: en.knowledge.title, level: 1 })).toBeVisible();
  const tabs = page.getByRole('navigation', { name: en.knowledge.tabsLabel });
  for (const name of [
    en.knowledge.tabFiles,
    en.knowledge.tabItems,
    en.knowledge.tabSuggestions,
    en.knowledge.tabMemory,
    en.knowledge.tabTrash,
  ]) {
    await expect(tabs.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(tabs.getByRole('link', { name: en.knowledge.tabFiles })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByTestId('upload-knowledge')).toHaveCount(1);
  await expect(page.getByText('Upload only')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  await page.goto('/en/documents');
  await expect(page).toHaveURL(/\/en\/knowledge$/);
  await page.goto('/en/kb');
  await expect(page).toHaveURL(/\/en\/knowledge\/items$/);
});

test('US-022 US-025 TC-078 TC-079 add an item; a conflicting one stores nothing until the owner chooses', async () => {
  await page.goto('/en/knowledge/items');
  await expect(page.getByRole('heading', { name: en.knowledge.title, level: 1 })).toBeVisible();
  await addKbItem('VAT in KSA is 15%');
  await expect(page.getByText(en.kb.added)).toBeVisible();
  await expect(page.getByTestId('kb-items')).toContainText('VAT in KSA is 15%');
  await expectNoSeriousA11yViolations(page);

  await addKbItem('VAT in KSA is 5%');
  const dialog = page.getByTestId('kb-conflict');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(en.kb.flag_conflict);
  await expect(dialog).toContainText('VAT in KSA is 15%');
  await dialog.getByRole('button', { name: en.kb.discard }).click();
  await expect(page.getByText(en.kb.discarded)).toBeVisible();
  await expect(page.getByTestId('kb-items').locator('li', { hasText: 'VAT in KSA' })).toHaveCount(1);
});

test('US-023 TC-074 the answer lists the KB item under "Sources used"', async () => {
  await newThread();
  await send('@Finance what is the VAT rate in KSA?');
  await expect(lastReply()).toHaveAttribute('data-status', 'complete');
  const sources = lastReply().getByTestId('sources');
  await expect(sources).toContainText(en.chat.sourcesUsed);
  await expect(sources).toContainText(en.chat.sourceKb);
  await expect(sources).toContainText('VAT in KSA is 15%');
});

test('US-062 TC-233 a contradiction in chat is asked under the reply; Keep old answers it and stores nothing', async () => {
  await newThread();
  await send('@Finance VAT in KSA is 5%. Please keep that in mind.');
  await expect(lastReply()).toHaveAttribute('data-status', 'complete');
  const card = lastReply().getByTestId('knowledge-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText(en.chat.knowledgeTitle);
  const line = card.getByTestId('knowledge-question').filter({ hasText: 'VAT in KSA is 15%' });
  await expect(line).toHaveAttribute('data-status', 'pending');
  await expect(line).toContainText('VAT in KSA is 5%.');
  await expectNoSeriousA11yViolations(page);
  await line.getByRole('button', { name: en.chat.keepOld, exact: true }).click();
  await expect(line).toHaveAttribute('data-status', 'rejected');
  await expect(line.getByTestId('knowledge-state')).toHaveText(
    en.chat.knowledgeChoice.replace('{choice}', en.chat.keepOld),
  );
  await expect(line.getByRole('button')).toHaveCount(0);
  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-items').locator('li', { hasText: 'VAT in KSA' })).toHaveCount(1);
});

test('US-062 TC-235 TD-068 a chat question on the Suggestions tab quotes the existing item next to the statement', async () => {
  await newThread();
  await send('@Finance VAT in KSA is 5%.');
  await expect(lastReply()).toHaveAttribute('data-status', 'complete');
  await expect(lastReply().getByTestId('knowledge-card')).toBeVisible();
  await page.goto('/en/knowledge/suggestions');
  const row = page.getByTestId('proposals').locator('li', { hasText: 'VAT in KSA is 5%.' });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('question-existing')).toHaveText(
    en.kb.questionExisting.replace('{existing}', 'VAT in KSA is 15%'),
  );
  await expect(row.getByTestId('question-new')).toHaveText(
    en.kb.questionYouSaid.replace('{new}', 'VAT in KSA is 5%.'),
  );
  await expectNoSeriousA11yViolations(page);
  await row.getByRole('button', { name: en.kb.keepOld, exact: true }).click();
  await expect(page.getByText(en.kb.proposalRejected)).toBeVisible();
  await expect(row).toHaveCount(0);
});

test('US-020 TC-064 a web-based answer shows the source with link and access date', async () => {
  await newThread();
  await send('@Legal [[web]] latest SAMA circular on outsourcing');
  await expect(lastReply()).toHaveAttribute('data-status', 'complete');
  await expect(lastReply()).toContainText('[W1]');
  const link = lastReply().getByTestId('sources').getByRole('link', { name: 'SAMA Rules on Outsourcing' });
  await expect(link).toHaveAttribute('href', 'https://www.sama.gov.sa/en-US/RulesInstructions/outsourcing');
  await expect(lastReply().getByTestId('sources')).toContainText('accessed');
});

test('US-019 TC-058 a file attached in the composer is uploaded, checked and used in the answer', async () => {
  await newThread();
  await page.getByTestId('attach-input').setInputFiles({
    name: 'contract.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('The supplier shall deliver monthly reports. Late delivery costs 2% per day.'),
  });
  const attachments = page.getByTestId('attachments');
  await expect(attachments.getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
  await send('@Legal summarise the obligations');
  await expect(page.getByTestId('attached-count').last()).toHaveText('1 file attached');
  await expect(lastReply()).toHaveAttribute('data-status', 'complete');
  const sources = lastReply().getByTestId('sources');
  await expect(sources).toContainText(en.chat.sourceDocument);
  await expect(sources).toContainText('contract.txt');
  await expect(page.getByTestId('attachments')).toHaveCount(0);
  // US-061 TC-215 (RULE-074): a chat attachment is not a knowledge file.
  await page.goto('/en/knowledge');
  await expect(page.getByTestId('documents')).not.toContainText('contract.txt');
});

test('US-019 TC-187 TC-059 an image without a vision model is "no text extracted"; wrong types are refused', async () => {
  await newThread();
  await page.getByTestId('attach-input').setInputFiles([
    {
      name: 'screenshot.png',
      mimeType: 'image/png',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
    },
    { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
  ]);
  const statuses = page.getByTestId('attachments').getByTestId('file-status');
  await expect(statuses.first()).toHaveAttribute('data-status', 'no_text');
  await expect(statuses.first()).toContainText(en.files.noText_MODEL_CANNOT_READ_IMAGES);
  await expect(statuses.last()).toHaveAttribute('data-status', 'rejected');
  await expect(statuses.last()).toContainText(en.files.reject_FILE_TYPE_NOT_ALLOWED);
});

test('US-048 TC-152 TC-153 rate Good, then a correction becomes a proposal that takes effect once accepted', async () => {
  await newThread();
  await send('@Finance what is the zakat rate?');
  await expect(lastReply()).toHaveAttribute('data-status', 'complete');
  const rating = lastReply().getByTestId('rating');
  await rating.getByRole('button', { name: en.chat.rateGood }).click();
  await expect(rating.getByRole('status')).toHaveText(en.chat.ratedGood);
  await expect(rating.getByRole('button', { name: en.chat.rateGood })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await rating.getByRole('button', { name: en.chat.rateNeedsCorrection }).click();
  await page.getByTestId('correction-text').fill('Zakat on business assets is 2.5% per lunar year');
  await page.getByRole('button', { name: en.chat.correctionSubmit }).click();
  await expect(rating.getByRole('status')).toContainText(en.chat.correctionSaved);

  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-items')).not.toContainText('Zakat on business assets');
  await page.goto('/en/knowledge/suggestions');
  const proposals = page.getByTestId('proposals');
  await expect(proposals).toContainText('Zakat on business assets is 2.5% per lunar year');
  await proposals.getByRole('button', { name: en.kb.accept }).first().click();
  await expect(page.getByText(en.kb.proposalAccepted)).toBeVisible();
  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-items')).toContainText('Zakat on business assets is 2.5% per lunar year');
});

test('US-046 TC-147 US-059 TC-220 a knowledge file for HR only becomes HR items by itself; the file goes to the Trash and comes back', async () => {
  await page.goto('/en/knowledge');
  await page.getByRole('radio', { name: en.access.chosenAgents }).check();
  await page.getByRole('checkbox', { name: 'HR' }).check();
  await page.getByTestId('upload-knowledge').setInputFiles({
    name: 'HR policy.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Annual leave for employees is thirty working days.'),
  });
  await expect(page.getByText(en.knowledgeFiles.addStarted)).toBeVisible();
  const file = page.getByTestId('documents').locator('li', { hasText: 'HR policy.txt' });
  await expect(file.getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
  await expect(file.getByTestId('file-access')).toContainText('HR');
  await page.reload();
  await expect(file.getByTestId('file-items')).toContainText('1 knowledge item');
  await expectNoSeriousA11yViolations(page);

  await page.goto('/en/knowledge/items');
  const item = page.getByTestId('kb-items').locator('li', { hasText: 'Annual leave for employees' });
  await expect(item).toContainText('HR');
  await expect(item.getByTestId('item-file')).toContainText('HR policy.txt');

  // US-058 TC-232: deleting the file keeps its knowledge.
  await page.goto('/en/knowledge');
  await file.getByRole('button', { name: en.knowledgeFiles.delete }).click();
  await confirmInDialog(page, en.knowledgeFiles.delete);
  await expect(page.getByTestId('documents')).not.toContainText('HR policy.txt');
  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-items')).toContainText('Annual leave for employees');
  // US-187 TC-598 RULE-196: the tab Trash has only files and items of the knowledge.
  await page.getByTestId('tab-trash').click();
  await expect(page).toHaveURL(/\/en\/knowledge\/trash$/);
  const trashed = page.getByTestId('trash-list').locator('li', { hasText: 'HR policy.txt' });
  await expectNoSeriousA11yViolations(page);
  await trashed.getByRole('button', { name: en.trash.restore }).click();
  await expect(trashed).toHaveCount(0);
  await page.goto('/en/knowledge');
  await expect(page.getByTestId('documents')).toContainText('HR policy.txt');
});

test('US-059 TC-221 changing the agents of a file changes its items', async () => {
  await page.goto('/en/knowledge');
  const file = page.getByTestId('documents').locator('li', { hasText: 'HR policy.txt' });
  await file.getByTestId('change-access').click();
  const picker = file.getByTestId('file-access-picker');
  await picker.getByRole('checkbox', { name: 'Legal' }).check();
  await file.getByTestId('save-access').click();
  await expect(page.getByText('Agents changed for 1 item.')).toBeVisible();
  await expect(file.getByTestId('file-access')).toContainText('Legal');
  await page.goto('/en/knowledge/items');
  await expect(
    page.getByTestId('kb-items').locator('li', { hasText: 'Annual leave for employees' }),
  ).toContainText('Legal');
});

test('DEF-029 US-046 "Add to knowledge" is disabled while its request is in flight: a double click sends one request', async () => {
  // A file with no knowledge items shows "Not added to knowledge yet" and the button (API-056).
  await page.goto('/en/knowledge/items');
  await page
    .getByTestId('kb-items')
    .locator('li', { hasText: 'Annual leave for employees' })
    .getByRole('button', { name: en.kb.delete })
    .click();
  await confirmInDialog(page, en.kb.delete);
  await expect(page.getByTestId('kb-items')).not.toContainText('Annual leave for employees');
  await page.goto('/en/knowledge');
  let requests = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/v1/kb/items/from-document', async (route) => {
    requests += 1;
    await gate;
    await route.continue();
  });
  const file = page.getByTestId('documents').locator('li', { hasText: 'HR policy.txt' });
  await expect(file).toContainText(en.knowledgeFiles.notAddedYet);
  const button = file.getByRole('button', { name: en.knowledgeFiles.addToKnowledge });
  await button.dblclick();
  await expect(button).toBeDisabled();
  release();
  await expect(page.getByText(en.knowledgeFiles.addStarted)).toBeVisible();
  await expect(button).toBeEnabled();
  expect(requests).toBe(1);
  await page.unroute('**/api/v1/kb/items/from-document');
});

test('US-022 TC-073 a deleted KB item goes to the Trash and can be restored', async () => {
  await page.goto('/en/knowledge/items');
  const item = page.getByTestId('kb-items').locator('li', { hasText: 'VAT in KSA is 15%' });
  await item.getByRole('button', { name: en.kb.delete }).click();
  await confirmInDialog(page, en.kb.delete);
  await expect(page.getByTestId('kb-items')).not.toContainText('VAT in KSA is 15%');
  await page.goto('/en/knowledge/trash');
  await page
    .getByTestId('trash-list')
    .locator('li', { hasText: 'VAT in KSA is 15%' })
    .getByRole('button', { name: en.trash.restore })
    .click();
  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-items')).toContainText('VAT in KSA is 15%');
});

test('US-187 TC-599 items are closed cards with their agents; the filters by file and agent stay in the address', async () => {
  expect(
    await createItem({
      title: 'Opening hours TC-599',
      body: '## Week\n- Sunday to Thursday\n- **Nine** to five',
      scope: 'shared',
    }),
  ).toBe(201);
  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-body')).toBeHidden();
  const item = page.getByTestId('kb-items').locator('li', { hasText: 'Opening hours TC-599' });
  await expect(item.getByTestId('item-agents')).toBeVisible();
  const open = item.getByTestId('item-open');
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await expect(item.getByTestId('item-text')).toHaveCount(0);
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(item.getByTestId('item-text')).toContainText('Sunday to Thursday');
  await expect(item.getByTestId('item-text').getByRole('listitem')).toHaveCount(2);
  await expectNoSeriousA11yViolations(page);

  // From the number of items of a file to those items.
  await page.goto('/en/knowledge');
  await page
    .getByTestId('documents')
    .locator('li', { hasText: 'HR policy.txt' })
    .getByTestId('file-items')
    .getByRole('link')
    .click();
  await expect(page).toHaveURL(/\/en\/knowledge\/items\?file=[0-9a-f-]{36}$/);
  await expect(page.getByTestId('kb-items').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('list-total')).toHaveText('1 item');
  await page.reload();
  await expect(page.getByTestId('filter-file').locator('option:checked')).toHaveText('HR policy.txt');
  await page.getByRole('button', { name: en.ui.clearFilters }).click();
  await page.getByTestId('filter-agent').selectOption('shared');
  await expect(page).toHaveURL(/agent=shared/);
  await expect(item).toHaveCount(1);
  await expect(page.getByTestId('kb-items')).not.toContainText('Annual leave for employees');
});

test('US-188 TC-600 the number of rows is chosen, remembered, and keeps the place', async () => {
  for (let i = 1; i <= 12; i += 1) {
    expect(
      await createItem({
        body: `Shelf number ${i} holds box ${i * 7}`,
        scope: 'shared',
        resolution: { action: 'keep_both' },
      }),
    ).toBe(201);
  }
  await page.goto('/en/knowledge/items');
  const list = page.getByTestId('kb-items').locator(':scope > li');
  const rows = page.getByTestId('rows-per-page');
  await expect(rows).toHaveValue('20');
  await rows.selectOption('10');
  await expect(list).toHaveCount(10);
  await page.getByTestId('pagination').getByRole('button', { name: 'Page 2', exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await page.reload();
  await expect(rows).toHaveValue('10');
  await expect(
    page.getByTestId('pagination').getByRole('button', { name: 'Page 2', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await expectNoSeriousA11yViolations(page);
  await rows.selectOption('100');
  await expect(page.getByTestId('pagination').getByRole('button')).toHaveCount(0);
  await expect(page.getByTestId('kb-items')).toContainText('Shelf number 1 holds');
  await rows.selectOption('20');
});

test('US-050 US-058 the Knowledge page and its tabs in Arabic (RTL)', async () => {
  for (const [path, tab] of [
    ['/ar/knowledge', ar.knowledge.tabFiles],
    ['/ar/knowledge/items', ar.knowledge.tabItems],
    ['/ar/knowledge/suggestions', ar.knowledge.tabSuggestions],
    ['/ar/knowledge/trash', ar.knowledge.tabTrash],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: ar.knowledge.title, level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: tab, exact: true })).toHaveAttribute('aria-current', 'page');
    await expectNoSeriousA11yViolations(page);
  }
});
