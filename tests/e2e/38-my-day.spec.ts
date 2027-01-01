import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import { addEntry, dayEntry, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-043: the cards of the Coordinator in the chat (US-184, TC-593) and My day on a phone (US-183, TC-591). The box, the list and
 * the month are in 11-coordinator.spec.ts, the connected calendar in 33-admin.spec.ts. The conversation is seeded by SQL.
 */
test.describe.configure({ mode: 'serial' });

const THREAD = 'Day cards';
let context: BrowserContext;
let page: Page;
let threadId: string;
const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${E2E.dbPort}/postgres`, { max: 1 });

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
  const [thread] = await sql`insert into public.thread (account_id, owner_user_id, title, last_message_at)
    select account_id, user_id, ${THREAD}, now() from public.membership
    where user_id = (select id from public.app_user where email = ${E2E.ownerEmail}) limit 1 returning id`;
  threadId = thread!.id as string;
  const [answer] = await sql`insert into public.message
      (account_id, owner_user_id, thread_id, author_type, agent_id, channel, content, status)
    select t.account_id, t.owner_user_id, t.id, 'agent', a.id, 'web', 'I prepared two cards.', 'complete'
    from public.thread t join public.agent a on a.account_id = t.account_id and a.slug = 'coordinator'
    where t.id = ${threadId} returning id`;
  const at = new Date(Date.now() + 26 * 3_600_000).toISOString();
  for (const [n, entry] of [
    { kind: 'reminder', title: 'Visit the dentist', details: null, at, priority: null },
    { kind: 'task', title: 'Order new chairs', details: 'Six of them', at: null, priority: 'medium' },
  ].entries())
    await sql`insert into public.app_action
        (account_id, owner_user_id, message_id, kind, payload, expires_at, created_at)
      select account_id, owner_user_id, id, 'entry_add', ${sql.json({ entryId: null, entry })},
        now() + interval '1 day', now() + ${n} * interval '1 millisecond'
      from public.message where id = ${answer!.id as string}`;
});
test.afterAll(async () => {
  await sql`delete from public.thread where title = ${THREAD}`;
  await sql`delete from public.reminder where text = 'Visit the dentist'`;
  await sql.end();
  await context.close();
});

test('US-184 TC-593 RULE-191 a card saves only after Confirm, Discard changes nothing, and both stay after a reload', async () => {
  await page.goto('/en/my-day');
  await expect(dayEntry(page, 'Visit the dentist')).toHaveCount(0);

  await page.goto(`/en/chat/${threadId}`);
  const cards = page.getByTestId('day-card');
  await expect(cards).toHaveCount(2);
  const dentist = cards.first();
  const chairs = cards.nth(1);
  await expect(dentist).toContainText('Visit the dentist');
  await expect(dentist).toContainText(en.dayCards.help_open);
  await expect(chairs).toContainText('Six of them');
  await expectNoSeriousA11yViolations(page);

  await dentist.getByRole('button', { name: en.dayCards.confirm, exact: true }).click();
  await expect(dentist).toHaveAttribute('data-state', 'done');
  await chairs.getByRole('button', { name: en.dayCards.discard, exact: true }).click();
  await expect(chairs).toHaveAttribute('data-state', 'discarded');
  await page.reload();
  await expect(cards.first()).toHaveAttribute('data-state', 'done');
  await expect(cards.nth(1).getByRole('button')).toHaveCount(0);

  await cards.first().getByRole('link', { name: en.dayCards.open }).click();
  await expect(page).toHaveURL(/\/en\/my-day/);
  await expect(dayEntry(page, 'Visit the dentist')).toHaveCount(1);
  // RULE-189: the entry leads back to its conversation.
  await dayEntry(page, 'Visit the dentist').getByRole('link', { name: en.myDay.from_chat }).click();
  await expect(page).toHaveURL(new RegExp(`/en/chat/${threadId}`));
  await page.goto('/en/my-day');
  await expect(dayEntry(page, 'Order new chairs')).toHaveCount(0);
});

test('US-183 TC-591 My day and a card on a phone, in Arabic: nothing is wider than the screen', async ({
  browser,
}) => {
  const phone = await signedInContext(browser, {
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  const p = await phone.newPage();
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await p.goto('/en/my-day');
  await addEntry(p, 'Phone entry with a rather long title that has to wrap on a small screen');
  await expect(dayEntry(p, 'Phone entry')).toHaveCount(1);
  for (const view of ['list', 'day', 'week', 'month']) {
    await p.goto(`/ar/my-day?view=${view}`);
    await expect(p.getByRole('heading', { level: 1, name: ar.myDay.pageTitle })).toBeVisible();
    expect(await fits(), view).toBe(true);
    await expectNoSeriousA11yViolations(p);
  }
  await p.goto(`/ar/chat/${threadId}`);
  await expect(p.getByTestId('day-card').first()).toBeVisible();
  expect(await fits()).toBe(true);
  await p.goto('/en/my-day');
  await p.getByRole('button', { name: /^Delete: Phone entry/ }).click();
  await expect(dayEntry(p, 'Phone entry')).toHaveCount(0);
  await phone.close();
});
