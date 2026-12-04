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

/** TC-181 (upload and rating parts, slice 4): attach a file and rate the reply on a 360 px phone. */
test('US-019 US-048 TC-181 attach a file and rate the reply without horizontal scrolling', async ({
  browser,
}) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  // This spec runs on desktop and on the phone layout; ENH-005 allows one live document per file name.
  const stamp = Date.now();
  await page.getByTestId('attach-input').setInputFiles({
    name: `phone-notes-with-a-rather-long-file-name-${stamp}.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from(`Phone notes ${stamp}: meeting moved to Thursday.`),
  });
  await expect(page.getByTestId('attachments').getByTestId('file-status')).toHaveAttribute(
    'data-status',
    'ready',
  );
  await page.getByTestId('composer').fill('@BA summarise my notes');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  const reply = page.getByTestId('agent-message').last();
  await expect(reply).toHaveAttribute('data-status', 'complete');
  await reply.getByRole('button', { name: en.chat.rateGood }).click();
  await expect(reply.getByTestId('rating').getByRole('status')).toHaveText(en.chat.ratedGood);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await context.close();
});
