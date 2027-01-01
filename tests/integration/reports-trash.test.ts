import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getReport } from '@/app/api/v1/daily-reports/[reportId]/route';
import { GET as exportReports } from '@/app/api/v1/daily-reports/export/route';
import { GET as listReports } from '@/app/api/v1/daily-reports/route';
import { POST as trashReports } from '@/app/api/v1/daily-reports/trash/route';
import { GET as listProposals } from '@/app/api/v1/kb/proposals/route';
import { POST as restoreOne } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { DELETE as deleteForGood } from '@/app/api/v1/trash/[itemType]/[itemId]/route';
import { POST as restoreMany } from '@/app/api/v1/trash/restore/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { setContainerForTests } from '@/app/_server/container';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import { withAccountContext } from '@/lib/db/context';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';
import { json, localAt, nextDay, resetSlice7, tickAt } from './support/slice7';

/** CR-044 (US-186; RULE-193..RULE-195, EC-390..EC-392): pages, export as PDF and the Trash of the daily reports. */
let app: TestApp;
let team: string;
let sara: string; // owner of the team
let ali: string; // member
const cookies = new Map<string, string>();

interface Report {
  id: string;
  reportDate: string;
  conversations: number;
  waiting?: number;
  coversFrom: string;
}
interface PageOf<T> {
  items: T[];
  paging?: { page: number; pages: number; total: number };
}

const rows = <T extends object = { id: string }>(sql: string, args: unknown[] = []) =>
  app.db.query<T>(sql, args);

async function signIn(userId: string): Promise<string> {
  const token = randomUUID() + randomUUID();
  await rows(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [team, userId, sha256Hex(token), app.clock.now()],
  );
  cookies.set(userId, `${SESSION_COOKIE}=${token}`);
  return userId;
}

const req = (who: string, method: string, path: string, body?: unknown) =>
  apiRequest(method, path, { cookie: cookies.get(who), account: team, body });
const list = async (who: string, query = '?page=1&limit=10') => {
  const res = await call(listReports, req(who, 'GET', `/daily-reports${query}`));
  expect(res.status).toBe(200);
  const body = await json<PageOf<Report>>(res);
  expect(contractErrorsForArray('DailyReport', body.items)).toEqual([]);
  return body;
};
const open = (who: string, id: string) =>
  call(getReport, req(who, 'GET', `/daily-reports/${id}`), { reportId: id });
const pdf = (who: string, ids: string[]) =>
  call(exportReports, req(who, 'GET', `/daily-reports/export?ids=${ids.join(',')}`));
const trash = (who: string, ids: string[]) =>
  call(trashReports, req(who, 'POST', '/daily-reports/trash', { ids }));
const inTrash = async (who: string) =>
  (
    await json<PageOf<{ id: string; type: string; title: string }>>(
      await call(listTrash, req(who, 'GET', '/trash?type=report')),
    )
  ).items;
const gone = (who: string, id: string) =>
  call(deleteForGood, req(who, 'DELETE', `/trash/report/${id}`), { itemType: 'report', itemId: id });

const BODY = `# Daily report

Since yesterday

## Conversations

- **Office lease** (Legal)
  - Notice period is 60 days.
- **Budget** (Finance)

## Tasks

- **Not a conversation**`;

/** `day` 1 is the newest. */
async function report(owner: string, day: number, content = BODY): Promise<string> {
  const to = new Date(app.clock.now().getTime() - day * 24 * 3_600_000);
  const [row] = await rows(
    `insert into public.daily_report (account_id, owner_user_id, report_date, kind, covers_from, covers_to, status, language, content, created_at)
     values ($1, $2, ($3::timestamptz)::date, 'on_demand', $3::timestamptz - interval '1 day', $3, 'sent', 'en', $4, $3) returning id`,
    [team, owner, to, content],
  );
  return row!.id;
}
const proposal = (owner: string, reportId: string, n: number) =>
  rows(
    `insert into public.proposal (account_id, owner_user_id, kind, origin, daily_report_id, number, text, scope, expires_at)
     values ($1, $2, 'kb_item', 'daily_report', $3, $4::int, 'Suggestion ' || $4::text, 'shared', now() + interval '300 days')`,
    [team, owner, reportId, n],
  );

