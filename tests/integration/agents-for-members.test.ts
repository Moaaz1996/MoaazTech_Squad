import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  GET as getAvailability,
  PUT as putAvailability,
} from '@/app/api/v1/account/agents/[agentId]/availability/route';
import { DELETE as removeMember } from '@/app/api/v1/account/members/[userId]/route';
import { GET as listAgents } from '@/app/api/v1/agents/route';
import { POST as retryMessage } from '@/app/api/v1/messages/[messageId]/retry/route';
import { PATCH as patchTask } from '@/app/api/v1/scheduled-tasks/[taskId]/route';
import { POST as createTask } from '@/app/api/v1/scheduled-tasks/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { POST as createThread } from '@/app/api/v1/threads/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedAccount, seedMember, seedOrganization, setPlanLimits } from './support/db';
import { connectAi } from './support/slice7';

/** CR-026 (US-154, US-112; FR-128, RULE-114): TC-537, an agent for the whole team or for chosen members. */

type Body = Record<string, unknown>;
interface Person {
  userId: string;
  cookie: string;
}

let app: TestApp;
let team: string;
let sara: Person;
let ali: Person;
let mona: Person;
let finance: string;
let hr: string;

const json = async <T = Body>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const refusal = async (res: Response) => `${res.status} ${((await res.json()) as Body).code as string}`;

async function sessionOf(userId: string, accountId = team): Promise<Person> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [accountId, userId, sha256Hex(token), app.clock.now()],
  );
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}
const request = (who: Person, method: string, url: string, body?: unknown, account = team) =>
  apiRequest(method, url, {
    cookie: who.cookie,
    account,
    body,
    headers: { 'idempotency-key': randomUUID() },
  });
const setFor = (who: Person, agentId: string, body: Body, account = team) =>
  call(putAvailability, request(who, 'PUT', `/account/agents/${agentId}/availability`, body, account), {
    agentId,
  });
const only = (...people: Person[]) => ({ mode: 'chosen', memberIds: people.map((p) => p.userId) });
const threadOf = async (who: Person) =>
  (await json<{ id: string }>(await call(createThread, request(who, 'POST', '/threads', {})), 201)).id;
const send = (who: Person, threadId: string, body: Body) =>
  call(sendMessage, request(who, 'POST', `/threads/${threadId}/messages`, body), { threadId });
const track = (who: Person, agentId: string) =>
  call(
    createTask,
    request(who, 'POST', '/scheduled-tasks', {
      agentId,
      topic: 'Bank fees',
      frequency: 'daily',
      localTime: '08:00',
      channels: ['in_app'],
    }),
  );
const taskState = async (id: string) =>
  (await app.db.query(`select status, paused_reason from public.scheduled_task where id = $1`, [id]))[0];

