import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { upstreamOrigin } from './support/config';
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * US-007, US-008, US-009, US-010, US-047 — TC-023, TC-025, TC-026, TC-028, TC-030, TC-031 (assignment),
 * TC-032 (setting), TC-149, TC-151 (baseline shown). Runs after 04-ai-connections, which saved the "Main"
 * Anthropic chat connection.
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
  await expect(page.getByTestId('enabled-count')).toHaveText('8 of 100 agents enabled');
  // EC-051: the Coordinator has no disable button.
  await expect(card('coordinator').getByRole('button')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});

test('US-008 TC-026 EC-050 a duplicate alias is refused and Business Analyst is named', async () => {
  await open('/en/agents/new');
  await page.locator('#nameEn').fill('Marketing');
  await page.locator('#nameAr').fill('التسويق');
  await page.locator('#roleEn').fill('Marketing lead: campaigns and positioning.');
  await page.locator('#roleAr').fill('قائد التسويق: الحملات والتموضع.');
  await page.locator('#aliases').fill('@Marketing @ba');
  await page.locator('#instructions').fill('Plan campaigns and measure them.');
  await page.getByRole('button', { name: en.agents.create }).click();
  const alert = page.getByRole('alert').filter({ hasText: en.errors.AGENT_NAME_TAKEN });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('Business Analyst');
  await expectNoSeriousA11yViolations(page);

  // TC-025: with a unique alias the agent is created and listed straight away.
  await page.locator('#aliases').fill('@Marketing @Mkt');
  await page.getByRole('button', { name: en.agents.create }).click();
  await expect(page.getByRole('status')).toHaveText(en.agents.created);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Marketing');
  await page.getByRole('link', { name: en.agents.backToList }).click();
  await expect(card('marketing')).toContainText('@Mkt');
  await expect(page.getByTestId('enabled-count')).toHaveText('9 of 100 agents enabled');
});

test('US-009 TC-028 disabling UX shows it as disabled; enabling it again works', async () => {
  await open('/en/agents');
  const ux = card('ux');
  await ux.getByRole('button', { name: 'Disable UX' }).click();
  await expect(ux).toContainText(en.agents.disabled);
  await expect(page.getByTestId('enabled-count')).toHaveText('8 of 100 agents enabled');
  await ux.getByRole('button', { name: 'Enable UX' }).click();
  await expect(ux).toContainText(en.agents.enabled);
  await expect(page.getByTestId('enabled-count')).toHaveText('9 of 100 agents enabled');
});

