import { expect, test } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/** US-050 TC-156 and US-007 TC-023 in Arabic: the agent screens are right-to-left with Arabic names. */

test('US-050 TC-156 US-007 the agent list and an agent page in Arabic (RTL)', async ({ browser }) => {
  const context = await signedInContext(browser);
  const page = await context.newPage();
  await page.goto('/ar/agents');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar.agents.title);
  const list = page.getByTestId('agent-list');
  await expect(list.locator('h2').first()).toHaveText('محلل الأعمال');
  await expect(list.locator('li[data-slug="coordinator"] h2')).toHaveText('المنسق');
  await expect(list).toContainText('@محلل_الأعمال');
  await expectNoSeriousA11yViolations(page);

  await list.locator('li[data-slug="finance"]').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المالية');
  await expect(page.getByTestId('disclaimer-text')).toHaveText(
    'هذه المعلومات للاطلاع فقط وليست استشارة مالية مرخّصة.',
  );
  await expect(page.getByTestId('baseline-list')).toContainText(ar.agents.baseline_no_securities_advice);
  await expectNoSeriousA11yViolations(page);
  await context.close();
});
