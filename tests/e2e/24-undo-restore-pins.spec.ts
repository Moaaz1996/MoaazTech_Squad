import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test';
import postgres from 'postgres';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { E2E } from './support/config';
import {
  addEntry,
  dayEntry,
  confirmInDialog,
  expectNoSeriousA11yViolations,
  signedInContext,
} from './support/helpers';

/**
 * CR-012 build part 2: Undo after Move to Trash or Delete (FR-104, US-067: TC-256..TC-263, ADR-021), restore several
 * Trash items (FR-107, US-068: TC-264..TC-266) and pinned conversations (FR-108, US-069: TC-267, TC-268). Shared
 * owner state: every test leaves no pinned conversation behind.
 */
test.describe.configure({ mode: 'serial' });

const DESKTOP = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser, DESKTOP);
  page = await context.newPage();
});
test.afterAll(async () => {
  await context.close();
});

/** Same-origin API call from the signed-in page (the session cookie is Secure, so the browser sends it). */
async function api<T = unknown>(
  p: Page,
  path: string,
  init?: { method: string; body?: unknown },
): Promise<{ status: number; body: T }> {
  if (p.url() === 'about:blank') await p.goto('/en'); // a same-origin page to call from
  // The fake stack serves one PGlite instance to every connection: let the page's own requests finish first.
  await p.waitForLoadState('networkidle');
  return p.evaluate(
    async ({ path, init }) => {
      const res = await fetch(`/api/v1${path}`, {
        method: init?.method ?? 'GET',
        headers: {
          'content-type': 'application/json',
          'x-account-id':
            document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
          'x-requested-with': 'msq',
          'idempotency-key': crypto.randomUUID(),
        },
        body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      });
      const text = await res.text();
      return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
    },
    { path, init },
  );
}

const newThread = async (title: string) =>
  (await api<{ id: string }>(page, '/threads', { method: 'POST', body: { title } })).body.id;
const newTask = async (title: string) =>
  (await api<{ id: string }>(page, '/tasks', { method: 'POST', body: { title } })).body.id;

async function unpinAll(p: Page) {
  for (const status of ['active', 'archived']) {
    const { body } = await api<{ items: { id: string; pinned: boolean }[] }>(
      p,
      `/threads?status=${status}&limit=100`,
    );
    for (const t of body.items.filter((x) => x.pinned))
      await api(p, `/threads/${t.id}`, { method: 'PATCH', body: { pinned: false } });
  }
}

