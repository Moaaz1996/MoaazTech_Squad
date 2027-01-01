import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import { expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * CR-042: Home with facts (US-181, TC-588), actions on the conversation card and numbered pages (US-182, TC-589, TC-590).
 * The conversations are seeded by SQL (as many API calls would reach the limit per minute) and removed at the end.
 */
test.describe.configure({ mode: 'serial' });

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const SEEDED = 43;

let context: BrowserContext;
let page: Page;
const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${E2E.dbPort}/postgres`, { max: 1 });

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
  // Newest first: "Paged 01" is the newest, one minute apart, all newer than what other tests left.
  await sql`insert into public.thread (account_id, owner_user_id, title, last_message_at, created_at)
    select a.account_id, a.user_id, 'Paged ' || lpad(g::text, 2, '0'), now() + interval '2 hours' - g * interval '1 minute', now()
    from (select account_id, user_id from public.membership
          where user_id = (select id from public.app_user where email = ${E2E.ownerEmail}) limit 1) a,
         generate_series(1, ${SEEDED}) g`;
  await sql`insert into public.message (account_id, owner_user_id, thread_id, author_type, agent_id, channel, content, status, created_at)
    select t.account_id, t.owner_user_id, t.id, 'agent', x.id, 'web', 'text', 'complete', now()
    from public.thread t, lateral (select id from public.agent where account_id = t.account_id and enabled order by slug limit 6) x
    where t.title = 'Paged 02'`;
});
test.afterAll(async () => {
  await sql`delete from public.thread where title like 'Paged %'`;
  await sql.end();
  await context.close();
});

const row = (p: Page, title: string) => p.getByRole('listitem').filter({ hasText: title });
const button = (p: Page, text: string, title: string) =>
  p.getByRole('button', { name: text.replace('{title}', title), exact: true });
const pages = (p: Page) => p.getByTestId('pagination');

test('US-182 TC-590 RULE-188 page numbers stay in the address; reload and Back keep the page; a far page is the last one', async () => {
  await page.goto('/en/chat');
  const list = page.getByTestId('thread-list');
  await expect(list).toContainText('Paged 01');
  await expect(pages(page).getByRole('button', { name: 'Page 1', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(pages(page).getByRole('button', { name: en.ui.previousPage })).toBeDisabled();
  await expectNoSeriousA11yViolations(page);
  await pages(page).getByRole('button', { name: 'Page 2', exact: true }).click();
  await expect(list).toContainText('Paged 21');
  await expect(list).not.toContainText('Paged 01');
  await expect(page).toHaveURL(/\/en\/chat\?page=2$/);
  await page.reload();
  await expect(list).toContainText('Paged 21');
  await list.getByRole('link', { name: /Paged 21/ }).click();
  await expect(page).toHaveURL(/\/en\/chat\/[0-9a-f-]{36}/);
  await page.goBack();
  await expect(list).toContainText('Paged 21');

  await page.getByRole('searchbox').fill('Paged');
  await page.getByRole('button', { name: en.chat.searchButton }).click();
  await expect(page.getByTestId('list-total')).toHaveText(`${SEEDED} conversations`);
  await expect(pages(page).getByRole('button', { name: /^Page \d+$/ })).toHaveCount(3);
  await page.goto('/en/chat?q=Paged&page=99'); // EC-377
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(page).toHaveURL(/q=Paged&page=3$/);
});

test('US-182 TC-590 RULE-187 EC-376 a label for each agent, at most four and then a number', async () => {
  await page.goto('/en/chat');
  const labels = row(page, 'Paged 02').getByTestId('agent-labels');
  await expect(labels).toContainText('+2');
  await expect(row(page, 'Paged 01').getByTestId('agent-labels')).toHaveCount(0);
});

test('US-182 TC-589 RULE-186 archive and back to active, Trash, Undo, delete one and empty the Trash of conversations', async () => {
  await page.goto('/en/chat');
  const list = page.getByTestId('thread-list');
  const dialog = page.getByTestId('confirm-dialog');
  await button(page, en.chat.archiveItem, 'Paged 01').click();
  await expect(row(page, 'Paged 01')).toHaveCount(0);
  await page.getByRole('button', { name: en.ui.undo }).click();
  await expect(list).toContainText('Paged 01');
  await button(page, en.chat.archiveItem, 'Paged 01').click();
  await expect(row(page, 'Paged 01')).toHaveCount(0);
  await page.getByRole('tab', { name: en.chat.tabArchived }).click();
  await button(page, en.chat.unarchiveItem, 'Paged 01').click();
  await expect(row(page, 'Paged 01')).toHaveCount(0);
  await page.getByRole('tab', { name: en.chat.tabActive }).click();
  await expect(list).toContainText('Paged 01');

  await button(page, en.chat.toTrashItem, 'Paged 01').click();
  await expect(row(page, 'Paged 01')).toHaveCount(0);
  await page.getByRole('button', { name: en.ui.undo }).click();
  await expect(list).toContainText('Paged 01');

  // EC-375: another window moved it meanwhile.
  await sql`update public.thread set trashed_at = now() where title = 'Paged 03'`;
  await button(page, en.chat.archiveItem, 'Paged 03').click();
  await expect(page.getByRole('alert').filter({ hasText: en.chat.changedElsewhere })).toBeVisible();
  await expect(row(page, 'Paged 03')).toHaveCount(0);

  await sql`update public.thread set trashed_at = now() where title in ('Paged 04', 'Paged 05')`;
  const [note] = await sql`insert into public.note (account_id, owner_user_id, body, trashed_at)
    select account_id, owner_user_id, 'Paged note', now() from public.thread where title = 'Paged 06' returning id`;
  await page.getByRole('tab', { name: en.chat.tabTrash }).click();
  const trash = page.getByTestId('trash-list');
  await expect(trash).toContainText('Paged 04');
  await expect(trash).not.toContainText('Paged note');
  const remove = trash.getByRole('button', { name: /^Delete Paged 04/ });
  await remove.click();
  await expectNoSeriousA11yViolations(page);
  await dialog.getByRole('button', { name: en.ui.cancel }).click();
  await expect(trash).toContainText('Paged 04');
  await remove.click();
  await dialog.getByRole('button', { name: en.trash.delete }).click();
  await expect(trash).not.toContainText('Paged 04');
  await page.getByRole('button', { name: en.trash.emptyTrash }).click();
  await dialog.getByRole('button', { name: en.trash.emptyTrash }).click();
  await expect(trash).toBeHidden();
  expect(
    await sql`select id from public.thread where title in ('Paged 03', 'Paged 04', 'Paged 05')`,
  ).toHaveLength(0);
  expect(await sql`select id from public.note where id = ${note!.id as string}`).toHaveLength(1);
  await sql`delete from public.note where id = ${note!.id as string}`;
});

test('US-182 TC-589 on a phone the actions are a menu, in Arabic, and nothing scrolls sideways', async ({
  browser,
}) => {
  const phone = await signedInContext(browser, PHONE);
  const p = await phone.newPage();
  await p.goto('/ar/chat');
  const actions = button(p, ar.chat.actionsItem, 'Paged 06');
  await actions.click();
  const menu = p.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveCount(3);
  await expectNoSeriousA11yViolations(p);
  await p.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(actions).toBeFocused();
  await actions.click();
  await menu.getByRole('menuitem', { name: ar.chat.archive }).click();
  await expect(row(p, 'Paged 06')).toHaveCount(0);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await p.goto('/ar');
  await expect(p.getByTestId('home-chart')).toBeVisible();
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectNoSeriousA11yViolations(p);
  await phone.close();
});

test('US-181 TC-588 RULE-185 Home shows the day, what waits, the numbers of the week, the chart, the agents and the plan', async () => {
  await sql`insert into public.task (account_id, owner_user_id, title, status, due_at)
    select account_id, owner_user_id, 'Paged late', 'todo', now() - interval '3 days' from public.thread where title = 'Paged 07'`;
  await page.goto('/en');
  for (const part of ['home-today', 'home-waiting', 'home-week', 'home-answers', 'home-busiest', 'home-plan'])
    await expect(page.getByTestId(part)).toBeVisible();
  await expect(page.getByTestId('home-waiting').getByRole('link', { name: /late task/ })).toHaveAttribute(
    'href',
    '/en/coordinator/tasks',
  );
  const [count] = await sql`select count(*)::int as n from public.message
    where author_type = 'agent' and status = 'complete' and created_at > now() - interval '6 days'
      and owner_user_id = (select owner_user_id from public.thread where title = 'Paged 07')`;
  await expect(page.getByTestId('home-stat-answers').locator('dd').first()).toContainText(String(count!.n));
  const bars = page.getByTestId('home-chart').getByRole('listitem');
  await expect(bars).toHaveCount(14);
  expect(Number(await bars.last().getAttribute('data-value'))).toBeGreaterThanOrEqual(6);
  await expectNoSeriousA11yViolations(page);
  await sql`delete from public.task where title = 'Paged late'`;
});
