import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { confirmInDialog, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * Slice 7 against the fake stack: the daily report on request with the light model's summary and numbered
 * proposals to accept after editing or reject all (US-026, US-027), report settings (FR-027), tracking tasks
 * with next runs and a real run on a signed tick with fake search and fake models (US-028..US-031), and a
 * tracking task created from chat through the confirmation card (PQ-3). Arabic pages are right-to-left.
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

test('US-026 TC-085 "Send today\'s report now": the report arrives with summaries and numbered proposals', async () => {
  await page.goto('/en/reports');
  await expect(page.getByRole('heading', { level: 1, name: en.reports.title })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('report-send-now').click();
  await expect(page.getByRole('status').filter({ hasText: en.reports.sendNowStarted })).toBeVisible();
  const first = page.getByTestId('report-entry').getByRole('button').first();
  await expect(first).toContainText(en.reports.kind_on_demand, { timeout: 20_000 });
  await expect(first).toContainText('3 suggestions wait');
  await first.click();
  const content = page.getByTestId('report-content');
  await expect(content).toContainText('Report on request');
  await expect(content).toContainText('E2E summary of the first conversation');
  await expect(content).toContainText('1. E2E proposal one');
  await expect(page.getByTestId('report-proposals').getByRole('listitem')).toHaveCount(3);
  await expectNoSeriousA11yViolations(page);
});

test('US-027 TC-086 accept proposal 2 after editing its text and scope', async () => {
  const p2 = page.getByTestId('proposal-2');
  await p2.getByRole('button', { name: en.reports.edit }).click();
  await p2.getByLabel(en.reports.textLabel).fill('The office opens at 8:30');
  await p2.getByLabel(en.reports.scopeAgents).check();
  await p2.getByLabel('Legal & Compliance').check();
  await p2.getByRole('button', { name: en.reports.acceptEdited }).click();
  await expect(page.getByRole('status').filter({ hasText: en.reports.acceptedMsg })).toBeVisible();
  await expect(page.getByTestId('proposal-2')).toContainText(en.reports.pstatus_accepted);
  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-items')).toContainText('The office opens at 8:30');
});

test('US-027 TC-087 reject all: the other proposals are rejected and nothing else is stored', async () => {
  await page.goto('/en/reports');
  await page.getByTestId('report-entry').getByRole('button').first().click();
  await expect(page.getByTestId('report-proposals').getByRole('listitem')).toHaveCount(3);
  await page.getByTestId('reject-all').click();
  await expect(page.getByTestId('proposal-1')).toContainText(en.reports.pstatus_rejected);
  await expect(page.getByTestId('proposal-3')).toContainText(en.reports.pstatus_rejected);
  await expect(page.getByTestId('proposal-2')).toContainText(en.reports.pstatus_accepted);
  await page.goto('/en/knowledge/items');
  await expect(page.getByTestId('kb-items')).not.toContainText('E2E proposal one');
});

test('US-026 FR-027 report settings: time and e-mail channel are saved', async () => {
  await page.goto('/en/reports');
  await page
    .getByRole('navigation', { name: en.reportTabs.label })
    .getByRole('link', { name: en.reportTabs.settings, exact: true })
    .click();
  await expect(page).toHaveURL(/\/en\/reports\/settings$/);
  await expectNoSeriousA11yViolations(page);
  const form = page.getByTestId('report-settings');
  await form.getByLabel(en.reports.time, { exact: true }).fill('20:30');
  await form.getByLabel(en.reports.email).check();
  await form.getByRole('button', { name: en.reports.saveSettings }).click();
  await expect(form.getByRole('status')).toHaveText(en.reports.saved);
  await page.reload();
  await expect(page.getByTestId('report-settings').getByLabel(en.reports.time, { exact: true })).toHaveValue(
    '20:30',
  );
});

test('US-186 TC-596 TC-597 a report as a PDF; to the Trash with Undo; an old link says that it was deleted', async () => {
  await page.goto('/en/reports');
  const entries = page.getByTestId('report-entry');
  await entries.first().getByRole('button').click();
  await expect(page).toHaveURL(/report=[0-9a-f-]{36}/);
  const id = new URL(page.url()).searchParams.get('report')!;
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('report-export').click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^daily-report-\d{4}-\d\d-\d\d\.pdf$/);

  const before = await entries.count();
  await entries.first().getByRole('checkbox').check();
  await page
    .getByTestId('report-selection')
    .getByRole('button', { name: en.reports.deleteSelected.replace('{count}', '1') })
    .click();
  await expect(entries).toHaveCount(before - 1);
  await page.getByRole('button', { name: en.ui.undo, exact: true }).click();
  await expect(entries).toHaveCount(before);

  await entries.first().getByRole('button').click();
  await page.getByTestId('report-delete').click();
  await expect(entries).toHaveCount(before - 1);
  await page.goto(`/en/reports/${id}`);
  await expect(page.getByTestId('report-gone')).toContainText(en.reports.gone);
  await expectNoSeriousA11yViolations(page);
  await page.goto('/en/trash');
  const trashed = page.getByTestId('trash-list').locator('li', { hasText: en.trash.type_report });
  await trashed.getByRole('button', { name: en.trash.restore }).click();
  await expect(trashed).toHaveCount(0);
  await page.goto(`/en/reports/${id}`);
  await expect(page.getByTestId('report-content')).toContainText('E2E summary of the first conversation');
});

test('US-186 TC-595 on a phone the list and the report are one after the other', async () => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/ar/reports');
  await expect(page.getByTestId('report-content')).toBeHidden();
  await page.getByTestId('report-entry').getByRole('button').first().click();
  await expect(page.getByTestId('report-content')).toBeVisible();
  await expect(page.getByTestId('report-list')).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: ar.reports.backToList }).click();
  await expect(page.getByTestId('report-list')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('US-028 TC-091 a weekly task for Legal every Sunday at 08:00 shows its next run in the owner zone', async () => {
  await page.goto('/en/scheduled-tasks');
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('tracking-agent').selectOption({ label: 'Legal & Compliance' });
  await page.getByTestId('tracking-topic').fill('SAMA circulars');
  await page.getByTestId('tracking-frequency').selectOption('weekly');
  await page.getByLabel(en.tracking.day_0).check();
  await page.getByTestId('tracking-time').fill('08:00');
  await page.getByTestId('tracking-create').click();
  await expect(page.getByRole('status')).toContainText('Task created. Next run: Sun');
  const item = page.getByTestId('tracking-item').filter({ hasText: 'SAMA circulars' });
  await expect(item).toContainText('Sunday at 08:00');
  await expect(item).toContainText(/Next run: Sun.* 08:00/u);
  // RULE-026: day 29 cannot be chosen for a monthly task.
  await page.getByTestId('tracking-frequency').selectOption('monthly');
  await page.getByTestId('tracking-topic').fill('Bank fees');
  await page.getByTestId('tracking-month-day').fill('29');
  await expect(page.getByTestId('tracking-create')).toBeDisabled();
  await page.getByTestId('tracking-month-day').fill('28');
  await expect(page.getByTestId('tracking-create')).toBeEnabled();
});

test('US-029 a task due in a minute runs on the tick and reports its new item with the source', async () => {
  test.setTimeout(150_000);
  await page.goto('/en/scheduled-tasks');
  // Two minutes from now in Asia/Riyadh (the owner zone in the fake stack).
  const due = new Date(Date.now() + 2 * 60_000);
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(due);
  await page.getByTestId('tracking-agent').selectOption({ label: 'Legal & Compliance' });
  await page.getByTestId('tracking-topic').fill('SAMA outsourcing');
  await page.getByTestId('tracking-frequency').selectOption('daily');
  await page.getByTestId('tracking-time').fill(local);
  await page.getByTestId('tracking-create').click();
  await expect(page.getByRole('status')).toContainText('Task created.');
  await expect
    .poll(
      async () => {
        await page.goto('/en/notifications');
        return page.getByTestId('notification').filter({ hasText: 'Tracking: SAMA outsourcing' }).count();
      },
      { timeout: 140_000, intervals: [5_000] },
    )
    .toBe(1);
  const note = page.getByTestId('notification').filter({ hasText: 'Tracking: SAMA outsourcing' });
  await expect(note).toContainText('https://www.sama.gov.sa/en-US/RulesInstructions/outsourcing');
  await expect(note).toContainText('This is information, not licensed legal advice.');
  await page.goto('/en/scheduled-tasks');
  const item = page.getByTestId('tracking-item').filter({ hasText: 'SAMA outsourcing' });
  await item.getByRole('button', { name: en.tracking.history }).click();
  await expect(item.getByTestId('tracking-runs')).toContainText('Done · attempt 1 of 4 · 1 new items');
  // Pause and delete.
  await item.getByRole('button', { name: en.tracking.pause }).click();
  await expect(item).toContainText(en.tracking.pausedBy_owner);
  await item.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(page, en.tracking.delete);
  await expect(page.getByTestId('tracking-item').filter({ hasText: 'SAMA outsourcing' })).toHaveCount(0);
});

test('US-028 TC-092 PQ-3 "@Legal track CMA announcements every day at 7am" in chat: card, then Create', async () => {
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await page.getByTestId('composer').fill('@Legal track CMA announcements every day at 7am');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  const card = page.getByTestId('tracking-confirm');
  await expect(card).toBeVisible();
  await expect(card.getByTestId('tracking-topic')).toHaveValue('CMA announcements');
  await expect(card.getByTestId('tracking-time')).toHaveValue('07:00');
  await expect(card.getByTestId('tracking-frequency')).toHaveValue('daily');
  await expect(card.getByTestId('tracking-agent')).not.toHaveValue('');
  await expectNoSeriousA11yViolations(page);
  await card.getByTestId('tracking-save').click();
  await expect(page.getByRole('status')).toHaveText(en.tracking.saved);
  await expect(page.getByTestId('agent-message')).toHaveCount(0);
  await page.goto('/en/scheduled-tasks');
  await expect(page.getByTestId('tracking-item').filter({ hasText: 'CMA announcements' })).toContainText(
    'Every day at 07:00',
  );
});

test('US-050 the report and tracking pages in Arabic are right-to-left', async () => {
  await page.goto('/ar/reports');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1, name: ar.reports.title })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.goto('/ar/scheduled-tasks');
  await expect(page.getByRole('heading', { level: 1, name: ar.tracking.title })).toBeVisible();
  await expect(page.getByTestId('tracking-item').first()).toContainText('الساعة');
  await expectNoSeriousA11yViolations(page);
});
