import { expect, test } from '@playwright/test';

import en from '../../messages/en.json' with { type: 'json' };
import { E2E, upstreamOrigin } from './support/config';
import { currentCode, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * US-056 (RULE-062): runs last, in its own project after the phone checks, because it empties the shared
 * account. A wrong phrase deletes nothing (TC-171); the right one removes all content, keys, channel links and
 * stored files and shows when backups are purged (TC-172).
 */
test.describe.configure({ mode: 'serial' });

test('US-056 TC-171 TC-172 delete everything: wrong phrase refused, then everything removed', async ({
  browser,
}) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  const stored = async () =>
    ((await (await page.request.get(`${upstreamOrigin}/__test/storage`)).json()) as { count: number }).count;
  expect(await stored()).toBeGreaterThan(0);

  await page.goto('/en/settings/privacy');
  await page.getByTestId('delete-start').click();
  await page.getByLabel(en.privacyCentre.password).fill(E2E.ownerPassword);
  await page.getByLabel(en.privacyCentre.code).fill(await currentCode(page));
  await page.getByTestId('delete-reauth').click();
  await page.getByTestId('delete-phrase').fill('DELETE EVERYTHING NOW');
  await page.getByTestId('delete-confirm').click();
  await expect(page.getByText(en.errors.DELETE_CONFIRMATION_MISMATCH)).toBeVisible();
  await page.goto('/en/kb');
  await expect(page.getByTestId('kb-items').getByRole('listitem')).not.toHaveCount(0); // nothing was deleted

  await page.goto('/en/settings/privacy');
  await page.getByTestId('delete-start').click();
  await page.getByLabel(en.privacyCentre.password).fill(E2E.ownerPassword);
  await page.getByLabel(en.privacyCentre.code).fill(await currentCode(page));
  await page.getByTestId('delete-reauth').click();
  await page.getByTestId('delete-phrase').fill('DELETE EVERYTHING');
  await page.getByTestId('delete-confirm').click();
  await expect(page.getByTestId('delete-receipt')).toContainText('Backups will be purged by');
  await expectNoSeriousA11yViolations(page);

  // Content, keys and stored files are gone; the owner is still signed in.
  await expect.poll(stored, { timeout: 20_000 }).toBe(0);
  await page.goto('/en/chat');
  await expect(page.getByText(en.chat.empty)).toBeVisible();
  await page.goto('/en/settings/ai');
  await expect(page.getByTestId('connection-list').getByRole('listitem')).toHaveCount(0);
  await page.goto('/en/agents');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await context.close();
});
