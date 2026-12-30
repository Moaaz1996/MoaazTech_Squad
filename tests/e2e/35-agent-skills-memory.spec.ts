import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/** CR-032 (US-161, US-162): skills in the chat and what the agents remember, against the fake stack. */
test.describe.configure({ mode: 'serial' });

const FACT = 'Our company sells coffee machines in Jeddah.';
let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await context.close();
});

test('US-161 TC-553 choose a skill, send the task with it, and it is used once', async () => {
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('skills-button').click();
  const picker = page.getByTestId('skill-picker');
  await expect(picker.getByRole('heading', { name: 'Finance' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await picker.getByRole('button', { name: /Make a budget/ }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByTestId('chosen-skill')).toContainText('Make a budget');
  await expect(page.getByTestId('composer')).toHaveAttribute('placeholder', /income, costs/);
  // No @mention: the agent of the skill answers.
  await page.getByTestId('composer').fill(FACT);
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('message-skill')).toContainText('Make a budget');
  await expect(page.getByTestId('agent-message').last()).toHaveAttribute('data-status', 'complete');
  await expect(page.getByTestId('agent-message').last()).toContainText('Finance');
  await expect(page.getByTestId('chosen-skill')).toHaveCount(0);
});

test('US-162 TC-555 TC-557 the agent remembers; the person corrects, deletes and switches it off', async () => {
  await page.goto('/en/knowledge');
  await page.getByTestId('tab-memory').click();
  await expect(page).toHaveURL(/\/en\/knowledge\/memory$/);
  const entry = page.getByTestId('memory-entry').filter({ hasText: 'coffee machines' });
  await expect(async () => {
    await page.reload();
    await expect(entry).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId('memory-agent').filter({ hasText: 'Finance' })).toContainText(FACT);
  await expectNoSeriousA11yViolations(page);

  await entry.getByRole('button', { name: new RegExp(`^${en.memory.edit}`) }).click();
  await page.locator('textarea[name=memory]').fill('We sell coffee machines in Riyadh.');
  await page.getByRole('button', { name: en.memory.save, exact: true }).click();
  await expect(page.getByTestId('memory-entry')).toContainText(['We sell coffee machines in Riyadh.']);
  await expect(page.getByTestId('memory-entry').first()).toContainText(en.memory.edited);

  await page.locator('#agent-memory-switch').click();
  await expect(page.getByText(en.memory.offHelp)).toBeVisible();
  await page
    .getByTestId('memory-entry')
    .first()
    .getByRole('button', { name: new RegExp(`^${en.memory.delete}`) })
    .click();
  await page.locator('dialog[open]').getByRole('button', { name: en.memory.delete, exact: true }).click();
  await expect(page.getByTestId('memory-empty')).toHaveText(en.memory.emptyOff);
  await page.locator('#agent-memory-switch').click();
  await expect(page.getByTestId('memory-empty')).toHaveText(en.memory.empty);
});

test('US-161 US-162 TC-557 Arabic on a phone: the skills and the memory, without sideways scrolling', async () => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/ar/knowledge/memory');
  await expect(page.getByTestId('memory-empty')).toHaveText(ar.memory.empty);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto('/ar/chat');
  await page.getByRole('button', { name: ar.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('skills-button').click();
  await page
    .getByTestId('skill-picker')
    .getByRole('button', { name: /جهّز ميزانية/ })
    .click();
  await expect(page.getByTestId('chosen-skill')).toContainText('جهّز ميزانية');
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 720 });
});