beforeAll(async () => {
  app = await createTestApp({ SESSION_IDLE_MINUTES: '200000', SESSION_MAX_HOURS: '200000' });
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await signIn(app.owner.userId);
  ali = await signIn(await seedMember(app.pg, team, 'ali@example.test'));
});
afterAll(() => app.close());
beforeEach(async () => {
  setContainerForTests(app.container);
  await rows(`delete from public.proposal`);
  await rows(`delete from public.daily_report`);
});

describe('US-186 TC-595 the list of the reports (RULE-193)', () => {
  it('numbered pages, newest first, with the number of conversations and of waiting suggestions; own reports only', async () => {
    const ids: string[] = [];
    for (let day = 1; day <= 31; day += 1) ids.push(await report(sara, day));
    await report(ali, 1);
    await proposal(sara, ids[0]!, 1);
    await proposal(sara, ids[0]!, 2);
    const first = await list(sara);
    expect(first.paging).toEqual({ page: 1, pages: 4, total: 31 });
    expect(first.items.map((r) => r.id)).toEqual(ids.slice(0, 10));
    expect(first.items[0]).toMatchObject({ conversations: 2, waiting: 2 });
    expect(first.items[1]).toMatchObject({ waiting: 0 });
    // EC-395: a page that does not exist is the last one.
    const last = await list(sara, '?page=999&limit=100');
    expect(last.paging).toEqual({ page: 1, pages: 1, total: 31 });
    expect(last.items).toHaveLength(31);
    expect((await list(ali)).paging!.total).toBe(1);
    const both = await call(listReports, req(sara, 'GET', '/daily-reports?page=1&cursor=abc'));
    expect(both.status).toBe(400);
  });
});