async function newTrackingTask(topic: string): Promise<string> {
  const agents = (await api<{ id: string; slug: string | null }[]>(page, '/agents')).body;
  const legal = agents.find((a) => a.slug === 'legal')!;
  const res = await api<{ id: string }>(page, '/scheduled-tasks', {
    method: 'POST',
    body: { agentId: legal.id, topic, frequency: 'daily', localTime: '07:00', channels: ['in_app'] },
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

/** Whether the tracking task still exists (API-063 lists every task). */
async function hasTask(id: string): Promise<boolean> {
  return (await api<{ id: string }[]>(page, '/scheduled-tasks')).body.some((t) => t.id === id);
}

const toast = (p: Page) => p.getByTestId('toast');
const undoButton = (p: Page) => toast(p).getByRole('button', { name: en.ui.undo, exact: true });

/** Records the DELETE requests the page sends to a path. */
function deletesTo(p: Page, path: RegExp): Request[] {
  const seen: Request[] = [];
  p.on('request', (r) => {
    if (r.method() === 'DELETE' && path.test(new URL(r.url()).pathname)) seen.push(r);
  });
  return seen;
}

// --- Undo (US-067) ------------------------------------------------------------------------------------------

test('US-067 FR-104 TC-256 Undo after moving a conversation to the Trash brings it back to the chat list', async () => {
  const id = await newThread('Undo me conversation');
  await page.goto(`/en/chat/${id}`);
  await page.getByRole('button', { name: en.chat.delete }).click();
  await confirmInDialog(page, en.chat.delete); // D-7: the confirm dialog stays
  await expect(page).toHaveURL(/\/en\/chat$/);
  await expect(toast(page).getByRole('status')).toHaveText(en.ui.movedToTrash);
  await expect(page.getByTestId('thread-list')).not.toContainText('Undo me conversation');
  await undoButton(page).click();
  await expect(toast(page).getByRole('status')).toHaveText(en.chat.restored);
  await expect(page.getByTestId('thread-list')).toContainText('Undo me conversation');
  // Focus goes to the list heading (design-system.md §8.1).
  await expect(page.locator('#chat-title')).toBeFocused();
  const trash = await api<{ items: { id: string }[] }>(page, '/trash?limit=100');
  expect(trash.body.items.map((i) => i.id)).not.toContain(id);
});

test('US-067 FR-104 TC-257 Undo after Move to Trash for a task and a knowledge item', async () => {
  // Task
  await page.goto('/en/my-day');
  await addEntry(page, 'Undo task TC-257');
  const task = dayEntry(page, 'Undo task TC-257');
  await task.getByRole('button', { name: 'Delete: Undo task TC-257' }).click();
  await expect(toast(page).getByRole('status')).toHaveText(en.myDay.deleted);
  await expect(task).toHaveCount(0);
  await undoButton(page).click();
  await expect(toast(page).getByRole('status')).toHaveText(en.myDay.restored);
  await expect(task).toHaveCount(1);

  // Knowledge item
  const created = await api<{ id: string }>(page, '/kb/items', {
    method: 'POST',
    body: { title: 'Undo item TC-257', body: 'Undo knowledge body TC-257', scope: 'shared' },
  });
  expect(created.status).toBe(201);
  await page.goto('/en/knowledge/items');
  const item = page.locator('li', { hasText: 'Undo item TC-257' });
  await item.getByRole('button', { name: en.kb.delete }).click();
  await confirmInDialog(page, en.kb.delete);
  await expect(toast(page).getByRole('status')).toHaveText(en.kb.deleted);
  await undoButton(page).click();
  await expect(toast(page).getByRole('status')).toHaveText(en.kb.restored);
  const live = await api<{ items: { id: string }[] }>(page, '/kb/items?limit=100');
  expect(live.body.items.map((i) => i.id)).toContain(created.body.id);
  await api(page, `/kb/items/${created.body.id}`, { method: 'DELETE' });
});

test('US-188 TC-600 a list that the browser holds as a whole: pages, rows and the address', async () => {
  const before = (await api<unknown[]>(page, '/scheduled-tasks')).body.length;
  const ids: string[] = [];
  while (before + ids.length < 12) ids.push(await newTrackingTask(`Page ${ids.length + 1}`));
  await page.goto('/en/scheduled-tasks');
  const items = page.getByTestId('tracking-item');
  const rows = page.getByTestId('rows-per-page');
  await expect(rows).toHaveValue('20');
  await expect(items).toHaveCount(before + ids.length);
  await rows.selectOption('10');
  await expect(items).toHaveCount(10);
  const second = page.getByTestId('pagination').getByRole('button', { name: 'Page 2', exact: true });
  await second.click();
  await expect(page).toHaveURL(/page=2/);
  await expect(items).toHaveCount(before + ids.length - 10);
  await page.reload();
  await expect(rows).toHaveValue('10');
  await expect(second).toHaveAttribute('aria-current', 'page');
  await expectNoSeriousA11yViolations(page);
  await rows.selectOption('20');
  await expect(items).toHaveCount(before + ids.length);
  for (const id of ids) await api(page, `/scheduled-tasks/${id}`, { method: 'DELETE' });
});

test('US-067 TC-258 Undo of a permanent delete sends nothing: the tracking task and its schedule are unchanged', async () => {
  const id = await newTrackingTask('Undo tracking TC-258');
  await page.goto('/en/scheduled-tasks');
  const deletes = deletesTo(page, /\/api\/v1\/scheduled-tasks\//);
  const item = page.getByTestId('tracking-item').filter({ hasText: 'Undo tracking TC-258' });
  await item.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(page, en.tracking.delete);
  await expect(item).toHaveCount(0); // hidden at once
  await expect(toast(page).getByRole('status')).toHaveText(en.tracking.deleted);
  await page.waitForTimeout(3_000);
  await undoButton(page).click();
  await expect(item).toHaveCount(1);
  await page.waitForTimeout(7_000); // past the toast's time: still nothing sent
  expect(deletes).toHaveLength(0);
  const tasks = (await api<{ id: string; localTime: string }[]>(page, '/scheduled-tasks')).body;
  expect(tasks.find((t) => t.id === id)).toMatchObject({ id, localTime: '07:00' });
});

test('US-067 TC-259 without Undo the delete is sent 6 s after the toast closes; hover pauses it', async () => {
  const id = await newTrackingTask('Wait tracking TC-259');
  await page.goto('/en/scheduled-tasks');
  const deletes = deletesTo(page, /\/api\/v1\/scheduled-tasks\//);
  const item = page.getByTestId('tracking-item').filter({ hasText: 'Wait tracking TC-259' });
  await item.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(page, en.tracking.delete);
  await toast(page).hover();
  await page.waitForTimeout(8_000);
  expect(deletes).toHaveLength(0); // paused while hovered
  await expect(toast(page)).toHaveAttribute('data-open', 'true');
  await page.mouse.move(5, 5);
  const sent = await page.waitForRequest(
    (r) => r.method() === 'DELETE' && r.url().endsWith(`/scheduled-tasks/${id}`),
    { timeout: 9_000 },
  );
  expect((await sent.response())?.status()).toBe(204);
  expect(await hasTask(id)).toBe(false);
  await expect(item).toHaveCount(0);
});

test('US-067 EC-081 TC-260 leaving the page sends the delete at once (with the CSRF header); offline deletes nothing', async ({
  browser,
}) => {
  // 1. Another page in the app within 2 s.
  const taskId = await newTrackingTask('Leave tracking TC-260');
  await page.goto('/en/scheduled-tasks');
  const item = page.getByTestId('tracking-item').filter({ hasText: 'Leave tracking TC-260' });
  await item.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(page, en.tracking.delete);
  const sent = page.waitForRequest(
    (r) => r.method() === 'DELETE' && r.url().endsWith(`/scheduled-tasks/${taskId}`),
  );
  await page.getByRole('link', { name: en.nav.myDay }).first().click();
  const request = await sent;
  expect(request.headers()['x-requested-with']).toBe('msq');
  await expect.poll(() => hasTask(taskId)).toBe(false);

  // 2. The tab is closed within 2 s (pagehide, keep-alive request).
  const closedId = await newTrackingTask('Closed tracking TC-260');
  const tab = await context.newPage();
  await tab.goto('/en/scheduled-tasks');
  await tab.waitForLoadState('networkidle');
  const closing = tab.getByTestId('tracking-item').filter({ hasText: 'Closed tracking TC-260' });
  await closing.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(tab, en.tracking.delete);
  await expect(closing).toHaveCount(0); // hidden at once
  await tab.close({ runBeforeUnload: true });
  await expect.poll(() => hasTask(closedId), { timeout: 15_000 }).toBe(false);

  // 3. Offline: the delete cannot be sent, nothing is deleted, the task shows on the next visit.
  const offlineId = await newTrackingTask('Offline tracking TC-260');
  const offline = await signedInContext(browser, DESKTOP);
  const op = await offline.newPage();
  await op.goto('/en/scheduled-tasks');
  await op.waitForLoadState('networkidle');
  await offline.setOffline(true);
  const row = op.getByTestId('tracking-item').filter({ hasText: 'Offline tracking TC-260' });
  await row.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(op, en.tracking.delete);
  await expect(row).toHaveCount(0);
  await op.getByTestId('toast').getByRole('button', { name: en.ui.dismiss }).click(); // sends: fails offline
  await expect(op.getByTestId('toast').getByRole('alert')).toContainText(en.ui.undoSendFailed);
  await expect(row).toHaveCount(1); // shown again
  await op.close({ runBeforeUnload: true });
  await offline.close();
  expect(await hasTask(offlineId)).toBe(true);
  await page.goto('/en/scheduled-tasks');
  await expect(page.getByTestId('tracking-item').filter({ hasText: 'Offline tracking TC-260' })).toHaveCount(
    1,
  );
  await api(page, `/scheduled-tasks/${offlineId}`, { method: 'DELETE' });
});

test('US-067 EC-082 TC-261 a second deletion closes the first Undo and sends its delete', async () => {
  const a = await newTrackingTask('First tracking TC-261');
  const b = await newTrackingTask('Second tracking TC-261');
  await page.goto('/en/scheduled-tasks');
  const rowA = page.getByTestId('tracking-item').filter({ hasText: 'First tracking TC-261' });
  const rowB = page.getByTestId('tracking-item').filter({ hasText: 'Second tracking TC-261' });
  await rowA.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(page, en.tracking.delete);
  const sentA = page.waitForRequest(
    (r) => r.method() === 'DELETE' && r.url().endsWith(`/scheduled-tasks/${a}`),
  );
  await rowB.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(page, en.tracking.delete);
  expect((await (await sentA).response())?.status()).toBe(204); // A sent when B was deleted
  await undoButton(page).click(); // only B can be undone
  await expect(rowB).toHaveCount(1);
  await expect(rowA).toHaveCount(0);
  expect(await hasTask(b)).toBe(true);

  // A note moved to the Trash, then a permanent delete: the note stays restorable from the Trash.
  const noteId = await newTask('Restorable note TC-261');
  await page.goto('/en/my-day');
  await page.getByRole('button', { name: 'Delete: Restorable note TC-261' }).click();
  await expect(toast(page).getByRole('status')).toHaveText(en.myDay.deleted);
  await page.goto('/en/scheduled-tasks'); // the Trash Undo has nothing to send
  await rowB.getByRole('button', { name: en.tracking.delete }).click();
  await confirmInDialog(page, en.tracking.delete);
  await toast(page).getByRole('button', { name: en.ui.dismiss }).click();
  await expect.poll(() => hasTask(b)).toBe(false);
  const trash = await api<{ items: { id: string }[] }>(page, '/trash?limit=100');
  expect(trash.body.items.map((i) => i.id)).toContain(noteId);
});

test('US-067 EC-080 TC-262 Undo of a knowledge file whose name was taken asks Replace or Cancel', async () => {
  const name = 'TC-262 BA_SKILL.md';
  await page.goto('/en/knowledge');
  const upload = (p: Page, text: string) =>
    p
      .getByTestId('upload-knowledge')
      .setInputFiles({ name, mimeType: 'text/markdown', buffer: Buffer.from(text) });
  const rows = (p: Page) => p.getByTestId('documents').locator('li', { hasText: name });
  await upload(page, 'First version.');
  await expect(rows(page).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
  await rows(page).getByRole('button', { name: en.knowledgeFiles.delete }).click();
  await confirmInDialog(page, en.knowledgeFiles.delete);
  await undoButton(page).focus(); // focus keeps the toast open (WCAG 2.2.1)

  const second = await context.newPage();
  await second.goto('/en/knowledge');
  await upload(second, 'Second version.');
  await expect(rows(second).getByTestId('file-status')).toHaveAttribute('data-status', 'ready');
  await second.close();

  await page.bringToFront();
  await expect(undoButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByTestId('name-conflict');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: en.nameConflict.cancel }).click();
  await page.reload(); // the file uploaded in the second tab
  await expect(rows(page)).toHaveCount(1);
  await page.goto('/en/knowledge/trash');
  await expect(page.getByTestId('trash-list')).toContainText(name); // Cancel leaves it in the Trash
});

test('US-067 NFR-009 TC-263 the Undo toast: keyboard, announced, paused while focused, axe in both themes', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/my-day');
  for (const text of ['Keyboard entry A', 'Keyboard entry B']) {
    await addEntry(page, text);
    await expect(dayEntry(page, text)).toHaveCount(1);
  }
  const remove = page.getByRole('button', { name: 'Delete: Keyboard entry A' });
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(toast(page).getByRole('status')).toHaveText(en.myDay.deleted);
  const animation = await toast(page).evaluate((el) => getComputedStyle(el).animationDuration);
  expect(Number.parseFloat(animation)).toBeLessThanOrEqual(0.01);
  await undoButton(page).focus();
  await page.waitForTimeout(7_000); // focus stops the timer
  await expect(undoButton(page)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await undoButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(dayEntry(page, 'Keyboard entry A')).toHaveCount(1);
  await expect(page.locator('#my-day-list')).toBeFocused();

  // Space works too.
  await page.getByRole('button', { name: 'Delete: Keyboard entry B' }).click();
  await undoButton(page).focus();
  await page.keyboard.press('Space');
  await expect(dayEntry(page, 'Keyboard entry B')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: null });

  // Arabic: «تراجع».
  await page.goto('/ar/my-day');
  await page
    .getByRole('button', { name: ar.myDay.deleteName.replace('{title}', 'Keyboard entry B') })
    .click();
  await expect(page.getByTestId('toast').getByRole('button', { name: ar.ui.undo })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

// --- Restore several (US-068) -----------------------------------------------------------------------------

test('US-068 FR-107 TC-264 TC-265 tick five items and restore them in one call; problems are listed', async () => {
  const notes = [await newTask('Bulk note 1'), await newTask('Bulk note 2'), await newTask('Bulk note 3')];
  const threads = [await newThread('Bulk chat 1'), await newThread('Bulk chat 2')];
  const gone = await newTask('Bulk note restored elsewhere');
  for (const id of [...notes, gone]) await api(page, `/tasks/${id}`, { method: 'DELETE' });
  for (const id of threads) await api(page, `/threads/${id}`, { method: 'DELETE' });

  await page.goto('/en/trash');
  const calls: Request[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/v1/trash/restore')) calls.push(r);
  });
  const bar = page.getByTestId('trash-selection-bar');
  await expect(
    bar.getByRole('button', { name: en.trash.restoreSelected.replace('{count}', '0') }),
  ).toBeDisabled();
  const titles = ['Bulk note 1', 'Bulk note 2', 'Bulk note 3', 'Bulk chat 1', 'Bulk chat 2'];
  for (const title of titles) await page.getByRole('checkbox', { name: `Select ${title}` }).check();
  await expect(page.getByTestId('selected-count')).toHaveText('5 selected');
  await bar.getByRole('button', { name: 'Restore selected (5)' }).click();
  await expect(toast(page).getByRole('status')).toHaveText('5 items restored');
  expect(calls).toHaveLength(1);
  for (const title of titles) await expect(page.getByTestId('trash-list')).not.toContainText(title);
  await expect(page.getByTestId('selected-count')).toHaveText('0 selected');

  // EC-085: one item is restored on another device meanwhile; it is reported and stays ticked.
  const keep = await newTask('Bulk note survivor');
  await api(page, `/tasks/${keep}`, { method: 'DELETE' });
  await page.reload();
  await page.getByRole('checkbox', { name: 'Select Bulk note restored elsewhere' }).check();
  await page.getByRole('checkbox', { name: 'Select Bulk note survivor' }).check();
  await api(page, `/trash/task/${gone}/restore`, { method: 'POST' });
  await bar.getByRole('button', { name: 'Restore selected (2)' }).click();
  const alert = page.getByTestId('not-restored');
  await expect(alert).toHaveAttribute('role', 'alert');
  await expect(alert).toContainText(`Bulk note restored elsewhere: ${en.trash.reason_not_found}`);
  await expect(toast(page).getByRole('status')).toHaveText('1 item restored');
  await expect(page.getByRole('checkbox', { name: 'Select Bulk note restored elsewhere' })).toBeChecked();
  await expectNoSeriousA11yViolations(page);
  for (const id of [...notes, gone, keep]) await api(page, `/tasks/${id}`, { method: 'DELETE' });
});

test('US-177 TC-584 delete one item for good: Cancel keeps it, the question names it, a restored one is told (EC-365)', async () => {
  const [first, second] = [await newTask('For good 1'), await newTask('For good 2')];
  for (const id of [first, second]) await api(page, `/tasks/${id}`, { method: 'DELETE' });
  await page.goto('/en/trash');
  const list = page.getByTestId('trash-list');
  const button = (title: string) => page.getByRole('button', { name: `Delete ${title}` });
  const dialog = page.getByTestId('confirm-dialog');
  await button('For good 1').click();
  await expect(dialog).toContainText('For good 1 and its files are deleted at once. This cannot be undone.');
  await dialog.getByRole('button', { name: en.ui.cancel }).click();
  await expect(list).toContainText('For good 1');
  await button('For good 1').click();
  await expectNoSeriousA11yViolations(page);
  await dialog.getByRole('button', { name: en.trash.delete }).click();
  await expect(page.getByText('Deleted: For good 1')).toBeVisible();
  await expect(list).not.toContainText('For good 1');
  expect((await api(page, `/trash/task/${first}/restore`, { method: 'POST' })).status).toBe(404);
  await api(page, `/trash/task/${second}/restore`, { method: 'POST' }); // in another window
  await button('For good 2').click();
  await dialog.getByRole('button', { name: en.trash.delete }).click();
  await expect(page.getByText(en.trash.deleteGone.replace('{title}', 'For good 2'))).toBeVisible();
  await expect(list).not.toContainText('For good 2');
  await api(page, `/tasks/${second}`, { method: 'DELETE' });
});

test('US-179 TC-586 delete the ticked items, then empty the Trash with more items than one page shows', async () => {
  const names = ['Several 1', 'Several 2', 'Several 3'];
  const ids: string[] = [];
  for (const name of names) ids.push(await newTask(name));
  for (const id of ids) await api(page, `/tasks/${id}`, { method: 'DELETE' });
  await page.goto('/en/trash');
  const list = page.getByTestId('trash-list');
  const bar = page.getByTestId('trash-selection-bar');
  const dialog = page.getByTestId('confirm-dialog');
  await expect(bar.getByRole('button', { name: 'Delete selected (0)' })).toBeDisabled();
  for (const name of names.slice(0, 2)) await page.getByRole('checkbox', { name: `Select ${name}` }).check();
  await bar.getByRole('button', { name: 'Delete selected (2)' }).click();
  await expect(dialog).toContainText('Delete 2 items?');
  await dialog.getByRole('button', { name: en.ui.cancel }).click();
  await expect(list).toContainText('Several 1');
  await bar.getByRole('button', { name: 'Delete selected (2)' }).click();
  await expectNoSeriousA11yViolations(page);
  await dialog.getByRole('button', { name: en.trash.delete }).click();
  await expect(toast(page).getByRole('status')).toHaveText('2 items deleted');
  await expect(list).not.toContainText('Several 1');
  await expect(list).toContainText('Several 3');

  // 52 more, seeded directly: as many API calls would reach the limit of requests per minute.
  const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${E2E.dbPort}/postgres`, { max: 1 });
  try {
    await sql`insert into public.task (account_id, owner_user_id, title, trashed_at)
      select account_id, owner_user_id, 'Many ' || g, trashed_at from public.task, generate_series(1, 52) g
      where id = ${ids[2]!}`;
  } finally {
    await sql.end();
  }
  await page.reload();
  const shown = await list.locator('li').count();
  const answer = await api<{ items: unknown[] }>(page, '/trash?limit=100');
  const total = answer.body.items.length;
  expect(total).toBeGreaterThan(shown);
  const empty = page.getByRole('button', { name: en.trash.emptyTrash });
  await empty.click();
  await expect(dialog).toContainText(`All ${total} items and their files are deleted at once.`);
  // EC-371: the storage fails for one item; it stays and is named, and the next try works.
  await page.route('**/api/v1/trash/delete', async (route) => {
    const res = await route.fetch({
      postData: {
        items: (route.request().postDataJSON() as { items: { id: string }[] }).items.filter(
          (i) => i.id !== ids[2],
        ),
      },
    });
    const body = (await res.json()) as { results: unknown[] };
    const sent = (route.request().postDataJSON() as { items: { type: string; id: string }[] }).items;
    const failed = sent.filter((i) => i.id === ids[2]).map((i) => ({ ...i, status: 'failed' }));
    await route.fulfill({ response: res, json: { ...body, results: [...body.results, ...failed] } });
  });
  await dialog.getByRole('button', { name: en.trash.emptyTrash }).click();
  await expect(page.getByTestId('not-deleted')).toContainText('Several 3');
  await expect(list.locator('li')).toHaveCount(1);
  await page.unroute('**/api/v1/trash/delete');
  await empty.click();
  await dialog.getByRole('button', { name: en.trash.emptyTrash }).click();
  await expect(page.getByText(en.trash.empty)).toBeVisible();
  await expect(empty).toHaveCount(0);
  expect((await api<{ items: unknown[] }>(page, '/trash')).body.items).toEqual([]);
});

test('US-068 NFR-009 TC-266 select all on this page; the header box is mixed; Arabic and phone width pass axe', async ({
  browser,
}) => {
  const ids = [await newTask('Select all A'), await newTask('Select all B')];
  for (const id of ids) await api(page, `/tasks/${id}`, { method: 'DELETE' });
  await page.goto('/en/trash');
  const all = page.getByRole('checkbox', { name: en.trash.selectAll });
  const total = await page.getByTestId('trash-list').locator('li').count();
  await all.check();
  const expected = Math.min(total, 50);
  await expect(page.getByTestId('selected-count')).toHaveText(`${expected} selected`);
  await expect(page.getByRole('button', { name: `Restore selected (${expected})` })).toBeEnabled();
  await page.getByRole('checkbox', { name: 'Select Select all A' }).uncheck();
  expect(await all.evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(true);
  await all.click(); // a mixed box selects the whole page again
  await expect(page.getByTestId('selected-count')).toHaveText(`${expected} selected`);
  await all.uncheck();
  await expect(page.getByTestId('selected-count')).toHaveText('0 selected');

  const phone = await signedInContext(browser, PHONE);
  const p = await phone.newPage();
  await p.goto('/ar/trash');
  await expect(p.locator('html')).toHaveAttribute('dir', 'rtl');
  await p.getByRole('checkbox', { name: ar.trash.selectItem.replace('{title}', 'Select all A') }).check();
  await expect(
    p.getByRole('button', { name: ar.trash.restoreSelected.replace('{count}', '1') }),
  ).toBeEnabled();
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectNoSeriousA11yViolations(p);
  await phone.close();
});

// --- Pinned conversations (US-069) -------------------------------------------------------------------------

test('US-069 FR-108 TC-267 pinned conversations come first, most recently pinned on top, on every device', async ({
  browser,
}) => {
  await unpinAll(page);
  const a = await newThread('Pin A conversation');
  const b = await newThread('Pin B conversation');
  await newThread('Pin C conversation');
  await page.goto('/en/chat');
  const pin = (title: string) =>
    page.getByRole('button', { name: en.chat.pinItem.replace('{title}', title), exact: true });
  await pin('Pin A conversation').click();
  await expect(toast(page).getByRole('status')).toHaveText(en.chat.pinnedToast);
  await pin('Pin B conversation').click();
  const section = page.getByTestId('pinned-section');
  await expect(section.getByRole('heading', { name: 'Pinned (2 of 10)' })).toBeVisible();
  await expect(section).toContainText(en.chat.pinnedHint.replace('{max}', '10')); // kept after the retention period
  await expect(page.getByTestId('pinned-list').locator('li')).toHaveText([
    /Pin B conversation/,
    /Pin A conversation/,
  ]);
  await expect(page.getByTestId('thread-list')).not.toContainText('Pin A conversation');
  await expect(
    page.getByRole('button', { name: en.chat.unpinItem.replace('{title}', 'Pin A conversation') }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expectNoSeriousA11yViolations(page);

  // A second browser shows the same order (API-034 pinnedAt).
  const other = await signedInContext(browser, PHONE);
  const p = await other.newPage();
  await p.goto('/ar/chat');
  await expect(p.getByTestId('pinned-list').locator('li')).toHaveText([
    /Pin B conversation/,
    /Pin A conversation/,
  ]);
  await expect(p.getByTestId('pinned-section')).toContainText(ar.chat.pinnedHint.replace('{max}', '10'));
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectNoSeriousA11yViolations(p);
  await other.close();

  // Search keeps its order and marks the pinned ones.
  await page.getByRole('searchbox').fill('Pin');
  await page.getByRole('button', { name: en.chat.searchButton }).click();
  await expect(page.getByTestId('pinned-section')).toHaveCount(0);
  await expect(page.getByTestId('thread-list').getByTestId('pin-mark')).toHaveCount(2);

  // The thread page: Unpin, with the chip.
  await page.goto(`/en/chat/${a}`);
  await expect(page.getByTestId('thread-pin')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('thread-pin').click();
  await expect(page.getByTestId('thread-pin')).toHaveText(en.chat.pin);
  await page.goto('/en/chat');
  await expect(page.getByTestId('pinned-list').locator('li')).toHaveText([/Pin B conversation/]);
  await api(page, `/threads/${b}`, { method: 'PATCH', body: { pinned: false } });
});

test('US-069 EC-084 TC-268 the 11th pin is refused with a clear message and nothing changes', async () => {
  await unpinAll(page);
  const ids: string[] = [];
  for (let i = 1; i <= 11; i += 1) ids.push(await newThread(`Limit chat ${String(i).padStart(2, '0')}`));
  for (const id of ids.slice(0, 10)) {
    expect((await api(page, `/threads/${id}`, { method: 'PATCH', body: { pinned: true } })).status).toBe(200);
  }
  await page.goto('/en/chat');
  await expect(page.getByTestId('pinned-list').locator('li')).toHaveCount(10);
  await page
    .getByRole('button', { name: en.chat.pinItem.replace('{title}', 'Limit chat 11'), exact: true })
    .click();
  await expect(page.getByRole('alert').filter({ hasText: en.errors.PIN_LIMIT_REACHED })).toHaveText(
    en.errors.PIN_LIMIT_REACHED,
  );
  await expect(page.getByTestId('pinned-list').locator('li')).toHaveCount(10);
  await expectNoSeriousA11yViolations(page);

  await page.goto('/ar/chat');
  await page
    .getByRole('button', { name: ar.chat.pinItem.replace('{title}', 'Limit chat 11'), exact: true })
    .click();
  await expect(page.getByRole('alert').filter({ hasText: ar.errors.PIN_LIMIT_REACHED })).toHaveText(
    ar.errors.PIN_LIMIT_REACHED,
  );

  // Clean up: no pins, the chats in the Trash.
  await unpinAll(page);
  for (const id of ids) await api(page, `/threads/${id}`, { method: 'DELETE' });
});
