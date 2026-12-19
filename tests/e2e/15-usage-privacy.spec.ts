import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import { confirmWithApp, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * Slice 9 against the fake stack: the usage dashboard with the cost meter, budget and price table (US-006,
 * US-049), the export of all data (US-055), the security activity log (US-057), the Trash for every item type
 * and the task assignee (DEV-59 b). Arabic pages are right-to-left. "Delete everything" runs last, in its own
 * project (99-delete-everything.spec.ts), because it empties the shared account.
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

test('US-049 TC-155 the dashboard shows answers, ratings and the AI cost of this month', async () => {
  await page.goto('/en/usage');
  await expect(page.getByRole('heading', { level: 1, name: en.usage.title })).toBeVisible();
  await expect(page.getByTestId('usage-spent')).toContainText('US$');
  // Earlier specs chatted with agents and rated answers: at least one agent row with answers.
  await expect(page.getByTestId('usage-agents').locator('tbody tr').first()).not.toContainText(
    en.usage.nothingYet,
  );
  await expect(page.getByTestId('usage-models')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('US-006 RULE-054 a monthly budget with hard stop and a model price are saved', async () => {
  await page.getByTestId('budget-unit').selectOption('usd');
  await page.getByTestId('budget-amount').fill('20');
  await page.getByTestId('budget-hardstop').check();
  await page.getByTestId('budget-save').click();
  await expect(page.getByRole('status').filter({ hasText: en.usage.budgetSaved })).toBeVisible();
  await expect(page.getByTestId('usage-budget')).toContainText('US$20.00');

  await page.getByTestId('price-add').click();
  const last = (await page.getByTestId('price-rows').getByRole('listitem').count()) - 1;
  await page.getByTestId(`price-model-${last}`).fill('fast-model-1');
  await page.getByTestId(`price-input-${last}`).fill('3');
  await page.getByTestId(`price-output-${last}`).fill('15');
  await page.getByTestId('prices-save').click();
  await expect(page.getByRole('status').filter({ hasText: en.usage.pricesSaved })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId(`price-model-${last}`)).toHaveValue('fast-model-1');
  await expect(page.getByTestId(`price-output-${last}`)).toHaveValue('15.00');
});

test('US-049 the usage page in Arabic is right-to-left', async () => {
  await page.goto('/ar/usage');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1, name: ar.usage.title })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('DEV-59 a task with an owner is shown on the task list and the Today page', async () => {
  await page.goto('/en/coordinator/tasks');
  await page.getByTestId('task-title').fill('Prepare the budget slides');
  await page.getByTestId('task-assignee').fill('Sara');
  await page.getByTestId('task-add').click();
  const item = page
    .getByTestId('task-list')
    .getByRole('listitem')
    .filter({ hasText: 'Prepare the budget slides' });
  await expect(item.getByTestId('task-assignee-label')).toHaveText('Owner: Sara');
  await item.getByTestId('task-assignee-edit').fill('Omar');
  await item.getByTestId('task-assignee-edit').press('Enter');
  await expect(item.getByTestId('task-assignee-label')).toHaveText('Owner: Omar');
});

test('RULE-064 the Trash lists every item type and restores a task', async () => {
  await page.goto('/en/coordinator/tasks');
  const item = page
    .getByTestId('task-list')
    .getByRole('listitem')
    .filter({ hasText: 'Prepare the budget slides' });
  await item.getByRole('button', { name: en.coordinator.delete }).click();
  await expect(item).toHaveCount(0);
  await page.goto('/en/trash');
  await expect(page.getByRole('heading', { level: 1, name: en.trash.title })).toBeVisible();
  const entry = page
    .getByTestId('trash-list')
    .getByRole('listitem')
    .filter({ hasText: 'Prepare the budget slides' });
  await expect(entry).toContainText(en.trash.type_task);
  await expectNoSeriousA11yViolations(page);
  await entry.getByRole('button', { name: en.trash.restore }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Prepare the budget slides' })).toBeVisible();
  await page.goto('/en/coordinator/tasks');
  await expect(page.getByTestId('task-list')).toContainText('Prepare the budget slides');
});

test('US-055 TC-169 TC-203 TC-204 an export needs password and code, then is downloaded as a ZIP; no key inside', async () => {
  await page.goto('/en/settings/privacy');
  await expect(page.getByRole('heading', { level: 1, name: en.privacyCentre.title })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  // CR-007 D-2 (TD-058): the export starts only after the password and authenticator code.
  await page.getByTestId('export-request').click();
  const reauth = page.getByTestId('export-reauth');
  await expect(reauth).toContainText(en.privacyCentre.exportReauthHelp);
  await expectNoSeriousA11yViolations(page);
  await reauth.getByLabel(en.privacyCentre.password).fill(E2E.ownerPassword);
  await confirmWithApp(reauth, page); // ENH-002: submits itself
  await expect(reauth).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: en.privacyCentre.exportRequested })).toBeVisible();
  await expect(page.getByTestId('export-status').first()).toHaveText(en.privacyCentre.exportStatus_ready, {
    timeout: 30_000,
  });
  const [request] = await Promise.all([
    // The fake storage path: R2 (/r2/) or Supabase Storage's S3 path (/storage/v1/s3/, CR-008).
    page.waitForRequest((r) => /\/(?:r2|storage\/v1\/s3)\//.test(r.url()) && r.url().includes('/exports/')),
    page.getByTestId('export-download').first().click(),
  ]);
  // CR-007 D-3 (TD-060): the link is valid 15 minutes.
  expect(new URL(request.url()).searchParams.get('X-Amz-Expires')).toBe('900');
  const zip = await page.request.get(request.url());
  expect(zip.ok()).toBe(true);
  const bytes = await zip.body();
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK');
  expect(bytes.toString('latin1')).not.toContain('sk-valid');
});

test('US-094 TC-307 TC-309 RULE-086 a pending export shows a hint, then Cancel after 3 minutes; cancelling frees "Request export"', async () => {
  // A stuck export (the job never finishes) that is 2 minutes 50 seconds old: seeded directly in the fake database.
  const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${E2E.dbPort}/postgres`, { max: 1 });
  try {
    await sql`delete from public.export_job where status in ('queued', 'building')`;
    await sql`insert into public.export_job (account_id, owner_user_id, status, created_at, updated_at)
      select a.id, m.user_id, 'building', now() - interval '170 seconds', now() - interval '170 seconds'
      from public.account a
      join public.membership m on m.account_id = a.id and m.role = 'owner' and m.state = 'active'
      limit 1`;
  } finally {
    await sql.end();
  }
  await page.goto('/en/settings/privacy');
  await expect(
    page.getByTestId('export-status').filter({ hasText: en.privacyCentre.exportStatus_building }),
  ).toBeVisible();
  await expect(page.getByTestId('export-request')).toBeDisabled(); // one export at a time
  // Before 3 minutes: the hint and no Cancel (EC-100).
  await expect(page.getByTestId('export-cancel-hint')).toHaveText(en.privacyCentre.exportCancelHint);
  await expect(page.getByTestId('export-cancel')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  // The button appears by itself once 3 minutes have passed (no reload).
  await expect(page.getByTestId('export-cancel')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId('export-cancel-hint')).toHaveCount(0);
  // A confirmation first; "Keep waiting" changes nothing.
  await page.getByTestId('export-cancel').click();
  await expect(page.getByTestId('export-cancel-confirm')).toContainText(
    en.privacyCentre.exportCancelQuestion,
  );
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('export-cancel-keep').click();
  await expect(page.getByTestId('export-cancel')).toBeVisible();
  await page.getByTestId('export-cancel').click();
  await page.getByTestId('export-cancel-yes').click();
  await expect(page.getByRole('status').filter({ hasText: en.privacyCentre.exportCancelled })).toBeVisible();
  await expect(
    page.getByTestId('export-status').filter({ hasText: en.privacyCentre.exportStatus_cancelled }),
  ).toBeVisible();
  await expect(page.getByTestId('export-request')).toBeEnabled(); // "Request export" is free at once
  await page.reload();
  await expect(
    page.getByTestId('export-status').filter({ hasText: en.privacyCentre.exportStatus_cancelled }),
  ).toBeVisible();
  await expect(page.getByTestId('export-cancel')).toHaveCount(0);
});

test('US-057 TC-174 the activity log lists sign-ins and the export with times', async () => {
  await page.goto('/en/settings/activity');
  await expect(page.getByRole('heading', { level: 1, name: en.activity.title })).toBeVisible();
  const log = page.getByTestId('activity-log');
  await expect(log).toContainText(en.activity.event_sign_in);
  await expect(log).toContainText(en.activity.event_export_requested);
  await expect(log).toContainText(en.activity.event_key_added);
  await expectNoSeriousA11yViolations(page);
  await page.goto('/ar/settings/activity');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('activity-log')).toContainText(ar.activity.event_sign_in);
});
