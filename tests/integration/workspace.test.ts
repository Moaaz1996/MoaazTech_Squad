import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as listAccounts } from '@/app/api/v1/admin/accounts/route';
import { PUT as saveConnection } from '@/app/api/v1/admin/ai-connections/[role]/route';
import { GET as customerConnections } from '@/app/api/v1/admin/ai-connections/customers/route';
import { GET as getDashboard } from '@/app/api/v1/admin/dashboard/route';
import { GET as searchUsage } from '@/app/api/v1/admin/search-usage/route';
import { POST as openWorkspace } from '@/app/api/v1/admin/workspace/route';
import { POST as addKnowledge } from '@/app/api/v1/kb/items/route';
import { POST as createNote } from '@/app/api/v1/notes/route';
import { GET as listNotifications } from '@/app/api/v1/notifications/route';
import { POST as acknowledge } from '@/app/api/v1/privacy/data-transfer-acknowledgements/route';
import { POST as createReminder } from '@/app/api/v1/reminders/route';
import { GET as listTasks, POST as createTask } from '@/app/api/v1/tasks/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { GET as listThreads, POST as createThread } from '@/app/api/v1/threads/route';
import { dailySummaryFacts, purgeDeleted, trialReminders, type getSystemDb } from '@/jobs/system';
import { isWorkspaceRoute } from '@/lib/host-guard';
import { STAFF_PERMISSIONS } from '@/modules/staff-auth';

