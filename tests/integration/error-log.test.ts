import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { recordPageError } from '@/app/_server/page-errors';
import { GET as readErrors } from '@/app/api/v1/admin/error-logs/route';
import { GET as readUsage } from '@/app/api/v1/staff/accounts/[accountId]/agent-usage/route';
import { setRequestAccountContext } from '@/lib/db/context';
import { errorReference } from '@/lib/error-reference';
import { AppError, type ErrorCode } from '@/lib/errors';
import { withApi } from '@/lib/http';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import {
  auditLog,
  invitationLink,
  PLATFORM_OWNER_ID,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-020 C3 (US-118, US-122; RULE-125, RULE-129; NFR-034): the Logs page and who uses which agent. */

interface Group {
  id: string;
  count: number;
  action: string;
  code: string;
  accountId: string | null;
  userId: string | null;
  userEmail?: string;
  httpStatus: number | null;
  references: string[];
}
interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

let app: TestApp;
let owner: StaffPerson;
let operations: StaffPerson;
/** The audit log only grows; a test reads what it added itself. */
let audited = 0;
const newAudit = async () => (await auditLog(app)).slice(audited);

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
  const email = 'ops.errors@example.test';
  operations = await setUpStaff(app, email, await invitationLink(app, email, ['errors.view'], 'operations'));
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  await app.db.query('delete from ops.error_event');
  await app.db.query('delete from platform.error_log');
  audited = (await auditLog(app)).length;
});

const ROUTE = 'POST /api/v1/threads/{threadId}/messages';
/** A request that fails in the middle of its work, as the owner of the account or before anyone is signed in. */
async function fail(error: unknown, { signedIn = true, route = ROUTE, id = randomUUID() as string } = {}) {
  const handler = withApi(
    route,
    async () => {
      if (signedIn) setRequestAccountContext({ ...app.owner, actor: 'member' });
      throw error;
    },
    { newRequestId: () => id },
  );
  const res = await call(handler as never, apiRequest('POST', '/threads/x/messages', { body: {} }));
  return (await res.json()) as { code: string; requestId: string; reference?: string };
}
/** The step of the tick alone: a whole tick also cleans up by the clock of the database. */
const group = () => app.db.query(`select platform.group_errors($1, 5000)`, [app.clock.now()]);
async function log(query: Record<string, string> = {}, cookie = owner.cookie) {
  const res = await call(
    readErrors,
    staffRequest('GET', `/admin/error-logs?${new URLSearchParams(query).toString()}`, { cookie }),
  );
  const body = (await res.json()) as Page<Group> & { code?: string };
  if (res.status === 200) expect(contractErrors('ErrorLogPage', body)).toEqual([]);
  return { status: res.status, ...body };
}