test('US-010 TC-031 a model from the connection’s list is assigned to Legal', async () => {
  await open('/en/agents');
  await card('legal').getByRole('link', { name: /Edit/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Legal & Compliance');
  // TC-151: the protected baseline and the exact disclaimer are shown and are not in the editable text.
  await expect(page.getByTestId('disclaimer-text')).toHaveText(
    'This is information, not licensed legal advice.',
  );
  await expect(page.getByTestId('baseline-list')).toContainText(en.agents.baseline_untrusted_content);
  await expect(page.locator('#instruction-text')).not.toHaveValue(/not licensed/);
  // EC-051: built-ins have no delete button.
  await expect(page.getByRole('button', { name: en.agents.delete })).toHaveCount(0);

  const connection = page.locator('#agent-model-connection');
  await connection.selectOption({ label: 'Main (primary)' });
  await expect(page.locator('#agent-model-model')).toBeEnabled();
  await page.locator('#agent-model-model').selectOption({ label: 'Smart Model 2' });
  await page.getByRole('button', { name: en.agents.saveDetails }).click();
  await expect(page.getByRole('status')).toHaveText(en.agents.saved);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#agent-model-model')).toHaveValue('smart-model-2');
  await expectNoSeriousA11yViolations(page);
});

test('US-047 TC-149 save new instructions, see the differences and restore version 1', async () => {
  await open('/en/agents');
  await card('product-manager').getByRole('link', { name: /Edit/ }).click();
  await expect(page.getByTestId('current-version')).toHaveText('Current version: 1');
  const original = await page.locator('#instruction-text').inputValue();
  await page.locator('#instruction-text').fill('Focus on B2B SaaS metrics.');
  await expect(page.locator('#instruction-count')).toHaveText('26 / 8000 characters');
  await page.getByRole('button', { name: en.agents.saveInstructions }).click();
  await expect(page.getByRole('status')).toHaveText('Saved as version 2.');
  await expect(page.getByTestId('current-version')).toHaveText('Current version: 2');

  // TC-150 (UI): over 8,000 characters cannot be saved.
  await page.locator('#instruction-text').fill('x'.repeat(8001));
  await expect(page.locator('#instruction-count')).toHaveText(en.agents.tooLong.replace('{max}', '8000'));
  await expect(page.getByRole('button', { name: en.agents.saveInstructions })).toBeDisabled();

  await page.getByRole('link', { name: en.agents.history }).click();
  await expect(page.getByTestId('version-list').locator('li')).toHaveCount(2);
  // Version 1 is selected by default and compared with the current text.
  await expect(page.getByTestId('version-text')).toHaveText(original);
  await expect(page.getByTestId('version-diff')).toContainText('Focus on B2B SaaS metrics.');
  await expectNoSeriousA11yViolations(page);
  await page.getByRole('button', { name: en.agents.restore }).click();
  await expect(page.getByRole('status')).toHaveText('Restored as version 3.');
  await expect(page.getByTestId('version-list').locator('li')).toHaveCount(3);
  await page.getByRole('link', { name: en.agents.back }).click();
  await expect(page.getByTestId('current-version')).toHaveText('Current version: 3');
  await expect(page.locator('#instruction-text')).toHaveValue(original);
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

/**
 * CR-012 (ADR-021): a custom agent's delete is sent when the Undo toast closes; closing it sends the delete now and
 * waits for the answer.
 */
async function sendPendingDelete(messages: typeof en = en): Promise<void> {
  const sent = page.waitForResponse(
    (r) => r.request().method() === 'DELETE' && /\/api\/v1\/agents\//.test(r.url()),
  );
  await page.getByTestId('toast').getByRole('button', { name: messages.ui.dismiss }).click();
  expect((await sent).status()).toBe(204);
}

test('US-009 API-030 a custom agent can be deleted after confirmation', async () => {
  await open('/en/agents');
  await card('marketing').getByRole('link', { name: /Edit/ }).click();
  await page.getByRole('button', { name: en.agents.delete }).click();
  await expect(page.getByText('Delete Marketing?')).toBeVisible();
  // No private knowledge items: no question, just the confirmation.
  await expect(page.getByTestId('delete-kb-choice')).toHaveCount(0);
  await page.getByRole('button', { name: en.agents.delete }).click();
  await expect(page).toHaveURL(/\/en\/agents$/);
  await expect(card('marketing')).toHaveCount(0);
  await expect(page.getByTestId('enabled-count')).toHaveText('8 of 100 agents enabled');
  await expect(page.getByTestId('toast').getByRole('status')).toHaveText(en.agents.deleted);
  await sendPendingDelete();
  await page.reload();
  await expect(card('marketing')).toHaveCount(0);
});

/**
 * Adds one KB item only `slug` can see. The fake stack serves one PGlite session to every connection, so the seed
 * can collide with the app's own background statements (refused with 500, nothing written: it is one statement);
 * it is retried until it lands.
 */
async function seedKbItem(slug: string): Promise<void> {
  await expect
    .poll(async () => (await page.request.post(`${upstreamOrigin}/__test/kb-item?slug=${slug}`)).status(), {
      timeout: 10_000,
    })
    .toBe(201);
}

/** Creates an agent through API-027 from the signed-in page (the session cookie is Secure, so the browser sends it). */
async function createAgentViaApi(nameEn: string, nameAr: string, alias: string): Promise<void> {
  // Wait until the page's own requests are done: the fake stack serves one PGlite instance to every
  // connection, and overlapping statements from two connections can be interleaved there.
  await page.waitForLoadState('networkidle');
  const status = await page.evaluate(
    async (body) => {
      const res = await fetch('/api/v1/agents', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-account-id':
            document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
          'x-requested-with': 'msq',
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      return `${res.status} ${await res.text()}`;
    },
    { nameEn, nameAr, aliases: [alias], roleEn: 'Research', roleAr: 'بحث', instructions: 'Research things.' },
  );
  expect(status).toMatch(/^201 /);
}

async function kbSummary(slug: string): Promise<{ items: number; trashed: number }> {
  const res = await page.request.get(`${upstreamOrigin}/__test/kb-summary?slug=${slug}`);
  return (await res.json()) as { items: number; trashed: number };
}

test('US-009 OQ-5 deleting an agent with private knowledge: transfer to UX, or Trash by default', async () => {
  // CR-016 (ENH-015): «Research» is now a UX alias (RULE-006), so the test agent uses another name.
  await createAgentViaApi('Insights', 'الرؤى', 'Insights');
  for (let i = 0; i < 2; i++) await seedKbItem('insights');
  const uxBefore = (await kbSummary('ux')).items;
  await open('/en/agents');
  await card('insights').getByRole('link', { name: /Edit/ }).click();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: en.agents.delete }).click();
  const choice = page.getByTestId('delete-kb-choice');
  await expect(choice).toContainText('Knowledge items only Insights can see: 2');
  await expect(choice.getByRole('radio', { name: en.agents.deleteKbTrash })).toBeChecked();
  await expectNoSeriousA11yViolations(page);
  await choice.getByRole('radio', { name: en.agents.deleteKbTransfer }).check();
  await page.locator('#transfer-target').selectOption({ label: 'UX' });
  await page.getByRole('button', { name: en.agents.delete }).click();
  await expect(page).toHaveURL(/\/en\/agents$/);
  await expect(card('insights')).toHaveCount(0);
  await sendPendingDelete();
  expect((await kbSummary('ux')).items).toBe(uxBefore + 2);

  // Default choice: Trash.
  await createAgentViaApi('Research Two', 'البحث الثاني', 'Research2');
  await seedKbItem('research-two');
  const trashedBefore = (await kbSummary('ux')).trashed;
  await open('/en/agents');
  await card('research-two').getByRole('link', { name: /Edit/ }).click();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: en.agents.delete }).click();
  await expect(page.getByTestId('delete-kb-choice')).toContainText(': 1');
  await page.getByRole('button', { name: en.agents.delete }).click();
  await expect(page).toHaveURL(/\/en\/agents$/);
  await sendPendingDelete();
  expect((await kbSummary('ux')).trashed).toBe(trashedBefore + 1);

  // The same dialog in Arabic (right-to-left).
  await createAgentViaApi('Research Three', 'البحث الثالث', 'Research3');
  await page.request.post(`${upstreamOrigin}/__test/kb-item?slug=research-three`);
  await open('/ar/agents');
  await card('research-three').getByRole('link').click();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name: ar.agents.delete }).click();
  const arChoice = page.getByTestId('delete-kb-choice');
  await expect(arChoice).toContainText('عناصر المعرفة التي يراها البحث الثالث وحده: 1');
  await expect(arChoice.getByRole('radio', { name: ar.agents.deleteKbTrash })).toBeChecked();
  await arChoice.getByRole('radio', { name: ar.agents.deleteKbTransfer }).check();
  await expect(page.locator('#transfer-target')).toContainText('تجربة المستخدم');
  await expectNoSeriousA11yViolations(page);
  await arChoice.getByRole('radio', { name: ar.agents.deleteKbTrash }).check();
  await page.getByRole('button', { name: ar.agents.delete }).click();
  await expect(page).toHaveURL(/\/ar\/agents$/);
  await sendPendingDelete(ar);
});