import { fakeKey } from '../support/fake-keys';
import { contractErrors } from '../support/openapi';
import { apiRequest, APP_ORIGIN, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { accountTables, routesOf } from './support/slice9';
import {
  auditLog,
  invitationLink,
  PLATFORM_OWNER_EMAIL,
  PLATFORM_OWNER_ID,
  reauthStaff,
  setUpOwner,
  setUpStaff,
  signInStaff,
  staffCookieFrom,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-028 (US-158, FR-178; RULE-161, EC-320..EC-323; ADR-045): the platform owner's own workspace in the portal. */

const DAY = 24 * 3_600_000;
const MARKER = 'Kestrel-Plan-31';
const HOSTS = { APP_HOST: 'app.squad.test', ADMIN_HOST: new URL(APP_ORIGIN).host };
type Body = Record<string, unknown>;
type Handler = Parameters<typeof call>[0];

let app: TestApp;
let owner: StaffPerson;
beforeEach(async () => {
  app = await createTestApp({ ...STAFF_ENV, ...HOSTS });
  owner = await setUpOwner(app);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});
/** From here on the two hosts are told apart, as on staging: a request without a `host` header is one to the portal. */
const twoHosts = () => Object.entries(HOSTS).forEach(([name, value]) => vi.stubEnv(name, value));

const json = async <T = Body>(res: Response) => (await res.json()) as T;
const refusal = async (res: Response) => `${res.status} ${(await json(res)).code as string}`;
const one = async <T = Body>(sql: string, params: unknown[] = []) =>
  (await app.db.query(sql, params))[0] as T;
const open = (person: Pick<StaffPerson, 'cookie'> = owner) =>
  call(openWorkspace, staffRequest('POST', '/admin/workspace', { cookie: person.cookie }));
const opened = async () => {
  const res = await open();
  const body = await json<{ accountId: string }>(res);
  expect(res.status, JSON.stringify(body)).toBe(200);
  expect(contractErrors('Workspace', body)).toEqual([]);
  return body.accountId;
};
/** What the screens of the workspace send: the staff cookie and the account of the page. */
const inside = (
  account: string,
  handler: Handler,
  method: string,
  url: string,
  body?: unknown,
  params?: Record<string, string>,
  cookie = owner.cookie,
) =>
  call(
    handler,
    apiRequest(method, url, { cookie, account, body, headers: { 'idempotency-key': randomUUID() } }),
    params,
  );
async function connect(): Promise<void> {
  const token = await reauthStaff(app, owner);
  const res = await call(
    saveConnection,
    staffRequest('PUT', '/admin/ai-connections/primary', {
      cookie: owner.cookie,
      headers: { 'x-reauth-token': token },
      body: { provider: 'anthropic', apiKey: fakeKey('workspace-k7Qz') },
    }),
    { role: 'primary' },
  );
  expect(res.status).toBe(200);
}
const accept = async (account: string) => {
  const res = await inside(account, acknowledge, 'POST', '/privacy/data-transfer-acknowledgements', {
    provider: 'anthropic',
    noticeVersion: 2,
  });
  expect(res.status).toBeLessThan(300);
};
async function ask(account: string, content: string) {
  const thread = await json<{ id: string }>(await inside(account, createThread, 'POST', '/threads', {}));
  const threadId = thread.id;
  const sent = await inside(
    account,
    sendMessage,
    'POST',
    `/threads/${threadId}/messages`,
    { content: `@Finance ${content}` },
    { threadId },
  );
  return { threadId, sent };
}
const messages = async (account: string, threadId: string) =>
  (
    await json<{ items: { authorType: string; content: string; status: string }[] }>(
      await inside(account, listMessages, 'GET', `/threads/${threadId}/messages?limit=20`, undefined, {
        threadId,
      }),
    )
  ).items;

describe('US-158 the workspace works like the user app', () => {
  it('TC-544 EC-321 opens empty, twice at the same time gives the same one, also with a customer login of this e-mail', async () => {
    await app.db.query(`update public.app_user set email = $1 where id = $2`, [
      PLATFORM_OWNER_EMAIL,
      app.owner.userId,
    ]);
    twoHosts();
    const [a, b] = await Promise.all([opened(), opened()]);
    expect(a).toBe(b);
    expect(a).not.toBe(app.owner.accountId);
    expect(await one(`select count(*)::int as n from platform.workspace`)).toEqual({ n: 1 });
    expect(await one(`select type, state from public.account where id = $1`, [a])).toEqual({
      type: 'platform',
      state: 'active',
    });
    // The person of the workspace cannot sign in, and no mail can reach the address.
    const person = await one<{ user_id: string; email: string; logins: number }>(
      `select u.id as user_id, u.email, (select count(*)::int from identity.login l where l.user_id = u.id) as logins
       from platform.workspace w join public.app_user u on u.id = w.user_id`,
    );
    expect(person.email).toMatch(/@workspace\.invalid$/u);
    expect(person.logins).toBe(0);
    for (const [handler, url] of [
      [listThreads, '/threads'],
      [listTasks, '/tasks'],
    ] as const)
      expect((await json<{ items: unknown[] }>(await inside(a, handler, 'GET', url))).items).toEqual([]);
    // Every published agent, the Coordinator too.
    const agents = await one<{ chosen: number; published: number }>(
      `select (select count(*)::int from public.agent where account_id = $1 and chosen_at is not null) as chosen,
              (select count(*)::int from platform.catalogue_agent where deleted_at is null and current_version is not null)
                as published`,
      [a],
    );
    expect(agents.chosen).toBe(agents.published);
    expect(agents.chosen).toBeGreaterThan(0);
  });

  it('TC-544 answers through the AI connection of the platform, after the notice about the provider', async () => {
    await connect();
    twoHosts();
    const account = await opened();
    const before = await ask(account, 'Hello');
    expect(await refusal(before.sent)).toBe('428 TRANSFER_NOTICE_REQUIRED');
    await accept(account);
    const { threadId, sent } = await ask(account, `What about ${MARKER}?`);
    expect(sent.status).toBe(202);
    await app.settle();
    const replies = (await messages(account, threadId)).filter((m) => m.authorType === 'agent');
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ status: 'complete' });
    expect(app.models.calls.at(-1)!.target).toMatchObject({
      provider: 'anthropic',
      apiKey: fakeKey('workspace-k7Qz'),
    });
    // The usage is the workspace's own; the key is nowhere in it.
    expect(
      await one(`select count(*)::int as n from public.ai_usage where account_id = $1`, [account]),
    ).not.toEqual({
      n: 0,
    });
    expect(
      await one(`select count(*)::int as n from public.ai_connection where account_id = $1`, [account]),
    ).toEqual({
      n: 0,
    });
  });

  it('TC-544 EC-320 without a working connection everything can be read, and the chat says what is missing', async () => {
    twoHosts();
    const account = await opened();
    const { threadId, sent } = await ask(account, 'Hello');
    expect(await refusal(sent)).toMatch(/NO_AI_CONNECTION$/u);
    expect(await messages(account, threadId)).toEqual([]);
    vi.unstubAllEnvs();
    await connect();
    twoHosts();
    await accept(account);
    app.models.use({ status: 401 });
    const refused = await ask(account, 'Hello again');
    await app.settle();
    expect(refused.sent.status).toBe(202);
    expect(await messages(account, refused.threadId)).toContainEqual(
      expect.objectContaining({ authorType: 'agent', status: 'failed', systemCode: 'AI_KEY_INVALID' }),
    );
    expect(await one(`select status from platform.ai_connection where role = 'primary'`)).toEqual({
      status: 'invalid',
    });
  });

  it('TC-544 EC-323 an answer is saved when the staff session ends meanwhile', async () => {
    await connect();
    twoHosts();
    const account = await opened();
    await accept(account);
    app.models.use({ chunks: ['One ', 'two ', 'three.'], delayMs: 60 });
    const { threadId, sent } = await ask(account, 'Count');
    expect(sent.status).toBe(202);
    await app.db.query(`delete from platform.staff_session`);
    expect((await inside(account, listThreads, 'GET', '/threads')).status).toBe(401);
    await app.settle();
    expect(
      await one(`select status, content from public.message where thread_id = $1 and author_type = 'agent'`, [
        threadId,
      ]),
    ).toEqual({ status: 'complete', content: expect.stringContaining('One two three.') as string });
  });

  it('TC-544 knowledge, a note, a task and a reminder: in the portal and by e-mail to the staff address', async () => {
    twoHosts();
    const account = await opened();
    // EC-233 compares due times with this moment of the database clock; the test clock is in the past.
    await app.db.query(`update public.account set state_changed_at = '2000-01-01' where id = $1`, [account]);
    const note = await inside(account, createNote, 'POST', '/notes', { body: MARKER });
    const task = await inside(account, createTask, 'POST', '/tasks', { title: MARKER });
    const item = await inside(account, addKnowledge, 'POST', '/kb/items', {
      title: MARKER,
      body: 'The office closes at six.',
      scope: 'shared',
    });
    const reminder = await inside(account, createReminder, 'POST', '/reminders', {
      text: MARKER,
      dueAt: new Date(app.clock.now().getTime() + 3_600_000).toISOString(),
    });
    expect([note.status, task.status, item.status, reminder.status]).toEqual([201, 201, 201, 201]);
    app.clock.advance(3_600_000 + 1000);
    await app.tick();
    await app.tick();
    expect(app.email.sent).toHaveLength(1);
    expect(app.email.sent[0]!.to).toBe(PLATFORM_OWNER_EMAIL);
    expect(app.email.sent[0]!.message.link).toBe(`${APP_ORIGIN}/en/admin/workspace/coordinator/reminders`);
    expect(
      await one(`select count(*)::int as n from public.notification where account_id = $1`, [account]),
    ).toEqual({ n: 1 });
  });
});