describe('US-118 the Logs page (RULE-125)', () => {
  it('TC-440 the reference the user sees finds the entry, with account, person, action and code', async () => {
    const problem = await fail(new Error('boom'));
    expect(problem.code).toBe('INTERNAL_ERROR');
    expect(problem.reference).toBe(errorReference(problem.requestId));
    expect(contractErrors('Problem', problem)).toEqual([]);
    await fail(new AppError('SERVICE_UNAVAILABLE'));
    await group();
    const { items } = await log({ reference: problem.reference!.toLowerCase().replace('-', ' ') });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      count: 1,
      action: 'POST /threads/{threadId}/messages',
      code: 'INTERNAL_ERROR',
      httpStatus: 500,
      accountId: app.owner.accountId,
      userId: app.owner.userId,
      userEmail: 'owner@example.test',
      references: [problem.reference],
    });
    expect((await log({ reference: '0000-0000' })).items).toEqual([]);
    expect((await log({ reference: 'nonsense!' })).status).toBe(400);
  });

  it('TC-439 keeps ordinary refusals out; errors of the AI provider are in', async () => {
    for (const code of ['VALIDATION_FAILED', 'NOT_FOUND', 'MESSAGE_TOO_LONG'] satisfies ErrorCode[])
      expect((await fail(new AppError(code))).reference).toBeUndefined();
    expect((await fail(new AppError('AI_OUT_OF_CREDIT'))).reference).toBeDefined();
    await group();
    expect((await log()).items.map((e) => e.code)).toEqual(['AI_OUT_OF_CREDIT']);
  });

  it('TC-442 EC-220 the same error a thousand times is one row; EC-221 before sign-in there is no account', async () => {
    await app.db.query(
      `insert into ops.error_event (occurred_at, action, error_code, http_status, reference)
       select $1::timestamptz + n * interval '100 milliseconds', 'POST /auth/sign-in', 'SERVICE_UNAVAILABLE', 503,
              'AAAA-' || translate(lpad(n::text, 4, '0'), 'ILOU', '0000')
       from generate_series(1, 999) n`,
      [app.clock.now()],
    );
    const last = await fail(new AppError('SERVICE_UNAVAILABLE'), {
      signedIn: false,
      route: 'POST /api/v1/auth/sign-in',
    });
    await group();
    const { items } = await log();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ count: 1000, accountId: null, userId: null });
    expect(items[0]!.references).toHaveLength(20);
    expect((await log({ reference: last.reference! })).items[0]?.count).toBe(1000);
    expect((await log({ reference: 'AAAA-0007' })).items[0]?.count).toBe(1000);
    // Later errors join their group; the next five minutes start a new one.
    await fail(new AppError('SERVICE_UNAVAILABLE'), { signedIn: false, route: 'POST /api/v1/auth/sign-in' });
    app.clock.advance(6 * 60_000);
    await fail(new AppError('SERVICE_UNAVAILABLE'), { signedIn: false, route: 'POST /api/v1/auth/sign-in' });
    await group();
    expect((await log()).items.map((e) => e.count)).toEqual([1, 1001]);
  });

  it('TC-439 filters by account, person, action, code and time, 50 on a page', async () => {
    await fail(new Error('x'));
    await fail(new AppError('SERVICE_UNAVAILABLE'), { signedIn: false, route: 'GET /api/v1/health' });
    await app.db.query(
      `insert into ops.error_event (occurred_at, action, error_code, reference)
       select $1::timestamptz - n * interval '10 minutes', 'job:reminder.fire', 'RUN_TIMEOUT', 'BBBB-00' || lpad(n::text, 2, '0')
       from generate_series(1, 60) n`,
      [app.clock.now()],
    );
    await group();
    const first = await log();
    expect(first.items).toHaveLength(50);
    const second = await log({ cursor: first.nextCursor! });
    expect(second.items).toHaveLength(12);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map((e) => e.id)).size).toBe(62);
    const codes = async (query: Record<string, string>) => (await log(query)).items.map((e) => e.code);
    expect(await codes({ userId: app.owner.userId })).toEqual(['INTERNAL_ERROR']);
    expect(await codes({ action: 'GET /health' })).toEqual(['SERVICE_UNAVAILABLE']);
    expect(await codes({ code: 'INTERNAL_ERROR' })).toEqual(['INTERNAL_ERROR']);
    const hourAgo = new Date(app.clock.now().getTime() - 65 * 60_000).toISOString();
    expect(await codes({ from: hourAgo })).toHaveLength(8);
    expect(await codes({ to: hourAgo })).toHaveLength(50);
    expect(await app.container.staff.errorLogFilters(PLATFORM_OWNER_ID)).toEqual({
      actions: ['GET /health', 'POST /threads/{threadId}/messages', 'job:reminder.fire'],
      codes: ['INTERNAL_ERROR', 'RUN_TIMEOUT', 'SERVICE_UNAVAILABLE'],
    });
    expect(await newAudit()).toEqual([]);
    // The log of one account is a look at that account: it is written down.
    expect(await codes({ accountId: app.owner.accountId })).toEqual(['INTERNAL_ERROR']);
    expect(await newAudit()).toMatchObject([
      { action: 'errors.view', target_account_id: app.owner.accountId },
    ]);
    expect((await log({ accountId: randomUUID() })).status).toBe(404);
  });

  it('TC-441 EC-219 no text of a customer gets in', async () => {
    const marker = 'MARKER sk-live-123 invoice.pdf sara@x.com';
    await fail(new Error(marker));
    await fail(new AppError('AI_KEY_REJECTED', { detail: marker, cause: new Error(marker) }));
    await fail(Object.assign(new Error(marker), { code: '23505', detail: marker }), { signedIn: false });
    await recordPageError(Object.assign(new Error(marker), { digest: '123456' }), '/[locale]/(app)/kb/page');
    await group();
    const page = await log();
    expect(page.items.map((e) => e.action).sort()).toEqual([
      'POST /threads/{threadId}/messages',
      'POST /threads/{threadId}/messages',
      'POST /threads/{threadId}/messages',
      'page:/kb',
    ]);
    const stored = await app.db.query(
      `select to_jsonb(e) as row from ops.error_event e union all select to_jsonb(g) from platform.error_log g`,
    );
    for (const part of ['MARKER', 'sk-live', 'invoice', 'sara'])
      expect(JSON.stringify([page, stored])).not.toContain(part);
  });

  it('TC-439 needs the permission; the address of a person needs "members.view"', async () => {
    const problem = await fail(new Error('x'));
    await group();
    const { items } = await log({ reference: problem.reference! }, operations.cookie);
    expect(items).toHaveLength(1);
    expect(items[0]).not.toHaveProperty('userEmail');
    const email = 'accounts.only@example.test';
    const viewer = await setUpStaff(app, email, await invitationLink(app, email, ['accounts.view']));
    expect(await log({}, viewer.cookie)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(await usage({}, viewer.cookie)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('RULE-125 single errors go after 7 days, groups after 90', async () => {
    const problem = await fail(new Error('x'));
    await group();
    const counts = async () =>
      (
        await app.db.query<{ events: number; groups: number; refs: number }>(
          `select (select count(*)::int from ops.error_event) as events, (select count(*)::int from platform.error_log) as groups,
                  (select count(*)::int from platform.error_reference) as refs`,
        )
      )[0];
    const cleanUp = (days: number) =>
      app.db.query(`select platform.clean_up_error_log($1::timestamptz + $2 * interval '1 day')`, [
        app.clock.now(),
        days,
      ]);
    await cleanUp(6);
    expect(await counts()).toEqual({ events: 1, groups: 1, refs: 1 });
    await cleanUp(8);
    expect(await counts()).toEqual({ events: 0, groups: 1, refs: 1 });
    expect((await log({ reference: problem.reference! })).items).toHaveLength(1);
    await cleanUp(91);
    expect(await counts()).toEqual({ events: 0, groups: 0, refs: 0 });
  });
});

async function usage(query: Record<string, string> = {}, cookie = owner.cookie) {
  const { accountId } = app.owner;
  const res = await call(
    readUsage,
    staffRequest('GET', `/staff/accounts/${accountId}/agent-usage?${new URLSearchParams(query).toString()}`, {
      cookie,
    }),
    { accountId },
  );
  type Row = { userId: string; agentName: string; messages: number; aiTokens: number; lastUsedAt: string };
  const body = (await res.json()) as Page<Row> & { code?: string };
  if (res.status === 200) expect(contractErrors('AgentUsagePage', body)).toEqual([]);
  return { status: res.status, ...body };
}

describe('US-122 who uses which agent (RULE-129)', () => {
  it('TC-458 EC-230 counts answers and tokens per member and agent, with dates and no text', async () => {
    const { accountId, userId } = app.owner;
    const [thread] = await app.db.query<{ id: string }>(
      `insert into public.thread (account_id, owner_user_id, title) values ($1, $2, 'SECRET title') returning id`,
      [accountId, userId],
    );
    const agents = await app.db.query<{ id: string; name_en: string }>(
      `select id, name_en from public.agent where account_id = $1 order by name_en limit 2`,
      [accountId],
    );
    const answer = (agent: number, daysAgo: number, status = 'complete') =>
      app.db.query(
        `insert into public.message (account_id, owner_user_id, thread_id, author_type, agent_id, content, status, tokens_in,
                                     tokens_out, created_at)
         values ($1, $2, $3, 'agent', $4, 'SECRET answer', $5, 100, 20, $6::timestamptz - $7 * interval '1 day')`,
        [accountId, userId, thread!.id, agents[agent]!.id, status, app.clock.now(), daysAgo],
      );
    await answer(0, 1);
    await answer(1, 0);
    await answer(1, 2);
    await answer(1, 3, 'failed');
    await answer(1, 40);
    const all = await usage();
    expect(all.items).toMatchObject([
      { userId, agentName: agents[1]!.name_en, messages: 2, aiTokens: 240 },
      { userId, agentName: agents[0]!.name_en, messages: 1, aiTokens: 120 },
    ]);
    expect(new Date(all.items[0]!.lastUsedAt)).toEqual(app.clock.now());
    expect(JSON.stringify(all)).not.toContain('SECRET');
    expect((await newAudit()).map((e) => e.action)).toEqual(['agent_usage.view']);

    const first = await usage({ limit: '1' });
    expect(first.items).toHaveLength(1);
    expect((await usage({ limit: '1', cursor: first.nextCursor! })).items).toMatchObject([{ messages: 1 }]);
    expect((await usage({ from: '2026-10-01', to: '2026-10-31' })).items).toMatchObject([{ messages: 1 }]);
    expect((await usage({ from: '2026-10-31', to: '2026-10-01' })).status).toBe(400);
  });
});

describe('NFR-034 the log keeps up', () => {
  it('TC-439 every tick of the job runner groups what is new', async () => {
    const problem = await fail(new Error('x'));
    await app.tick();
    expect(
      await app.db.query(
        `select g.error_code, r.reference from platform.error_log g join platform.error_reference r on r.error_log_id = g.id`,
      ),
    ).toEqual([{ error_code: 'INTERNAL_ERROR', reference: problem.reference }]);
  });
});
