import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listActivity } from '@/app/api/v1/activity-log/route';
import { GET as listAccounts } from '@/app/api/v1/admin/accounts/route';
import { GET as listAudit } from '@/app/api/v1/admin/audit-log/route';
import { GET as listErrors } from '@/app/api/v1/admin/error-logs/route';
import { POST as openKnowledge } from '@/app/api/v1/admin/knowledge-access/route';
import { GET as listSearches } from '@/app/api/v1/admin/search-usage/route';
import { GET as listMeetings } from '@/app/api/v1/meetings/route';
import { GET as listRuns } from '@/app/api/v1/scheduled-tasks/[taskId]/runs/route';
import { GET as listUsage } from '@/app/api/v1/staff/accounts/[accountId]/agent-usage/route';
import { GET as listMembers } from '@/app/api/v1/staff/accounts/[accountId]/members/route';
import { GET as listKnowledge } from '@/app/api/v1/staff/knowledge/items/route';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { seedAccount, seedMember, seedOrganization } from './support/db';
import { reauthStaff, setUpOwner, STAFF_ENV, staffRequest, type StaffPerson } from './support/staff';

/**
 * CR-045 (US-188, TC-600; RULE-198, EC-394, EC-395; DEF-062): numbered pages in the other lists of the app and of the admin portal.
 * Each list: the pages together hold every entry once and in the order of the list; a page after the last one is the last one.
 */
interface PageOf {
  items: Record<string, unknown>[];
  nextCursor: string | null;
  paging?: { page: number; pages: number; total: number };
}
type Handler = Parameters<typeof call>[0];

let app: TestApp;
let owner: StaffPerson;
let cookie: string;
let team: string;
let task: string;
let grantId: string;

const run = (sql: string, args: unknown[] = []) => app.db.query<{ id: string }>(sql, args);

interface List {
  handler: Handler;
  path: string;
  params?: Record<string, string>;
  staff: boolean;
  /** What tells two entries apart. */
  key: (item: Record<string, unknown>) => string;
  schema?: string;
}
const byId = (i: Record<string, unknown>) => String(i.id);
async function read(list: List, query: Record<string, string>): Promise<PageOf> {
  const path = `${list.path}${list.path.includes('?') ? '&' : '?'}${new URLSearchParams(query)}`;
  const request = list.staff
    ? staffRequest('GET', path, { cookie: owner.cookie })
    : apiRequest('GET', path, { cookie });
  const res = await call(list.handler, request, list.params);
  expect(res.status, path).toBe(200);
  const body = (await res.json()) as PageOf;
  if (list.schema) expect(contractErrors(list.schema, body)).toEqual([]);
  return body;
}

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
  cookie = await signInOwner(app);
  const { accountId, userId } = app.owner;
  const now = app.clock.now();
  await run(
    `insert into public.meeting (account_id, owner_user_id, title, source, consent_confirmed_at, created_at, trashed_at)
     select $1, $2, 'Meeting ' || g, 'recorded', $3, $3::timestamptz - g * interval '1 hour', case when g > 63 then $3::timestamptz end
     from generate_series(1, 65) g`,
    [accountId, userId, now],
  );
  const [agent] = await run(`select id from public.agent where account_id = $1 limit 1`, [accountId]);
  const [created] = await run(
    `insert into public.scheduled_task (account_id, owner_user_id, agent_id, topic, frequency, local_time)
     values ($1, $2, $3, 'News', 'daily', '08:00') returning id`,
    [accountId, userId, agent!.id],
  );
  task = created!.id;
  await run(
    `insert into public.task_run (account_id, scheduled_task_id, local_date, scheduled_for, status)
     select $1, $2, ($3::timestamptz - g * interval '1 day')::date, $3::timestamptz - g * interval '1 day', 'succeeded'
     from generate_series(1, 25) g`,
    [accountId, task, now],
  );
  await app.db.transaction(async (tx) => {
    await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
    await tx.query(
      `insert into public.kb_item (account_id, owner_user_id, body, scope, source_type, content_hash)
       select $1, $2, 'Item ' || g, 'shared', 'manual', 'h' || g from generate_series(1, 23) g`,
      [accountId, userId],
    );
  });
  await run(
    `insert into platform.error_log (region, account_id, action, error_code, bucket, count, first_at, last_at)
     select 'eu', $1, 'GET /x' || (g % 2), 'INTERNAL_ERROR', $2::timestamptz - g * interval '5 minutes', 1,
            $2::timestamptz - g * interval '5 minutes', $2::timestamptz - (g / 2) * interval '5 minutes'
     from generate_series(1, 24) g`,
    [accountId, now],
  );
  await run(
    `insert into platform.staff_audit (at, action) select $1::timestamptz - g * interval '1 second', 'staff.sign_in'
     from generate_series(1, 24) g`,
    [now],
  );
  team = await seedOrganization(app.pg, userId, 'Alpha Co', 'active');
  for (let n = 1; n <= 12; n++) await seedMember(app.pg, team, `person${n}@example.test`);
  for (let n = 1; n <= 12; n++) await seedAccount(app.pg, `Customer ${n}`, `customer${n}@example.test`);
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
});