describe('US-158 the workspace is closed and separate', () => {
  it('TC-545 sub-admins with every permission are refused, and the try is in the audit log', async () => {
    const helper = await setUpStaff(
      app,
      'manager@example.test',
      await invitationLink(app, 'manager@example.test', [...STAFF_PERMISSIONS]),
    );
    twoHosts();
    const account = await opened();
    expect(await refusal(await open(helper))).toBe('403 FORBIDDEN');
    expect((await auditLog(app)).filter((e) => e.outcome === 'refused')).not.toEqual([]);
    const threads = await inside(
      account,
      listThreads,
      'GET',
      '/threads',
      undefined,
      undefined,
      helper.cookie,
    );
    expect(await refusal(threads)).toBe('403 FORBIDDEN');
    // The database refuses too, whatever the app asks.
    const [row] = await app.db.query<{ id: string }>(`select id from platform.staff where email_norm = $1`, [
      helper.email,
    ]);
    for (const sql of [`staff_view.workspace($1)`, `staff_view.open_workspace($1, 'en')`])
      await expect(app.db.query(`select * from ${sql}`, [row!.id])).rejects.toThrow('FORBIDDEN');
  });

  it('TC-545 R-49 every served address: a customer cookie is no sign-in on the portal, a staff cookie none in the app', async () => {
    const customer = await signInOwner(app);
    twoHosts();
    const account = await opened();
    const served = routesOf().filter(({ method, route }) =>
      isWorkspaceRoute(method, `/api/v1${route.replaceAll(/\[[^\]]+\]/gu, 'x')}`),
    );
    expect(served).toHaveLength(54);
    for (const { method, route, file } of served) {
      await app.db.query('delete from ops.rate_limit_bucket');
      const mod = (await import(file)) as Record<string, Handler>;
      const params = Object.fromEntries(
        [...route.matchAll(/\[([^\]]+)\]/gu)].map((m) => [
          m[1]!,
          m[1] === 'itemType' ? 'note' : randomUUID(),
        ]),
      );
      const address = route.replaceAll(/\[([^\]]+)\]/gu, (_, name: string) => params[name]!);
      const send = (cookie: string, host: string, screen: string) =>
        call(
          mod[method]!,
          apiRequest(method, address, {
            cookie,
            account: screen,
            body: method === 'GET' ? undefined : {},
            headers: { host, 'idempotency-key': randomUUID() },
          }),
          params,
        );
      const label = `${method} ${route}`;
      expect((await send(customer, HOSTS.ADMIN_HOST, app.owner.accountId)).status, label).toBe(401);
      expect((await send(owner.cookie, HOSTS.APP_HOST, account)).status, label).toBe(401);
      expect([401, 403], label).not.toContain((await send(owner.cookie, HOSTS.ADMIN_HOST, account)).status);
      // The page of another account is refused before anything runs.
      expect(await refusal(await send(owner.cookie, HOSTS.ADMIN_HOST, app.owner.accountId)), label).toBe(
        '409 ACCOUNT_SWITCHED',
      );
    }
  }, 60_000);

  it('TC-545 every other customer address answers 404 on the portal', async () => {
    twoHosts();
    const account = await opened();
    const closed = routesOf().filter(
      ({ method, route }) =>
        !/^\/(?:admin|staff)(?:\/|$)/u.test(route) &&
        !isWorkspaceRoute(method, `/api/v1${route.replaceAll(/\[[^\]]+\]/gu, 'x')}`),
    );
    expect(closed.length).toBeGreaterThan(80);
    for (const { method, route, file } of closed) {
      const mod = (await import(file)) as Record<string, Handler>;
      const res = await call(
        mod[method]!,
        apiRequest(method, route.replaceAll(/\[[^\]]+\]/gu, 'x'), { cookie: owner.cookie, account }),
        {},
      );
      expect(res.status, `${method} ${route}`).toBe(404);
    }
  }, 60_000);

  it('TC-545 nothing of the workspace is in a customer account, nothing of a customer in the workspace', async () => {
    const customer = await signInOwner(app);
    const secret = 'Customer-Only-88';
    await call(
      createTask,
      apiRequest('POST', '/tasks', {
        cookie: customer,
        body: { title: secret },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    twoHosts();
    const account = await opened();
    await inside(account, createTask, 'POST', '/tasks', { title: MARKER });
    const mine = JSON.stringify(await json(await inside(account, listTasks, 'GET', '/tasks')));
    const theirs = JSON.stringify(
      await json(
        await call(
          listTasks,
          apiRequest('GET', '/tasks', { cookie: customer, headers: { host: HOSTS.APP_HOST } }),
        ),
      ),
    );
    expect([mine.includes(MARKER), mine.includes(secret)]).toEqual([true, false]);
    expect([theirs.includes(MARKER), theirs.includes(secret)]).toEqual([false, true]);
    for (const table of await accountTables(app)) {
      const rows = await app.db.query(`select * from ${table} where account_id = $1`, [app.owner.accountId]);
      expect(JSON.stringify(rows), table).not.toContain(MARKER);
    }
  });

  it('TC-545 EC-322 it closes with the role, opens again within 30 days, and is deleted after them', async () => {
    twoHosts();
    const account = await opened();
    await inside(account, createTask, 'POST', '/tasks', { title: MARKER });
    const role = (value: string, state = 'active') =>
      app.db.transaction(async (tx) => {
        await tx.query(`select set_config('msq.platform_owner_change', 'on', true)`);
        await tx.query(`update platform.staff set role = $2, state = $3 where id = $1`, [
          PLATFORM_OWNER_ID,
          value,
          state,
        ]);
      });
    const back = async () => {
      await role('platform_owner');
      owner.cookie = staffCookieFrom(await signInStaff(app, owner));
    };
    const state = () => one(`select state from public.account where id = $1`, [account]);
    await role('operations');
    expect(await state()).toEqual({ state: 'deleting' });
    expect((await inside(account, listTasks, 'GET', '/tasks')).status).toBe(401); // the sign-in ended with the role
    const system = app.db as unknown as ReturnType<typeof getSystemDb>;

    await back();
    expect(await opened()).toBe(account);
    expect(await state()).toEqual({ state: 'active' });
    expect(JSON.stringify(await json(await inside(account, listTasks, 'GET', '/tasks')))).toContain(MARKER);

    await role('operations');
    const later = (days: number) => new Date(Date.now() + days * DAY);
    await purgeDeleted(system, app.store, app.provider, later(29));
    expect(await state()).toEqual({ state: 'deleting' });
    await purgeDeleted(system, app.store, app.provider, later(31));
    expect(await state()).toBeUndefined();
    expect(
      await one(
        `select (select count(*)::int from platform.workspace) as workspaces,
                (select count(*)::int from public.app_user where email like '%@workspace.invalid') as people,
                (select kind from platform.deletion_record where id = $1) as kind`,
        [account],
      ),
    ).toEqual({ workspaces: 0, people: 0, kind: 'platform' });
    await back();
    expect(await opened()).not.toBe(account); // empty again
  });
});

describe('US-158 the workspace is not a customer', () => {
  const answers = async () => {
    app.clock.advance(61_000); // never a kept answer
    const read = async (handler: Handler, url: string) =>
      json(await call(handler, staffRequest('GET', url, { cookie: owner.cookie })));
    const system = app.db as unknown as ReturnType<typeof getSystemDb>;
    const now = new Date(Date.now() + 60_000);
    return {
      accounts: await read(listAccounts, '/admin/accounts'),
      dashboard: {
        ...(await read(getDashboard, '/admin/dashboard?timeZone=Asia%2FRiyadh')),
        generatedAt: null,
      },
      connections: await read(customerConnections, '/admin/ai-connections/customers'),
      searches: await read(searchUsage, '/admin/search-usage'),
      summary: await dailySummaryFacts(system, {
        covered_from: new Date(Date.now() - DAY),
        covered_to: now,
        topics: ['new_accounts', 'trials_ending', 'staff_changes', 'errors'],
      } as Parameters<typeof dailySummaryFacts>[1]),
      trials: await trialReminders(system, now),
    };
  };

  it('TC-546 no number and no list of the portal changes, and no step for customers sees it', async () => {
    await connect();
    const before = await answers();
    expect(JSON.stringify(before.accounts)).toContain(app.owner.accountId);
    twoHosts();
    const account = await opened();
    await accept(account);
    const { sent } = await ask(account, MARKER);
    expect(sent.status).toBe(202);
    await app.settle();
    app.models.use({ status: 500 });
    await ask(account, 'and one that fails');
    await app.settle();
    await app.db.query(
      `insert into public.account_search_usage (account_id, period_start, platform_used) values ($1, app.month_start(now()), 7)`,
      [account],
    );
    expect(await answers()).toEqual(before);
    expect(
      await one(`select count(*)::int as n from public.account_subscription where account_id = $1`, [
        account,
      ]),
    ).toEqual({ n: 0 });
  });

  it('TC-546 no function or view for staff reads the table of all accounts, and the view has all its columns', async () => {
    const names = ['workspace', 'open_workspace', 'close_workspace'];
    const functions = await app.db.query<{ name: string }>(
      `select n.nspname || '.' || p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('staff_view', 'platform') and p.prosrc ~* '(from|join)\\s+public\\.account\\s'
         and p.proname <> all ($1)`,
      [names],
    );
    expect(functions).toEqual([]);
    const views = await app.db.query<{ name: string }>(
      `select v.relname as name from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
       join pg_namespace n on n.oid = v.relnamespace
       where d.refobjid = 'public.account'::regclass and n.nspname = 'staff_view' group by v.relname`,
    );
    expect(views).toEqual([]);
    const columns = (table: string) =>
      app.db.query(
        `select attname, format_type(atttypid, atttypmod) as type from pg_attribute
         where attrelid = $1::regclass and attnum > 0 and not attisdropped order by attname`,
        [table],
      );
    expect(await columns('app.customer_account')).toEqual(await columns('public.account'));
  });

  it('TC-546 its notifications can be read in the portal only', async () => {
    twoHosts();
    const account = await opened();
    expect((await inside(account, listNotifications, 'GET', '/notifications')).status).toBe(200);
  });
});
