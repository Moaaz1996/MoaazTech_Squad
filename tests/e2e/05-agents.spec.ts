import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * US-007, US-009, US-010, US-143 — TC-023, TC-028, TC-030, TC-031 (assignment), TC-032 (setting), TC-151 (baseline shown),
 * TC-422. Runs after 04-ai-connections, which saved the "Main" Anthropic chat connection. Choosing agents: 33-admin.
 */

test.describe.configure({ mode: 'serial' });

// One signed-in page for the whole file: the sign-in endpoint allows 10 attempts per minute per IP.
let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await (await signedInContext(browser)).newPage();
  await open('/en');
});
test.afterAll(async () => {
  await page.context().close();
});

/** Navigates and waits until the client components are interactive (hydrated). */
async function open(url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}

const BUILTIN_NAMES = [
  'Business Analyst',
  'Product Manager',
  'Legal & Compliance',
  'UX',
  'Finance',
  'HR',
  'Technical Lead',
  'Coordinator',
];

function card(slug: string) {
  return page.getByTestId('agent-list').locator(`li[data-slug="${slug}"]`);
}

test('US-007 TC-023 the 8 built-in agents are listed with names, roles and aliases', async () => {
  await page.getByRole('link', { name: en.nav.agents }).click();
  await expect(page).toHaveURL(/\/en\/agents$/);
  const list = page.getByTestId('agent-list');
  await expect(list.locator('h2')).toHaveText(BUILTIN_NAMES);
  await expect(card('business-analyst')).toContainText('@BA');
  await expect(card('finance')).toContainText('Finance advisor');
  // RULE-148: the Coordinator takes a place like the others.
  await expect(page.getByTestId('chosen-count')).toHaveText('8 of 100 agents chosen');
  // EC-051: the Coordinator has no disable button.
  await expect(card('coordinator').getByRole('button')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});

test('US-009 TC-028 disabling UX shows it as disabled; enabling it again works', async () => {
  await open('/en/agents');
  const ux = card('ux');
  await ux.getByRole('button', { name: 'Disable UX' }).click();
  await expect(ux).toContainText(en.agents.disabled);
  await expect(page.getByTestId('chosen-count')).toHaveText('8 of 100 agents chosen'); // it keeps its place
  await ux.getByRole('button', { name: 'Enable UX' }).click();
  await expect(ux).toContainText(en.agents.enabled);
  await expect(page.getByTestId('chosen-count')).toHaveText('8 of 100 agents chosen'); // it keeps its place
});

test('US-010 TC-031 a model from the connection’s list is assigned to Legal', async () => {
  await open('/en/agents');
  await card('legal')
    .getByRole('link', { name: /Settings/ })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Legal & Compliance');
  // TC-151: the protected baseline and the exact disclaimer are shown.
  await expect(page.getByTestId('disclaimer-text')).toHaveText(
    'This is information, not licensed legal advice.',
  );
  await expect(page.getByTestId('baseline-list')).toContainText(en.agents.baseline_untrusted_content);

  const connection = page.locator('#agent-model-connection');
  await connection.selectOption({ label: 'Main (primary)' });
  await expect(page.locator('#agent-model-model')).toBeEnabled();
  await page.locator('#agent-model-model').selectOption({ label: 'Smart Model 2' });
  await page.getByRole('button', { name: en.agents.saveDetails, exact: true }).click();
  await expect(page.getByRole('status')).toHaveText(en.agents.saved);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#agent-model-model')).toHaveValue('smart-model-2');
  await expectNoSeriousA11yViolations(page);
});

test('US-010 TC-032 RULE-053 the light model is chosen on the AI settings page', async () => {
  await open('/en/settings/ai');
  // DEF-019: a notice names what runs on the automatic default model while no light model is set.
  const notice = page.getByTestId('default-model-notice');
  await expect(notice).toContainText(en.agents.defaultModelNoticeLight);
  await page.locator('#light-model-connection').selectOption({ label: 'Main (primary)' });
  await page.locator('#light-model-model').selectOption({ label: 'Fast Model 1' });
  await page.getByRole('button', { name: en.agents.lightModelSave }).click();
  await expect(page.getByRole('status').filter({ hasText: en.agents.saved })).toBeVisible();
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#light-model-model')).toHaveValue('fast-model-1');
});

test('TC-422 EC-202 a customer has no way to add, edit or delete an agent; the page in Arabic', async () => {
  await open('/en/agents');
  await expect(page.getByTestId('agent-list').locator('li')).toHaveCount(8);
  expect((await page.goto('/en/agents/new'))!.status()).toBe(404);
  await open('/ar/agents');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('chosen-count')).toContainText('8');
  await card('hr').getByRole('link').click();
  await expect(page.getByRole('button', { name: ar.agents.saveDetails, exact: true })).toBeVisible();
  await expect(page.locator('textarea')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});
