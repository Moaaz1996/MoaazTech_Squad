import { expect, test } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { signedInContext } from './support/helpers';

/** US-013 FR-068 / TC-181 (chat part): on a 360 px phone the conversation works without horizontal scrolling. */
test('US-013 TC-181 send a message and read the reply without horizontal scrolling', async ({ browser }) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('composer').fill('@UX check the long form layout on small screens please');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('agent-message').last()).toHaveAttribute('data-status', 'complete');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await context.close();
});
