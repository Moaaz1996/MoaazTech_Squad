import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { upstreamOrigin } from './support/config';
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-012 build part 3: sorting and filters on the Usage page and the daily spending chart (US-070, FR-105, FR-106:
 * TC-270, TC-271, TC-272) and the filters and order of the security activity (US-071, FR-105: TC-273). The data is
 * seeded in September 2026 (a 30-day month, Riyadh time) through the fake stack and removed again at the end, so the
 * current month, its budget and the newest activity entries of the other specs are not touched.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const MONTH = '2026-09';
const X = 'e2e-chart-model-x'; // priced
const Y = 'e2e-chart-model-y'; // no price: US$0, tokens counted

/** 12 days of use: model X on 9 days (Finance and HR, with a cost), model Y on 3 days (Finance, no cost). */
const USE: {
  day: number;
  slug: 'finance' | 'hr';
  model: string;
  micros: number;
  tokensIn: number;
  tokensOut: number;
}[] = [
  { day: 2, slug: 'finance', model: X, micros: 400_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 3, slug: 'hr', model: X, micros: 150_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 5, slug: 'finance', model: X, micros: 250_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 8, slug: 'hr', model: X, micros: 900_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 9, slug: 'finance', model: Y, micros: 0, tokensIn: 3_000, tokensOut: 500 },
  { day: 12, slug: 'finance', model: X, micros: 300_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 15, slug: 'hr', model: X, micros: 100_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 16, slug: 'finance', model: Y, micros: 0, tokensIn: 3_000, tokensOut: 500 },
  { day: 20, slug: 'finance', model: X, micros: 200_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 22, slug: 'finance', model: Y, micros: 0, tokensIn: 3_000, tokensOut: 500 },
  { day: 25, slug: 'hr', model: X, micros: 350_000, tokensIn: 1_000, tokensOut: 200 },
  { day: 28, slug: 'finance', model: X, micros: 50_000, tokensIn: 1_000, tokensOut: 200 },
];
const date = (day: number) => `${MONTH}-${String(day).padStart(2, '0')}`;

async function seed(): Promise<void> {
  await fetch(`${upstreamOrigin}/__test/usage`, { method: 'DELETE' });
  await fetch(`${upstreamOrigin}/__test/activity`, { method: 'DELETE' });
  const usage = await fetch(`${upstreamOrigin}/__test/usage`, {
    method: 'POST',
    body: JSON.stringify({
      rows: USE.map((u) => ({ ...u, at: `${date(u.day)}T09:00:00Z` })),
    }),
  });
  expect(usage.status).toBe(201);
  // 120 entries over 3 weeks (1–21 September): 58 sign-ins, 4 failed sign-ins (3 of them in 1–7 September).
  const cycle = ['sign_in', 'sign_in', 'settings_changed', 'sign_out'];
  const entries = Array.from({ length: 116 }, (_, i) => ({
    event: cycle[i % 4]!,
    at: `${date(1 + (i % 21))}T${String(6 + (i % 12)).padStart(2, '0')}:00:00Z`,
  }));
  for (const at of [
    '2026-09-01T08:00:00Z',
    '2026-09-04T08:00:00Z',
    '2026-09-07T12:00:00Z',
    '2026-09-08T12:00:00Z',
  ])
    entries.push({ event: 'sign_in_failed', at });
  const activity = await fetch(`${upstreamOrigin}/__test/activity`, {
    method: 'POST',
    body: JSON.stringify({ entries }),
  });
  expect(activity.status).toBe(201);
}

test.beforeAll(async () => {
  await seed();
});
test.afterAll(async () => {
  await fetch(`${upstreamOrigin}/__test/usage`, { method: 'DELETE' });
  await fetch(`${upstreamOrigin}/__test/activity`, { method: 'DELETE' });
});

const DESKTOP = { viewport: { width: 1280, height: 900 } };
const rowsOf = (page: Page, testId: string) => page.getByTestId(testId).locator('tbody tr');
const header = (page: Page, testId: string, name: string) =>
  page.getByTestId(testId).getByRole('columnheader', { name });

