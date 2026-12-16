import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E, upstreamOrigin } from './support/config';
import { confirmWithApp, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * US-056 (RULE-062, CR-017 RULE-093): runs last, in its own project after the phone checks, because it empties the
 * shared account. The owner ticks what to delete (nothing is ticked at first), reads what goes and what stays, types
 * the phrase and confirms with the password and a code. Only the ticked categories go, and nobody is signed out.
 */
test.describe.configure({ mode: 'serial' });

const storedFiles = async (page: Page) =>
  ((await (await page.request.get(`${upstreamOrigin}/__test/storage`)).json()) as { count: number }).count;

test('US-056 TC-348 TC-361 CR-017 B4 Arabic: tick one category, the summary shows what stays, only it is removed', async ({
  browser,
}) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  const filesBefore = await storedFiles(page);
  expect(filesBefore).toBeGreaterThan(0);

  await page.goto('/ar/settings/privacy');
  await page.getByTestId('delete-start').click();

  // EC-146: nothing is ticked when the dialog opens and Continue stays disabled.
  const continueButton = page.getByTestId('delete-continue');
  await expect(page.getByTestId('delete-categories').getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(continueButton).toBeDisabled();
  await expect(page.getByTestId('delete-nothing-chosen')).toHaveText(ar.privacyCentre.nothingChosen);

  // "Select all" ticks all 13 and untick them again.
  const selectAll = page.getByRole('checkbox', { name: ar.privacyCentre.selectAll });
  await selectAll.check();
  await expect(page.getByTestId('delete-categories').getByRole('checkbox', { checked: true })).toHaveCount(
    14,
  );
  await selectAll.uncheck();
  await expect(continueButton).toBeDisabled();

  // One category: Reminders. The summary lists it under "removed" and the other twelve under "stays".
  await page.getByTestId('delete-category-reminders').check();
  await expect(selectAll).not.toBeChecked();
  await expect(continueButton).toBeEnabled();
  await expect(page.getByTestId('delete-will-remove').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('delete-will-remove')).toContainText(ar.privacyCentre.category_reminders);
  await expect(page.getByTestId('delete-will-stay')).toContainText(ar.privacyCentre.category_knowledge);
  await expect(page.getByTestId('delete-will-stay').getByRole('listitem')).toHaveCount(13); // 12 + "always stays"
  await expectNoSeriousA11yViolations(page);
  await continueButton.click();

  await expect(page.getByTestId('delete-summary')).toBeVisible();
  await page.getByTestId('delete-phrase').fill('احذف كل شيء');
  await page.getByTestId('delete-confirm').click();
  await page.getByLabel(ar.privacyCentre.password).fill(E2E.ownerPassword);
  await confirmWithApp(page, page); // ENH-002: submits itself
  await expect(page.getByTestId('delete-receipt')).toContainText(ar.privacyCentre.category_reminders);
  await expectNoSeriousA11yViolations(page);

  // SEC-047: a second deletion right after the first asks for the password and a code again (the fresh
  // re-authentication is reused only after a wrong phrase in the same deletion). Cancelled: nothing more is removed.
  await page.getByTestId('delete-start').click();
  await page.getByTestId('delete-category-notes_tasks').check();
  await page.getByTestId('delete-continue').click();
  await page.getByTestId('delete-phrase').fill('احذف كل شيء');
  await page.getByTestId('delete-confirm').click();
  await expect(page.getByLabel(ar.privacyCentre.password)).toBeVisible();
  await expect(page.getByTestId('delete-reauth')).toBeVisible();
  await page.getByRole('button', { name: ar.privacyCentre.cancel }).click();
  await expect(page.getByTestId('delete-receipt')).toContainText(ar.privacyCentre.category_reminders);

  // Nothing outside Reminders went: the knowledge base and the stored files are still there.
  await page.goto('/ar/kb');
  await expect(page.getByTestId('kb-items').getByRole('listitem')).not.toHaveCount(0);
  expect(await storedFiles(page)).toBe(filesBefore);
  await context.close();
});

test('US-056 TC-171 TC-172 TC-349 CR-017 B4 English: wrong phrase refused, then Select all removes every category and nobody is signed out', async ({
  browser,
}) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  expect(await storedFiles(page)).toBeGreaterThan(0);

  await page.goto('/en/settings/privacy');
  await page.getByTestId('delete-start').click();
  await expect(page.getByTestId('delete-continue')).toBeDisabled();
  await page.getByTestId('delete-select-all').check();
  await expect(page.getByTestId('delete-will-stay')).toHaveText(en.privacyCentre.alwaysStays);
  await page.getByTestId('delete-continue').click();

  // TC-171: a wrong phrase deletes nothing and brings the owner back to the phrase.
  await page.getByTestId('delete-phrase').fill('DELETE EVERYTHING NOW');
  await page.getByTestId('delete-confirm').click();
  await page.getByLabel(en.privacyCentre.password).fill(E2E.ownerPassword);
  await confirmWithApp(page, page); // ENH-002: submits itself
  await expect(page.getByText(en.errors.DELETE_CONFIRMATION_MISMATCH)).toBeVisible();
  await expect(page.getByTestId('delete-phrase')).toBeVisible();
  expect(await storedFiles(page)).toBeGreaterThan(0);

  // The re-authentication is still fresh, so the right phrase deletes at once.
  await page.getByTestId('delete-phrase').fill('DELETE EVERYTHING');
  await page.getByTestId('delete-confirm').click();
  await expect(page.getByTestId('delete-receipt')).toContainText('Backups will be purged by');
  await expect(page.getByTestId('delete-receipt')).toContainText(en.privacyCentre.category_ai_connections);
  await expectNoSeriousA11yViolations(page);

  // TC-172: content, keys and stored files are gone; the owner is still signed in.
  await expect.poll(() => storedFiles(page), { timeout: 20_000 }).toBe(0);
  await page.goto('/en/chat');
  await expect(page.getByText(en.chat.empty)).toBeVisible();
  await page.goto('/en/settings/ai');
  await expect(page.getByTestId('connection-list').getByRole('listitem')).toHaveCount(0);
  await page.goto('/en/agents');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // EC-149: no sign-out (every other session is checked in tests/integration/delete-by-category.test.ts).
  await page.goto('/en/settings/privacy');
  await expect(page).not.toHaveURL(/sign-in/);
  await expect(page.getByTestId('delete-receipt')).toBeVisible();
  await context.close();
});
