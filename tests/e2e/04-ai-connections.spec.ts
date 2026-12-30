import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import { confirmWithApp, expectNoSeriousA11yViolations, signIn } from './support/helpers';

/** US-002, US-003, US-005 — TC-006, TC-008, TC-010, TC-017, TC-018, TC-019. */

test.describe.configure({ mode: 'serial' });

async function reauthIfAsked(page: Page) {
  const dialog = page.getByRole('dialog', { name: en.aiSettings.reauthTitle });
  await expect(dialog).toBeVisible();
  await dialog.locator('input[name=password]').fill(E2E.ownerPassword);
  // ENH-002: the dialog submits itself once the password is filled and the code has six digits.
  await confirmWithApp(dialog, page);
}

test('US-002 TC-008 RULE-049 only "API key" and "Connect OpenRouter" are offered', async ({ page }) => {
  await signIn(page);
  await page.goto('/en/settings/ai');
  await expect(page.getByRole('heading', { name: en.aiSettings.methodApiKey })).toBeVisible();
  await expect(page.getByRole('button', { name: en.aiSettings.methodOpenRouter })).toBeVisible();
  await expect(page.getByText(/subscription|sign in with (claude|chatgpt|google)/i)).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});

test('US-111 TC-420 the numbered guide is open while nothing is connected, in English and Arabic', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/en/settings/ai');
  const steps = page.getByTestId('ai-guide-steps').getByRole('listitem');
  await expect(steps).toHaveCount(7);
  await expect(steps.nth(2).getByRole('link')).toHaveAttribute('href', /^https:\/\/platform\.claude\.com\//);
  await page.getByTestId('ai-guide').getByText('Gemini', { exact: true }).click();
  await expect(steps.nth(2)).toContainText('Create API key');
  await page.getByTestId('ai-guide').getByText('OpenRouter', { exact: true }).click();
  await expect(steps).toHaveCount(6);
  await expect(steps.nth(4)).toContainText('Authorize');
  await expectNoSeriousA11yViolations(page);

  // The answer without a connection names the guide (NO_AI_CONNECTION).
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).first().click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('composer').fill('@Finance hello');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByText(en.errors.NO_AI_CONNECTION)).toBeVisible();
  await page.getByRole('link', { name: en.chat.aiGuideLink }).click();
  await expect(page).toHaveURL(/\/en\/settings\/ai#guide$/);
  await page.goto('/ar/settings/ai');
  await expect(page.getByTestId('ai-guide')).toContainText(ar.aiGuide.title);
  await expect(steps).toHaveCount(7);
});

test('US-005 TC-017 US-002 TC-006 notice first, then the key is tested, saved and shown as …a9F2', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/en/settings/ai');
  await page.locator('select[name=provider]').selectOption('anthropic');
  await page.locator('input[name=label]').fill('Main');
  await page.locator('input[name=apiKey]').fill('sk-valid-e2e-key-a9F2');
  await page.getByRole('button', { name: en.aiSettings.add }).click();

  const notice = page.getByRole('dialog', { name: en.aiSettings.noticeTitle });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('outside Saudi Arabia');
  await expect(notice.getByRole('link', { name: en.aiSettings.policy })).toHaveAttribute(
    'href',
    /^https:\/\//,
  );
  await notice.getByRole('button', { name: en.aiSettings.noticeAccept }).click();
  await reauthIfAsked(page);

  await expect(page.getByRole('status')).toHaveText(en.aiSettings.saved);
  const list = page.getByTestId('connection-list');
  await expect(list.getByTestId('key-last4')).toHaveText('…a9F2');
  await expect(list).not.toContainText('sk-valid-e2e-key');
  // TC-019: policy link and no-training note per provider; processors list.
  await expect(list.getByRole('link', { name: en.aiSettings.policy })).toBeVisible();
  await expect(list).toContainText(en.aiSettings.noTraining_anthropic);
  await expect(page.getByTestId('processor-list')).toContainText('Anthropic (Claude)');
});

test('US-005 TC-018 a new provider shows the notice again; a rejected key is not saved (TC-007)', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/en/settings/ai');
  await page.locator('select[name=role]').selectOption('backup');
  await page.locator('select[name=provider]').selectOption('openai');
  await page.locator('input[name=apiKey]').fill('sk-revoked-e2e-0000');
  await page.getByRole('button', { name: en.aiSettings.add }).click();
  const notice = page.getByRole('dialog', { name: en.aiSettings.noticeTitle });
  await expect(notice).toContainText('OpenAI');
  await notice.getByRole('button', { name: en.aiSettings.noticeAccept }).click();
  await reauthIfAsked(page);
  await expect(page.getByRole('alert').filter({ hasText: en.errors.AI_KEY_REJECTED })).toBeVisible();
  await expect(page.getByTestId('connection-list').locator('li')).toHaveCount(1);
});

test('US-003 TC-010 Connect OpenRouter: approve on OpenRouter, the key is tested and saved', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/en/settings/ai');
  await page.locator('select[name=purpose]').selectOption('speech');
  await page.getByRole('button', { name: en.aiSettings.methodOpenRouter }).click();
  const notice = page.getByRole('dialog', { name: en.aiSettings.noticeTitle });
  await notice.getByRole('button', { name: en.aiSettings.noticeAccept }).click();
  await reauthIfAsked(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.aiSettings.openRouterConnectedTitle);
  await page.getByRole('link', { name: en.aiSettings.backToSettings }).click();
  await expect(page.getByTestId('connection-list')).toContainText('OpenRouter');
});