test('US-070 FR-105 TC-270 every Usage table sorts by its column titles (mouse, Enter and Space), kept in the address', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  try {
    await page.goto(`/en/usage?month=${MONTH}`);
    const agents = page.getByTestId('usage-agents');
    await expect(rowsOf(page, 'usage-agents')).toHaveCount(2);
    // No sort yet: no column says it is sorted.
    await expect(agents.locator('th[aria-sort]')).toHaveCount(0);

    // Cost: highest first (HR US$1.50, Finance US$1.20), then lowest first.
    await page.getByTestId('usage-agents-sort-cost').click();
    await expect(page).toHaveURL(/sortAgents=cost-desc/);
    await expect(header(page, 'usage-agents', en.usage.cost)).toHaveAttribute('aria-sort', 'descending');
    await expect(rowsOf(page, 'usage-agents').first()).toContainText('HR');
    await page.getByTestId('usage-agents-sort-cost').click();
    await expect(page).toHaveURL(/sortAgents=cost-asc/);
    await expect(header(page, 'usage-agents', en.usage.cost)).toHaveAttribute('aria-sort', 'ascending');
    await expect(rowsOf(page, 'usage-agents').first()).toContainText('Finance');
    await expect(agents.locator('th[aria-sort]')).toHaveCount(1);

    // Text: A to Z first. Keyboard: Enter, then Space reverses.
    const agentButton = page.getByTestId('usage-agents-sort-agent');
    await agentButton.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/sortAgents=agent-asc/);
    await expect(rowsOf(page, 'usage-agents').first()).toContainText('Finance');
    await expect(agentButton).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page).toHaveURL(/sortAgents=agent-desc/);
    await expect(rowsOf(page, 'usage-agents').first()).toContainText('HR');

    // Per model: by name; per day: by cost, the highest day first.
    await page.getByTestId('usage-models-sort-model').click();
    await expect(page).toHaveURL(/sortModels=model-asc/);
    await expect(rowsOf(page, 'usage-models').first()).toContainText(X);
    await page.getByTestId('usage-days-sort-cost').click();
    await expect(page).toHaveURL(/sortDays=cost-desc/);
    await expect(rowsOf(page, 'usage-days').first()).toContainText('2026-09-08');
    await expect(header(page, 'usage-days', en.usage.cost)).toHaveAttribute('aria-sort', 'descending');

    // A reload (or a shared link) keeps every sort.
    await page.reload();
    await expect(rowsOf(page, 'usage-agents').first()).toContainText('HR');
    await expect(rowsOf(page, 'usage-models').first()).toContainText(X);
    await expect(rowsOf(page, 'usage-days').first()).toContainText('2026-09-08');
    await expect(header(page, 'usage-agents', en.usage.agent)).toHaveAttribute('aria-sort', 'descending');
  } finally {
    await context.close();
  }
});

test('US-070 FR-105 TC-270 on a phone the card tables offer "Sort by" with the same choices', async ({
  browser,
}) => {
  const context = await signedInContext(browser, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(`/en/usage?month=${MONTH}`);
    const select = page.getByTestId('usage-agents-sort-select');
    await expect(select).toBeVisible();
    await select.selectOption({ label: `${en.usage.cost}, highest first` });
    await expect(page).toHaveURL(/sortAgents=cost-desc/);
    await expect(rowsOf(page, 'usage-agents').first()).toContainText('HR');
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits).toBe(true);
  } finally {
    await context.close();
  }
});

test('US-070 FR-105 TC-271 Agent and Model filters narrow the per-day table and the chart only, in the address', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  try {
    await page.goto(`/en/usage?month=${MONTH}`);
    const agentTotals = await page.getByTestId('usage-agents').locator('tbody').innerText();
    const modelTotals = await page.getByTestId('usage-models').locator('tbody').innerText();
    await expect(rowsOf(page, 'usage-days')).toHaveCount(12);

    const filters = page.getByRole('search', { name: en.usage.filtersLabel });
    await filters.getByLabel(en.usage.agent).selectOption({ label: 'Finance' });
    await expect(page).toHaveURL(/agentId=[0-9a-f-]{36}/);
    await expect(rowsOf(page, 'usage-days')).toHaveCount(8);
    await filters.getByLabel(en.usage.model).selectOption(X);
    await expect(page).toHaveURL(new RegExp(`modelId=${X}`));
    await expect(page).toHaveURL(new RegExp(`month=${MONTH}`));
    const finance = USE.filter((u) => u.slug === 'finance' && u.model === X);
    await expect(rowsOf(page, 'usage-days')).toHaveCount(finance.length);
    await expect(page.getByTestId('usage-filters-count')).toHaveText(`${finance.length} rows`);
    await expect(page.getByTestId('usage-filters-count')).toHaveAttribute('aria-live', 'polite');
    // The chart shows the same days.
    await expect(page.getByTestId('usage-chart-bar')).toHaveCount(finance.length);
    for (const u of finance) {
      await expect(
        page.locator(`[data-testid="usage-chart-day"][data-date="${date(u.day)}"]`),
      ).toHaveAttribute('data-value', String(u.micros));
    }
    // The month totals do not change.
    expect(await page.getByTestId('usage-agents').locator('tbody').innerText()).toBe(agentTotals);
    expect(await page.getByTestId('usage-models').locator('tbody').innerText()).toBe(modelTotals);

    // Kept on reload; not saved: the Usage page without the address parameters shows everything.
    await page.reload();
    await expect(rowsOf(page, 'usage-days')).toHaveCount(finance.length);
    await expect(filters.getByLabel(en.usage.model)).toHaveValue(X);
    await page.goto(`/en/usage?month=${MONTH}`);
    await expect(rowsOf(page, 'usage-days')).toHaveCount(12);

    // Clear filters.
    await page.goto(`/en/usage?month=${MONTH}&modelId=${Y}`);
    await expect(rowsOf(page, 'usage-days')).toHaveCount(3);
    await filters.getByRole('button', { name: en.ui.clearFilters }).click();
    await expect(page).not.toHaveURL(/modelId=/);
    await expect(rowsOf(page, 'usage-days')).toHaveCount(12);
  } finally {
    await context.close();
  }
});