describe('US-186 TC-596 reports as one PDF (API-282, RULE-194)', () => {
  it('one or several; a deleted one is counted as missing; more than 31 and reports of others are refused', async () => {
    const a = await report(sara, 2, '# تقرير يومي\n\nمنذ أمس\n\n## المحادثات\n\n- **عقد الإيجار** Lease 😀');
    const b = await report(sara, 1);
    const one = await pdf(sara, [b]);
    expect(one.status).toBe(200);
    expect(one.headers.get('content-type')).toBe('application/pdf');
    expect(one.headers.get('content-disposition')).toMatch(/filename="daily-report-\d{4}-\d\d-\d\d\.pdf"/u);
    expect(one.headers.get('cache-control')).toContain('no-store');
    expect(
      Buffer.from(await one.arrayBuffer())
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');

    const both = await pdf(sara, [b, a]);
    expect(both.headers.get('content-disposition')).toContain('daily-reports.pdf');
    expect(both.headers.get('x-missing-reports')).toBe('0');
    const pages = Buffer.from(await both.arrayBuffer())
      .toString('latin1')
      .match(/\/Type \/Page\b/gu);
    expect(pages).toHaveLength(2); // each report on a new page

    // EC-392
    await trash(sara, [a]);
    expect((await pdf(sara, [a, b])).headers.get('x-missing-reports')).toBe('1');
    expect((await pdf(sara, [a])).status).toBe(404);
    expect((await pdf(ali, [b])).status).toBe(404);
    expect(
      (
        await pdf(
          sara,
          Array.from({ length: 32 }, () => randomUUID()),
        )
      ).status,
    ).toBe(400);
    expect((await pdf(sara, ['x'])).status).toBe(400);
  });
});

describe('US-186 TC-597 reports through the Trash (API-283, RULE-195)', () => {
  it('to the Trash and back, also several; suggestions stay; nothing of a colleague', async () => {
    const a = await report(sara, 1);
    const b = await report(sara, 2);
    const other = await report(ali, 1);
    await proposal(sara, a, 1);
    const res = await trash(sara, [a, b, other]);
    expect(res.status).toBe(200);
    expect((await json<{ trashed: string[] }>(res)).trashed.sort()).toEqual([a, b].sort());
    expect((await list(sara)).items).toEqual([]);
    expect((await open(sara, a)).status).toBe(404); // EC-391
    expect((await open(ali, other)).status).toBe(200);
    expect((await trash(sara, [a])).status).toBe(404); // EC-392: already there
    expect((await trash(sara, [other])).status).toBe(404);
    expect(
      (
        await trash(
          sara,
          Array.from({ length: 51 }, () => randomUUID()),
        )
      ).status,
    ).toBe(400);
    const entries = await inTrash(sara);
    expect(contractErrorsForArray('TrashItem', entries)).toEqual([]);
    expect(entries.map((e) => e.type)).toEqual(['report', 'report']);
    expect(await inTrash(ali)).toEqual([]);

    const proposals = await call(listProposals, req(sara, 'GET', '/kb/proposals?page=1'));
    expect((await json<PageOf<unknown>>(proposals)).paging!.total).toBe(1);

    const one = await call(restoreOne, req(sara, 'POST', `/trash/report/${a}/restore`), {
      itemType: 'report',
      itemId: a,
    });
    expect(one.ok).toBe(true);
    const many = await call(
      restoreMany,
      req(sara, 'POST', '/trash/restore', { items: [{ type: 'report', id: b }] }),
    );
    expect(await json<{ restored: number }>(many)).toMatchObject({ restored: 1 });
    expect((await list(sara)).items.map((r) => r.id)).toEqual([a, b]);
  });

  it('deleted for good: the text is gone at once and cannot come back; the emptied row goes later', async () => {
    const old = await report(sara, 5);
    const newest = await report(sara, 1);
    expect((await gone(sara, old)).status).toBe(404); // not in the Trash
    await trash(sara, [old, newest]);
    expect((await gone(ali, old)).status).toBe(404);
    expect((await gone(sara, old)).status).toBe(204);
    expect((await gone(sara, old)).status).toBe(404);
    expect(await rows(`select content from public.daily_report where id = $1`, [old])).toEqual([
      { content: '' },
    ]);
    const back = await call(restoreOne, req(sara, 'POST', `/trash/report/${old}/restore`), {
      itemType: 'report',
      itemId: old,
    });
    expect(back.status).toBe(404);
    expect(await inTrash(sara)).toHaveLength(1);
    await withAccountContext({ accountId: team, userId: sara, actor: 'member' }, () =>
      app.container.reports.purgeExpired(team),
    );
    expect(await rows(`select id from public.daily_report`)).toEqual([{ id: newest }]);

    // After 30 days the text of the newest goes too, and its row stays: nothing newer says up to when was reported.
    await rows(
      `update public.daily_report set trashed_at = trashed_at - interval '31 days', purge_at = purge_at - interval '31 days'`,
    );
    await withAccountContext({ accountId: team, userId: sara, actor: 'member' }, () =>
      app.container.reports.purgeExpired(team),
    );
    expect(await rows(`select id, content from public.daily_report`)).toEqual([{ id: newest, content: '' }]);
  });

  it("EC-390 today's report deleted for good: no second one today, and tomorrow's starts where it ended", async () => {
    await resetSlice7(app);
    const cookie = await signInOwner(app);
    const { date } = nextDay(app);
    const task = (title: string, due: Date) =>
      rows(`insert into public.task (account_id, title, due_at, status) values ($1, $2, $3, 'todo')`, [
        app.owner.accountId,
        title,
        due,
      ]);
    const own = async () =>
      (await json<PageOf<Report>>(await call(listReports, apiRequest('GET', '/daily-reports', { cookie }))))
        .items;
    await task('Call the bank', localAt(date, '10:00', 'Asia/Riyadh', 1));
    await tickAt(app, localAt(date, '21:00'));
    const [today] = await own();
    expect(contractErrors('DailyReport', today)).toEqual([]);
    await call(
      trashReports,
      apiRequest('POST', '/daily-reports/trash', { cookie, body: { ids: [today!.id] } }),
    );
    await call(deleteForGood, apiRequest('DELETE', `/trash/report/${today!.id}`, { cookie }), {
      itemType: 'report',
      itemId: today!.id,
    });
    await tickAt(app, localAt(date, '21:05'));
    expect(await own()).toEqual([]);
    await task('Pay rent', localAt(date, '10:00', 'Asia/Riyadh', 2));
    await tickAt(app, localAt(date, '21:00', 'Asia/Riyadh', 1));
    const [next, ...others] = await own();
    expect(others).toEqual([]);
    expect(next!.coversFrom).toBe(localAt(date, '21:00').toISOString());
  });
});
