import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listNotifications } from '@/app/api/v1/notifications/route';
import { GET as listThreads } from '@/app/api/v1/threads/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import { withAccountContext } from '@/lib/db/context';

import { contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';

/** CR-042: the numbers on Home (US-181, TC-588), labels and numbered pages (US-182, TC-589, TC-590). */
let app: TestApp;
let team: string;
let sara: string;
let ali: string;
const cookies = new Map<string, string>();

interface PageOf<T> {
  items: T[];
  nextCursor: string | null;
  paging?: { page: number; pages: number; total: number };
}
interface Thread {
  id: string;
  title: string;
  pinned: boolean;
  agents: { agentId: string | null; name: string }[];
}

const rows = <T extends object = { id: string }>(sql: string, args: unknown[] = []) =>
  app.db.query<T>(sql, args);
const one = async (sql: string, args: unknown[]) => (await rows(sql, args))[0]!.id;
const hoursAgo = (hours: number) => new Date(app.clock.now().getTime() - hours * 3_600_000);
const daysAgo = (days: number) => hoursAgo(days * 24);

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
const get = (handler: typeof listThreads, who: string, path: string) =>
  call(handler, apiRequest('GET', path, { cookie: cookies.get(who), account: team }));
async function read<T>(handler: typeof listThreads, who: string, path: string): Promise<PageOf<T>> {
  const res = await get(handler, who, path);
  expect(res.status).toBe(200);
  return (await res.json()) as PageOf<T>;
}

const thread = (owner: string, title: string, at = app.clock.now(), pinnedAt: Date | null = null) =>
  one(
    `insert into public.thread (account_id, owner_user_id, title, last_message_at, created_at, pinned_at, pinned)
     values ($1, $2, $3, $4, $4, $5::timestamptz, $5::timestamptz is not null) returning id`,
    [team, owner, title, at, pinnedAt],
  );
const message = (
  owner: string,
  threadId: string,
  author: 'owner' | 'agent',
  at: Date,
  agent: string | null = null,
) =>
  one(
    `insert into public.message (account_id, owner_user_id, thread_id, author_type, agent_id, channel, content, status, created_at)
     values ($1, $2, $3, $4, $5, 'web', 'text', 'complete', $6) returning id`,
    [team, owner, threadId, author, agent, at],
  );
const as = <T>(userId: string, fn: () => Promise<T>) =>
  withAccountContext({ accountId: team, userId, actor: 'member' }, fn);

beforeAll(async () => {
  app = await createTestApp();
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await signIn(app.owner.userId);
  ali = await signIn(await seedMember(app.pg, team, 'ali@example.test'));
});
afterAll(() => app.close());
beforeEach(async () => {
  for (const table of ['thread', 'task', 'note', 'meeting', 'notification'])
    await rows(`delete from public.${table} where account_id = $1`, [team]);
});

const agents = async () =>
  rows<{ id: string; slug: string }>(
    `select id, slug from public.agent where account_id = $1 order by slug`,
    [team],
  );

describe('US-181 TC-588 RULE-185 the numbers on Home', () => {
  it('counts this week, the week before, the days of the chart and the busiest agents; a colleague sees only own ones', async () => {
    const [a, b] = await agents();
    const t1 = await thread(sara, 'One');
    const t2 = await thread(sara, 'Two');
    const alis = await thread(ali, 'Ali');
    for (const [t, d] of [
      [t1, 0],
      [t1, 1],
      [t2, 6],
      [t1, 8],
    ] as const)
      await message(sara, t, 'owner', daysAgo(d));
    for (const d of [0, 1, 1, 8]) await message(sara, t1, 'agent', daysAgo(d), a!.id);
    await message(sara, t2, 'agent', daysAgo(20), b!.id); // only for the 30 days of the agents
    await message(sara, t2, 'agent', daysAgo(40), b!.id);
    await message(ali, alis, 'owner', daysAgo(0));
    await message(ali, alis, 'agent', daysAgo(0), b!.id);

    const mine = await as(sara, () => app.container.home.numbers(team, 'UTC'));
    expect(mine.week.conversations).toEqual({ now: 2, before: 1 });
    expect(mine.week.answers).toEqual({ now: 3, before: 1 });
    expect(mine.days).toHaveLength(14);
    expect(mine.days.at(-1)).toEqual({ date: app.clock.now().toISOString().slice(0, 10), answers: 1 });
    expect(mine.days.at(-2)!.answers).toBe(2);
    expect(mine.agents).toEqual([
      { agentId: a!.id, answers: 4 },
      { agentId: b!.id, answers: 1 },
    ]);
    const his = await as(ali, () => app.container.home.numbers(team, 'UTC'));
    expect(his.week.conversations).toEqual({ now: 1, before: 0 });
    expect(his.agents).toEqual([{ agentId: b!.id, answers: 1 }]);
  });

  it('the days are those of the time zone of the person', async () => {
    const [a] = await agents();
    const t = await thread(sara, 'Zone');
    // 22:30 UTC of yesterday is already today in Riyadh (UTC+3).
    const at = new Date(`${daysAgo(1).toISOString().slice(0, 10)}T22:30:00Z`);
    await message(sara, t, 'agent', at, a!.id);
    const answers = async (zone: string) =>
      (await as(sara, () => app.container.home.numbers(team, zone))).days
        .filter((d) => d.answers > 0)
        .map((d) => d.date);
    expect(await answers('UTC')).toEqual([at.toISOString().slice(0, 10)]);
    expect(await answers('Asia/Riyadh')).toEqual([
      new Date(at.getTime() + 86_400_000).toISOString().slice(0, 10),
    ]);
  });

  it('EC-373 a new customer has zeros and nothing waiting; late tasks count, done and trashed ones do not', async () => {
    const empty = await as(sara, () => app.container.home.numbers(team, 'UTC'));
    expect(empty.week.answers).toEqual({ now: 0, before: 0 });
    expect(empty.agents).toEqual([]);
    expect(await as(sara, () => app.container.home.waiting(team))).toEqual({
      lateTasks: 0,
      suggestions: 0,
      minutes: [],
    });
    for (const [owner, status, trashed] of [
      [sara, 'todo', null],
      [sara, 'done', null],
      [sara, 'todo', app.clock.now()],
      [ali, 'todo', null],
    ] as const)
      await rows(
        `insert into public.task (account_id, owner_user_id, title, status, due_at, trashed_at) values ($1, $2, 'T', $3, $4, $5)`,
        [team, owner, status, daysAgo(1), trashed],
      );
    expect((await as(sara, () => app.container.home.waiting(team))).lateTasks).toBe(1);
  });
});

describe('US-182 TC-590 RULE-187 RULE-188 labels and numbered pages', () => {
  it('conversations: pins on page 1 only, every one exactly once, the last page for a page that does not exist', async () => {
    for (let i = 1; i <= 43; i += 1) await thread(sara, `T${i}`, hoursAgo(i));
    for (let i = 1; i <= 3; i += 1) await thread(sara, `Pin ${i}`, hoursAgo(100), hoursAgo(i));
    await thread(ali, 'Ali only');
    const pages = [];
    for (const p of [1, 2, 3]) pages.push(await read<Thread>(listThreads, sara, `/threads?page=${p}`));
    expect(pages.map((p) => p.items.length)).toEqual([23, 20, 3]);
    expect(pages[0]!.paging).toEqual({ page: 1, pages: 3, total: 46 });
    expect(contractErrorsForArray('Thread', pages[0]!.items)).toEqual([]);
    expect(pages[1]!.items.some((t) => t.pinned)).toBe(false);
    expect(new Set(pages.flatMap((p) => p.items.map((t) => t.id))).size).toBe(46);
    const far = await read<Thread>(listThreads, sara, '/threads?page=99'); // EC-377
    expect(far.paging!.page).toBe(3);
    expect(far.items.map((t) => t.id)).toEqual(pages[2]!.items.map((t) => t.id));
    const found = await read<Thread>(listThreads, sara, '/threads?q=Pin&page=1&limit=2');
    expect(found.paging).toEqual({ page: 1, pages: 2, total: 3 });
    expect((await read<Thread>(listThreads, sara, '/threads')).paging).toBeUndefined();
  });

  it('labels: each agent that answered once; deleted agents are one label without an id (EC-376)', async () => {
    const list = await agents();
    const t = await thread(sara, 'Many agents');
    const quiet = await thread(sara, 'No answer');
    for (const a of [list[0]!, list[1]!, list[0]!]) await message(sara, t, 'agent', hoursAgo(1), a.id);
    await message(sara, t, 'agent', hoursAgo(1), null);
    const { items } = await read<Thread>(listThreads, sara, '/threads?page=1');
    const of = (id: string) => items.find((x) => x.id === id)!.agents;
    expect(
      of(t)
        .map((a) => a.agentId)
        .sort(),
    ).toEqual([list[0]!.id, list[1]!.id, null].sort());
    expect(of(quiet)).toEqual([]);
  });

  it('Trash: only the chosen type, own items, numbered; notifications too; page and cursor together are refused', async () => {
    await rows(
      `insert into public.thread (account_id, owner_user_id, title, trashed_at)
       select $1, $2, 'Gone ' || g, $3 from generate_series(1, 25) g`,
      [team, sara, app.clock.now()],
    );
    await rows(
      `insert into public.note (account_id, owner_user_id, body, trashed_at)
       select $1, $2, 'Note ' || g, $3 from generate_series(1, 30) g`,
      [team, sara, hoursAgo(-1)],
    );
    const trash = await read<{ type: string }>(listTrash, sara, '/trash?type=thread&page=2');
    expect(trash.paging).toEqual({ page: 2, pages: 2, total: 25 });
    expect(trash.items.map((i) => i.type)).toEqual(Array(5).fill('thread'));
    expect((await read(listTrash, sara, '/trash?page=1')).paging!.total).toBe(55);
    expect((await read(listTrash, ali, '/trash?page=1')).paging).toEqual({ page: 1, pages: 1, total: 0 });
    await rows(
      `insert into public.notification (account_id, type, title) select $1, 'system_alert', 'N ' || g from generate_series(1, 45) g`,
      [team],
    );
    const notices = await read(listNotifications, sara, '/notifications?page=3');
    expect(notices.paging).toEqual({ page: 3, pages: 3, total: 45 });
    expect(notices.items).toHaveLength(5);
    for (const [handler, path] of [
      [listTrash, '/trash'],
      [listThreads, '/threads'],
      [listNotifications, '/notifications'],
    ] as const) {
      expect((await get(handler, sara, `${path}?page=1&cursor=abc`)).status).toBe(400);
      expect((await get(handler, sara, `${path}?page=0`)).status).toBe(400);
    }
  });
});