test('US-070 FR-106 NFR-009 TC-272 the daily chart: 30 days, zero days, the same numbers as the table, cost and tokens', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  const hosts = new Set<string>();
  page.on('request', (request) => hosts.add(new URL(request.url()).host));
  try {
    await page.goto(`/en/usage?month=${MONTH}`);
    const chart = page.getByTestId('usage-chart');
    await expect(page.getByTestId('usage-chart-day')).toHaveCount(30);
    await expect(page.getByTestId('usage-chart-bar')).toHaveCount(9); // days with a cost
    await expect(page.getByTestId('usage-chart-zero')).toHaveCount(21); // incl. the 3 days of the unpriced model
    const summary = page.getByTestId('usage-chart-summary');
    await expect(summary).toHaveText(
      /^September 2026: US\$2\.70 in total, highest on 8 Sept?\.? \(US\$0\.90\), US\$0\.30 per day used\.$/,
    );
    // The SVG is an image named by the summary sentence (NFR-009).
    const text = await summary.innerText();
    await expect(page.getByRole('img', { name: text })).toBeVisible();

    // Every bar equals its row of the per-day table.
    const table = await rowsOf(page, 'usage-days').evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) => (cell as HTMLElement).innerText.trim()),
      ),
    );
    expect(table).toHaveLength(12);
    for (const u of USE) {
      const row = table.find((cells) => cells[0] === date(u.day));
      expect(row?.[3]).toBe(`US$${(u.micros / 1_000_000).toFixed(2)}`);
      await expect(
        page.locator(`[data-testid="usage-chart-day"][data-date="${date(u.day)}"]`),
      ).toHaveAttribute('data-value', String(u.micros));
    }

    // Tokens: every day of use has a bar; the summary follows.
    await chart
      .getByRole('radiogroup', { name: en.usage.chartMeasure })
      .getByText(en.usage.chartTokens)
      .click();
    await expect(chart).toHaveAttribute('data-measure', 'tokens');
    await expect(page.getByTestId('usage-chart-bar')).toHaveCount(12);
    await expect(summary).toContainText('21,300 tokens in total');
    await expect(summary).toContainText('(3,500), 1,775 per day used.');

    // Hovering a day shows its value; the hover target is the whole day column, wider than the bar.
    await chart
      .getByRole('radiogroup', { name: en.usage.chartMeasure })
      .getByText(en.usage.chartCost)
      .click();
    const day8 = page.locator(`[data-testid="usage-chart-day"][data-date="${date(8)}"]`);
    const hit = await day8.getByTestId('usage-chart-hit').boundingBox();
    const bar = await day8.getByTestId('usage-chart-bar').boundingBox();
    expect(hit!.width).toBeGreaterThan(bar!.width);
    expect(hit!.height).toBeGreaterThan(bar!.height);
    await day8.getByTestId('usage-chart-hit').hover();
    const tooltip = page.getByTestId('usage-chart-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('US$0.90');
    await page.mouse.move(5, 5);
    await expect(tooltip).toBeHidden();

    // No request to any new host (no chart library or outside service; CSP unchanged).
    expect([...hosts]).toEqual([new URL(page.url()).host]);
  } finally {
    await context.close();
  }
});

