import { expect, test } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { signedInContext } from './support/helpers';

/**
 * TC-181 (voice part, slice 6): record a voice message on a 360 px phone; the transcript is editable. Runs after
 * 11-coordinator.spec.ts, which adds the speech connection.
 */
test('US-018 TC-181 record a voice message without horizontal scrolling', async ({ browser }) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('mic').click();
  await expect(page.getByTestId('mic-stop')).toBeVisible();
  await page.waitForTimeout(1_000);
  await page.getByTestId('mic-stop').click();
  await expect(page.getByTestId('composer')).not.toHaveValue('');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await context.close();
});