beforeAll(async () => {
  app = await createTestApp();
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  await setPlanLimits(app.pg, team, { tasks: 20 });
  sara = await sessionOf(app.owner.userId);
  ali = await sessionOf(await seedMember(app.pg, team, 'ali@example.test'));
  mona = await sessionOf(await seedMember(app.pg, team, 'mona@example.test', 'admin'));
  await connectAi(app, team);
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2)`,
    [team],
  );
  const agents = await app.db.query<{ id: string; slug: string }>(
    `select id, slug from public.agent where account_id = $1`,
    [team],
  );
  const idOf = (slug: string) => agents.find((a) => a.slug === slug)!.id;
  finance = idOf('finance');
  hr = idOf('hr');
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  app.models.reset();
});

describe('TC-537 an agent for all or for chosen members (RULE-114)', () => {
  it('API-161 API-162 the owner and the admins choose; the contract and the refusals', async () => {
    const read = (who: Person) =>
      call(getAvailability, request(who, 'GET', `/account/agents/${finance}/availability`), {
        agentId: finance,
      });
    expect(await json(await read(sara))).toEqual({ mode: 'all', memberIds: [] });
    const saved = await json(await setFor(mona, finance, only(sara)));
    expect(contractErrors('AgentAvailability', saved)).toEqual([]);
    expect(saved).toEqual({ mode: 'chosen', memberIds: [sara.userId] });
    expect(await refusal(await read(ali))).toBe('403 FORBIDDEN');
    expect(await refusal(await setFor(ali, finance, { mode: 'all' }))).toBe('403 FORBIDDEN');
    for (const wrong of [
      { mode: 'chosen' },
      { mode: 'chosen', memberIds: [] },
      { mode: 'all', memberIds: [ali.userId] },
      { mode: 'chosen', memberIds: [randomUUID()] }, // nobody of this team
    ])
      expect(await refusal(await setFor(sara, finance, wrong)), JSON.stringify(wrong)).toBe(
        '400 VALIDATION_FAILED',
      );
    expect(await json(await read(sara))).toEqual(saved);

    const other = await seedAccount(app.pg, 'Other', 'other@example.test');
    const beta = await seedOrganization(app.pg, other.userId, 'Beta Co', 'active');
    const stranger = await sessionOf(other.userId, beta);
    expect(await refusal(await setFor(stranger, finance, { mode: 'all' }, beta))).toBe('404 NOT_FOUND');
    // A personal account has nobody to choose from.
    const alone = await sessionOf(other.userId, other.accountId);
    expect((await setFor(alone, finance, { mode: 'all' }, other.accountId)).status).toBeGreaterThanOrEqual(
      400,
    );

    const items = await json<{ slug: string; availableToMe: boolean }[]>(
      await call(listAgents, request(ali, 'GET', '/agents')),
    );
    expect(contractErrorsForArray('Agent', items)).toEqual([]);
    expect(items.filter((a) => !a.availableToMe).map((a) => a.slug)).toEqual(['finance']);
  });

  it('US-154 the others cannot mention, pick, retry or schedule it, also by direct request; Sara can', async () => {
    await json(await setFor(sara, finance, { mode: 'all' }));
    const old = await threadOf(ali);
    app.models.use({ chunks: ['Fees are 5 SAR.'] });
    await json(await send(ali, old, { content: '@Finance what are the fees?' }), 202);
    await app.settle();
    const task = (await json<{ id: string }>(await track(ali, finance), 201)).id;
    const saras = (await json<{ id: string }>(await track(sara, finance), 201)).id;

    await json(await setFor(sara, finance, only(sara)));
    // Ali's tracking task waits; Sara's goes on.
    expect(await taskState(task)).toEqual({ status: 'paused', paused_reason: 'agent_disabled' });
    expect(await taskState(saras)).toMatchObject({ status: 'active' });

    app.models.reset();
    const mention = await send(ali, old, { content: '@Finance and now?' });
    expect(mention.status).toBe(422);
    const problem = (await mention.json()) as { notices: Body[] };
    expect(problem.notices[0]).toMatchObject({
      code: 'AGENT_NOT_AVAILABLE',
      suggestions: [{ agentId: finance }],
    });
    // Without a mention the chat does not go on with Finance either (RULE-002).
    await send(ali, old, { content: 'and last month?' });
    await app.settle();
    expect(app.models.calls).toEqual([]);
    const history = await json<{
      items: { id: string; agent: { agentId: string } | null; content: string }[];
    }>(
      await call(listMessages, request(ali, 'GET', `/threads/${old}/messages?limit=100`), { threadId: old }),
    );
    const byFinance = history.items.filter((m) => m.agent?.agentId === finance);
    expect(byFinance).toHaveLength(1); // readable, and nothing new
    expect(byFinance[0]!.content).toContain('5 SAR');

    expect((await send(ali, old, { content: 'hello', agentIds: [finance] })).status).toBe(422);
    const messageId = byFinance[0]!.id;
    await app.db.query(`update public.message set status = 'failed' where id = $1`, [messageId]);
    const retry = await call(retryMessage, request(ali, 'POST', `/messages/${messageId}/retry`), {
      messageId,
    });
    expect(await refusal(retry)).toBe('422 AGENT_DISABLED');

    expect(await refusal(await track(ali, finance))).toBe('422 AGENT_DISABLED');
    const resume = await call(
      patchTask,
      request(ali, 'PATCH', `/scheduled-tasks/${task}`, { status: 'active' }),
      { taskId: task },
    );
    expect(await refusal(resume)).toBe('422 AGENT_DISABLED');

    await json(await send(sara, await threadOf(sara), { content: '@Finance hello' }), 202);
    await app.settle();
  });

  it('US-154 "@team" asks only the agents the person may use', async () => {
    const thread = await threadOf(ali);
    app.models.reset();
    const res = await send(ali, thread, { content: '@team hello' });
    const body = JSON.stringify(await res.json());
    expect(body).not.toContain(finance);
    expect(body).toContain(hr);
    await app.settle();
  });

  it('TC-537 the last person leaves: nobody gets it by accident; for all again, everybody has it', async () => {
    await json(await setFor(sara, hr, only(ali)));
    const removed = await call(removeMember, request(sara, 'DELETE', `/account/members/${ali.userId}`), {
      userId: ali.userId,
    });
    expect(removed.status).toBeLessThan(300);
    const [left] = await app.db.query<{ n: number }>(
      `select count(*)::int as n from public.agent_member where agent_id = $1`,
      [hr],
    );
    expect(left!.n).toBe(0);
    const nora = await sessionOf(await seedMember(app.pg, team, 'nora@example.test'));
    expect((await send(nora, await threadOf(nora), { content: '@HR hello' })).status).toBe(422);
    await json(await setFor(sara, hr, { mode: 'all' }));
    await json(await send(nora, await threadOf(nora), { content: '@HR hello' }), 202);
    await app.settle();
  });
});