test('US-070 FR-106 NFR-009 NFR-022 TC-272 the chart in Arabic runs right to left; axe in both themes at 1280 and 390 px', async ({
  browser,
}) => {
  for (const width of [1280, 390]) {
    const context = await signedInContext(browser, {
      viewport: { width, height: width < 640 ? 844 : 900 },
      ...(width < 640 ? { isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    try {
      for (const locale of ['en', 'ar'] as const) {
        await page.goto(`/${locale}/usage?month=${MONTH}`);
        await expect(page.getByTestId('usage-chart-day')).toHaveCount(30);
        const first = await page
          .locator(`[data-testid="usage-chart-day"][data-date="${date(1)}"] text`)
          .boundingBox();
        const last = await page
          .locator(`[data-testid="usage-chart-day"][data-date="${date(30)}"] text`)
          .boundingBox();
        if (locale === 'ar') {
          await expect(page.getByTestId('usage-chart-summary')).toContainText('إجمالًا');
          expect(first!.x).toBeGreaterThan(last!.x); // day 1 on the right
          await expect(page.getByRole('heading', { name: ar.usage.chartTitle })).toBeVisible();
        } else {
          expect(first!.x).toBeLessThan(last!.x);
        }
        // Western digits in both languages (RULE-057).
        expect(await page.getByTestId('usage-chart-svg').innerHTML()).not.toMatch(/[٠-٩]/);
        // The page never scrolls sideways; the chart fits its card.
        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
        expect(fits, `${locale} ${width}`).toBe(true);
        const svg = await page.getByTestId('usage-chart-svg').boundingBox();
        expect(svg!.x).toBeGreaterThanOrEqual(0);
        expect(svg!.x + svg!.width).toBeLessThanOrEqual(width);
        await expectNoSeriousA11yViolations(page);
      }
    } finally {
      await context.close();
    }
  }
});

test('US-071 FR-105 TC-273 Security activity: event and dates, paging keeps the filters, oldest first, wrong dates', async ({
  browser,
}) => {
  const context = await signedInContext(browser, DESKTOP);
  const page = await context.newPage();
  try {
    await page.goto('/en/settings/activity');
    const filters = page.getByRole('search', { name: en.activity.filtersLabel });
    const rows = rowsOf(page, 'activity-log');

    // Failed sign-ins of 1–7 September (owner's time zone): 3 of the 4.
    await filters.getByLabel(en.activity.event).selectOption({ label: en.activity.event_sign_in_failed });
    await expect(page).toHaveURL(/event=sign_in_failed/);
    await filters.getByLabel(en.activity.from, { exact: true }).fill('2026-09-01');
    await filters.getByLabel(en.activity.to, { exact: true }).fill('2026-09-07');
    await expect(page).toHaveURL(/from=2026-09-01/);
    await expect(page).toHaveURL(/to=2026-09-07/);
    await expect(rows).toHaveCount(3);
    await expect(page.getByTestId('activity-log').locator('[data-event]')).toHaveText(
      Array(3).fill(en.activity.event_sign_in_failed),
    );
    await expect(page.getByTestId('activity-filters-count')).toHaveText('3 entries');

    // Sign-ins of the three weeks: 58, so two pages; the second page keeps the filters.
    await filters.getByLabel(en.activity.event).selectOption({ label: en.activity.event_sign_in });
    await filters.getByLabel(en.activity.to, { exact: true }).fill('2026-09-21');
    await expect(page).toHaveURL(/to=2026-09-21/);
    await expect(page.getByTestId('activity-filters-count')).toHaveText('58 entries');
    await expect(rows).toHaveCount(20);
    await page.getByTestId('rows-per-page').selectOption('50');
    await expect(rows).toHaveCount(50);
    await page.getByRole('button', { name: 'Page 2', exact: true }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page).toHaveURL(/event=sign_in(&|$)/);
    await expect(rows).toHaveCount(8);
    await expect(page.getByTestId('activity-log').locator('[data-event]')).toHaveText(
      Array(8).fill(en.activity.event_sign_in),
    );
    await expect(filters.getByLabel(en.activity.from, { exact: true })).toHaveValue('2026-09-01');

    // "When": oldest first, from the first page.
    const when = header(page, 'activity-log', en.activity.when);
    await expect(when).toHaveAttribute('aria-sort', 'descending');
    await page.getByTestId('activity-log-sort-when').click();
    await expect(page).toHaveURL(/order=asc/);
    await expect(page).not.toHaveURL(/page=/);
    await expect(when).toHaveAttribute('aria-sort', 'ascending');
    await expect(rows).toHaveCount(50);
    await expect(rows.first()).toContainText(/1 Sept? 2026/);
    await expect(page.getByRole('button', { name: 'Page 2', exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // "From" after "To": an error, nothing changes.
    const before = page.url();
    await filters.getByLabel(en.activity.from, { exact: true }).fill('2026-09-25');
    await expect(page.getByTestId('activity-filters-error')).toHaveText(en.activity.rangeError);
    await expect(filters.getByLabel(en.activity.from, { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await page.waitForTimeout(800); // longer than the date debounce: still no navigation
    expect(page.url()).toBe(before);
    await expect(rows).toHaveCount(50);

    // Clear filters: the whole log again (the order is a sort, not a filter).
    await filters.getByRole('button', { name: en.ui.clearFilters }).click();
    await expect(page).not.toHaveURL(/event=|from=|to=/);
    await expect(page.getByTestId('activity-filters-error')).toBeHidden();
  } finally {
    await context.close();
  }
});