const lists = (): Record<string, List> => ({
  meetings: { handler: listMeetings as Handler, path: '/meetings', staff: false, key: byId },
  runs: {
    handler: listRuns as Handler,
    path: `/scheduled-tasks/${task}/runs`,
    params: { taskId: task },
    staff: false,
    key: byId,
  },
  accounts: {
    handler: listAccounts as Handler,
    path: '/admin/accounts',
    staff: true,
    key: (i) => String(i.accountId),
    schema: 'DirectoryPage',
  },
  members: {
    handler: listMembers as Handler,
    path: `/staff/accounts/${team}/members`,
    params: { accountId: team },
    staff: true,
    key: (i) => String(i.userId),
    schema: 'StaffMemberPage',
  },
  errors: {
    handler: listErrors as Handler,
    path: '/admin/error-logs?action=GET+%2Fx1',
    staff: true,
    key: byId,
    schema: 'ErrorLogPage',
  },
  knowledge: {
    handler: listKnowledge as Handler,
    path: `/staff/knowledge/items?grantId=${grantId}`,
    staff: true,
    key: byId,
    schema: 'StaffKnowledgeList',
  },
});

describe('US-188 TC-600 numbered pages in the other lists (RULE-198)', () => {
  beforeAll(async () => {
    const reauth = await reauthStaff(app, owner);
    const res = await call(
      openKnowledge,
      staffRequest('POST', '/admin/knowledge-access', {
        cookie: owner.cookie,
        headers: { 'X-Reauth-Token': reauth },
        body: { accountId: app.owner.accountId, reason: 'Check' },
      }),
    );
    expect(res.status).toBe(201);
    grantId = ((await res.json()) as { grantId: string }).grantId;
  });

  it.each([
    ['meetings', 63],
    ['runs', 25],
    ['accounts', 14],
    ['members', 13],
    ['errors', 12],
    ['knowledge', 23],
  ])('EC-394 EC-395 %s: every entry once, in order; the last page that exists', async (name, total) => {
    const list = lists()[name]!;
    const whole = await read(list, { limit: '100' });
    expect(whole.paging).toBeUndefined();
    expect(whole.items).toHaveLength(total);
    const pages = Math.ceil(total / 10);
    const seen: string[] = [];
    for (let page = 1; page <= pages; page++) {
      const part = await read(list, { page: String(page), limit: '10' });
      expect(part.paging).toEqual({ page, pages, total });
      seen.push(...part.items.map(list.key));
    }
    expect(seen).toEqual(whole.items.map(list.key));
    const last = await read(list, { page: '999', limit: '10' });
    expect(last.paging).toEqual({ page: pages, pages, total });
    expect(last.items.map(list.key)).toEqual(seen.slice((pages - 1) * 10));
  });

  it('EC-395 not more than 100 rows, and no page together with a cursor', async () => {
    for (const list of Object.values(lists())) {
      const at = (query: string) => {
        const path = `${list.path}${list.path.includes('?') ? '&' : '?'}${query}`;
        return call(
          list.handler,
          list.staff
            ? staffRequest('GET', path, { cookie: owner.cookie })
            : apiRequest('GET', path, { cookie }),
          list.params,
        );
      };
      expect((await at('limit=1000')).status, list.path).toBe(400);
      expect((await at('page=0')).status, list.path).toBe(400);
      const { nextCursor } = (await (await at('limit=2')).json()) as PageOf;
      expect(nextCursor, list.path).toBeTruthy();
      expect((await at(`page=2&limit=2&cursor=${nextCursor}`)).status, list.path).toBe(400);
    }
  });

  it('the activity keeps its filters and its order on every page', async () => {
    await run(`delete from public.activity_log where account_id = $1`, [app.owner.accountId]);
    await run(
      `insert into public.activity_log (account_id, event, created_at)
       select $1, case when g % 2 = 0 then 'sign_in' else 'sign_in_failed' end, $2::timestamptz - g * interval '1 minute'
       from generate_series(1, 50) g`,
      [app.owner.accountId, app.clock.now()],
    );
    const list: List = {
      handler: listActivity as Handler,
      path: '/activity-log?event=sign_in&order=asc',
      staff: false,
      key: byId,
    };
    const second = await read(list, { page: '2', limit: '20' });
    expect(second.paging).toEqual({ page: 2, pages: 2, total: 25 });
    const whole = await read(list, { limit: '100' });
    expect(second.items).toEqual(whole.items.slice(20));
  });

  it('the audit log, the agents used by an account and the web searches have pages too', async () => {
    const audit: List = {
      handler: listAudit as Handler,
      path: '/admin/audit-log?action=staff.sign_in',
      staff: true,
      key: byId,
      schema: 'AuditPage',
    };
    const { paging } = await read(audit, { page: '1', limit: '10' });
    expect(paging!.total).toBeGreaterThanOrEqual(24);
    const all = await read(audit, { limit: '100' });
    expect(all.items).toHaveLength(paging!.total);
    const third = await read(audit, { page: '3', limit: '10' });
    expect(third.items.map(byId)).toEqual(all.items.slice(20, 30).map(byId));

    const { accountId, userId } = app.owner;
    const agents = await run(`select id from public.agent where account_id = $1 order by id limit 3`, [
      accountId,
    ]);
    const [thread] = await run(
      `insert into public.thread (account_id, owner_user_id, title) values ($1, $2, 'Chat') returning id`,
      [accountId, userId],
    );
    for (const { id } of agents)
      await run(
        `insert into public.message (id, account_id, owner_user_id, thread_id, author_type, agent_id, content, status, created_at)
         values ($1, $2, $3, $4, 'agent', $5, 'Hi', 'complete', $6)`,
        [randomUUID(), accountId, userId, thread!.id, id, app.clock.now()],
      );
    const usage: List = {
      handler: listUsage as Handler,
      path: `/staff/accounts/${accountId}/agent-usage`,
      params: { accountId },
      staff: true,
      key: (i) => String(i.agentId),
      schema: 'AgentUsagePage',
    };
    const used = await read(usage, { page: '2', limit: '2' });
    expect(used.paging).toEqual({ page: 2, pages: 2, total: 3 });
    expect(used.items.map(usage.key)).toEqual(agents.slice(2).map((a) => a.id));

    const searches: List = {
      handler: listSearches as Handler,
      path: '/admin/search-usage',
      staff: true,
      key: (i) => String(i.accountId),
      schema: 'SearchUsagePage',
    };
    const found = await read(searches, { page: '1', limit: '10' });
    expect(found.paging).toMatchObject({
      page: 1,
      total: (await read(searches, { limit: '100' })).items.length,
    });
  });
});
