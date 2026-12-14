import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as retryReply } from '@/app/api/v1/messages/[messageId]/retry/route';
import { GET as listThreads, POST as createThread } from '@/app/api/v1/threads/route';
import {
  DELETE as trashThread,
  GET as getThread,
  PATCH as patchThread,
} from '@/app/api/v1/threads/[threadId]/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { POST as restoreThread } from '@/app/api/v1/threads/[threadId]/restore/route';
import { POST as stopTurn } from '@/app/api/v1/threads/[threadId]/turns/[turnId]/stop/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { BASELINE_TEXT, DISCLAIMERS } from '@/modules/agents';
import { verifyConfirmToken } from '@/modules/chat';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * Slice 3 chat: US-004, US-011..US-017, US-051, US-053, US-054 (and TC-024, TC-031 from slice 2).
 * Real services and SQL on PGlite; fake AI models (no network). Turn runners are awaited with app.settle().
 */

let app: TestApp;
let cookie: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

interface Msg {
  id: string;
  authorType: string;
  agent: { agentId: string; name: string } | null;
  content: string;
  status: string;
  mode: string | null;
  round: number | null;
  turnId: string | null;
  systemCode: string | null;
  createdAt: string;
}

beforeAll(async () => {
  app = await createTestApp();
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  app.models.reset();
  app.live.length = 0;
  app.sleeps.length = 0;
  await app.db.query(`delete from public.thread`);
  await app.db.query(`delete from public.ai_usage`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(`update public.agent set enabled = true, model_connection_id = null, model_id = null`);
  await app.db.query(`update public.owner_settings set answer_language = 'auto', ui_language = 'en',
    light_model_connection_id = null, light_model_id = null`);
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from secure.secret`);
  await app.db.query(`delete from ops.model_list_cache`);
  await app.db.query(`delete from public.data_transfer_ack`);
});

async function addConnection(
  role: 'primary' | 'backup' = 'primary',
  provider = 'openai',
  models = ['fast-model-1', 'smart-model-2'],
): Promise<string> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, `sk-valid-${role}-a9F2`);
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', $2, $3, 'a9F2', $4, 'active', now()) returning id`,
    [app.owner.accountId, role, provider, secretId],
  );
  await app.db.query(
    `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at) values ($1, $2, $3::jsonb, now())`,
    [
      row!.id,
      app.owner.accountId,
      { items: models.map((id) => ({ id, name: id, contextWindow: null, supportsTools: null })) },
    ],
  );
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, $2, 1)
     on conflict do nothing`,
    [app.owner.accountId, provider],
  );
  return row!.id;
}

async function agentId(slug: string): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(`select id from public.agent where slug = $1`, [slug]);
  return row!.id;
}

async function newThread(title?: string): Promise<string> {
  const res = await call(
    createThread,
    apiRequest('POST', '/threads', {
      cookie,
      body: title ? { title } : {},
      headers: { 'idempotency-key': randomUUID() },
    }),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as { id: string };
  expect(contractErrors('Thread', body)).toEqual([]);
  return body.id;
}

async function send(threadId: string, body: Record<string, unknown>, locale = 'en'): Promise<Response> {
  return call(
    sendMessage,
    apiRequest('POST', `/threads/${threadId}/messages`, {
      cookie,
      body,
      headers: { 'idempotency-key': randomUUID(), 'accept-language': locale },
    }),
    { threadId },
  );
}

async function messages(threadId: string, locale = 'en'): Promise<Msg[]> {
  const res = await call(
    listMessages,
    apiRequest('GET', `/threads/${threadId}/messages?limit=100`, {
      cookie,
      headers: { 'accept-language': locale },
    }),
    { threadId },
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { items: Msg[]; nextCursor: string | null };
  expect(contractErrorsForArray('Message', body.items)).toEqual([]);
  return body.items.reverse(); // oldest first
}

const agentReplies = (list: Msg[]) => list.filter((m) => m.authorType === 'agent');

describe('US-013 send a message and see replies (API-040, API-041)', () => {
  it('US-013 TC-037 RULE-007 TC-024 a reply streams into the thread with the agent label', async () => {
    await addConnection();
    const thread = await newThread();
    app.models.use({ chunks: ['Step 1. ', 'Step 2. ', 'Step 3.'] });
    const res = await send(thread, { content: '@BA list gap analysis steps' });
    expect(res.status).toBe(202);
    const accepted = (await res.json()) as Record<string, unknown>;
    expect(contractErrors('SendMessageAccepted', accepted)).toEqual([]);
    expect(accepted).toMatchObject({ queued: false, notices: [], realtimeChannel: `thread:${thread}` });
    await app.settle();
    const list = await messages(thread);
    expect(list.map((m) => m.authorType)).toEqual(['owner', 'agent']);
    const reply = list[1]!;
    expect(reply).toMatchObject({
      content: 'Step 1. Step 2. Step 3.',
      status: 'complete',
      mode: 'single',
      round: 1,
    });
    expect(reply.agent).toEqual({ agentId: await agentId('business-analyst'), name: 'Business Analyst' });
    // Live deltas then completion (ADR-017).
    const events = app.live.filter((e) => e.threadId === thread).map((e) => e.event);
    expect(events).toContain('message.delta');
    expect(events).toContain('message.completed');
    expect(
      app.live
        .filter((e) => e.event === 'message.delta')
        .map((e) => e.payload.text)
        .join(''),
    ).toBe('Step 1. Step 2. Step 3.');
  });

  it('US-013 RULE-007 the agent label follows the UI language (Arabic name)', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@Finance hi' });
    await app.settle();
    const [, reply] = await messages(thread, 'ar');
    expect(reply!.agent!.name).toBe('المالية');
  });

  it('US-013 TC-038 RULE-009 EC-052 an empty or mention-only message is not sent', async () => {
    await addConnection();
    const thread = await newThread();
    for (const content of ['   ', '   @BA   ', '@BA @PM']) {
      const res = await send(thread, { content });
      expect(res.status).toBe(422);
      expect(((await res.json()) as { code: string }).code).toBe('MESSAGE_EMPTY');
    }
    expect(await messages(thread)).toEqual([]);
    expect(app.models.calls).toHaveLength(0);
  });

  it('US-013 TC-039 RULE-009 EC-053 20,000 characters are sent, 20,001 are refused with the limit', async () => {
    await addConnection();
    const thread = await newThread();
    const ok = await send(thread, { content: `@BA ${'a'.repeat(20_000 - 4)}` });
    expect(ok.status).toBe(202);
    const tooLong = await send(thread, { content: `@BA ${'a'.repeat(20_001 - 4)}` });
    expect(tooLong.status).toBe(422);
    const problem = (await tooLong.json()) as { code: string; detail: string; maxLength: number };
    expect(problem.code).toBe('MESSAGE_TOO_LONG');
    expect(problem.maxLength).toBe(20_000);
    expect(problem.detail).toMatch(/document/);
    await app.settle();
  });

  it('US-013 TC-040 EC-007 a message sent while replies run is queued and processed after them', async () => {
    await addConnection();
    const thread = await newThread();
    app.models.use({ chunks: ['a', 'b', 'c'], delayMs: 30 });
    // Do not run the first turn yet: hold the scheduler.
    const first = await send(thread, { content: '@BA @PM first question' });
    const second = await send(thread, { content: '@Legal second question' });
    expect(((await first.json()) as { queued: boolean }).queued).toBe(false);
    expect(((await second.json()) as { queued: boolean }).queued).toBe(true);
    await app.settle();
    const list = await messages(thread);
    // Replies of the queued message come only after both replies of the first message.
    expect(agentReplies(list).map((m) => m.agent!.name)).toEqual([
      'Business Analyst',
      'Product Manager',
      'Legal & Compliance',
    ]);
    expect(list.filter((m) => m.authorType === 'owner')).toHaveLength(2);
    expect(list.every((m) => m.status === 'complete')).toBe(true);
    // The second turn saw the first turn's replies as history.
    const legalCall = app.models.calls.at(-1)!;
    expect(legalCall.messages.map((m) => m.text).join('\n')).toContain('[Product Manager]');
  });

  it('US-013 TC-037 API-042 Stop ends the reply and keeps the text so far', async () => {
    await addConnection();
    const thread = await newThread();
    app.models.use({ chunks: Array.from({ length: 50 }, (_, i) => `t${i} `), delayMs: 15 });
    const res = await send(thread, { content: '@BA list 20 techniques' });
    const { turnId } = (await res.json()) as { turnId: string };
    await new Promise((r) => setTimeout(r, 150));
    const stop = await call(
      stopTurn,
      apiRequest('POST', `/threads/${thread}/turns/${turnId}/stop`, { cookie }),
      { threadId: thread, turnId },
    );
    expect(stop.status).toBe(202);
    const body = (await stop.json()) as Record<string, unknown>;
    expect(contractErrors('ChatTurn', body)).toEqual([]);
    expect(body.status).toBe('stopping');
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply!.status).toBe('stopped');
    expect(reply!.content.length).toBeGreaterThan(0);
    expect(reply!.content).not.toContain('t49');
    const again = await call(
      stopTurn,
      apiRequest('POST', `/threads/${thread}/turns/${turnId}/stop`, { cookie }),
      { threadId: thread, turnId },
    );
    expect(again.status).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe('TURN_NOT_RUNNING');
  });

  it('US-013 API-041 409 NO_AI_CONNECTION and 428 TRANSFER_NOTICE_REQUIRED, nothing stored', async () => {
    const thread = await newThread();
    const none = await send(thread, { content: '@BA hello' });
    expect(none.status).toBe(409);
    expect(((await none.json()) as { code: string }).code).toBe('NO_AI_CONNECTION');
    await addConnection();
    await app.db.query(`delete from public.data_transfer_ack`);
    const notice = await send(thread, { content: '@BA hello' });
    expect(notice.status).toBe(428);
    expect(await messages(thread)).toEqual([]);
  });

  it('US-013 API-041 the same Idempotency-Key replays the stored response without a second message', async () => {
    await addConnection();
    const thread = await newThread();
    const key = randomUUID();
    const req = () =>
      call(
        sendMessage,
        apiRequest('POST', `/threads/${thread}/messages`, {
          cookie,
          body: { content: '@BA once' },
          headers: { 'idempotency-key': key },
        }),
        { threadId: thread },
      );
    const a = await req();
    await app.settle();
    const b = await req();
    expect(b.status).toBe(202);
    expect(await b.json()).toEqual(await a.json());
    expect((await messages(thread)).filter((m) => m.authorType === 'owner')).toHaveLength(1);
  });
});

describe('US-014 @mentions (RULE-001, RULE-005, RULE-006)', () => {
  it('US-014 TC-041 RULE-001 only the mentioned agents reply, in mention order', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@Legal @Finance review this contract' });
    await app.settle();
    const replies = agentReplies(await messages(thread));
    expect(replies.map((m) => m.agent!.name)).toEqual(['Legal & Compliance', 'Finance']);
    expect(replies.every((m) => m.mode === 'multi')).toBe(true);
    expect(app.models.calls).toHaveLength(2);
    // RULE-004: Finance saw Legal's reply of this round.
    expect(app.models.calls[1]!.messages.at(-1)!.text).toContain('[Legal & Compliance]');
  });

  it('US-014 TC-042 RULE-006 Arabic name, alias and case all reach the Business Analyst', async () => {
    await addConnection();
    for (const content of [
      '@ba what next?',
      '@BA what next?',
      '@محلل الأعمال ما التالي؟',
      '@محلل_الأعمال ما التالي؟',
    ]) {
      const thread = await newThread();
      const res = await send(thread, { content });
      expect(res.status).toBe(202);
      const body = (await res.json()) as { addressees: { name: string }[] };
      expect(body.addressees.map((a) => a.name)).toEqual(['Business Analyst']);
    }
    await app.settle();
  });

  it('US-014 TC-043 EC-005 the same agent mentioned twice replies once', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@BA @Business_Analyst scope please' });
    await app.settle();
    expect(agentReplies(await messages(thread))).toHaveLength(1);
    expect(app.models.calls).toHaveLength(1);
  });

  it('US-014 TC-044 RULE-005 EC-002 unknown mention: no call for it, "Did you mean @Legal?", Finance replies', async () => {
    await addConnection();
    const thread = await newThread();
    const res = await send(thread, { content: '@Lawyer and @Finance check this' });
    expect(res.status).toBe(202);
    const body = (await res.json()) as {
      notices: { code: string; mention: string; suggestions: { name: string }[] }[];
    };
    expect(body.notices).toHaveLength(1);
    expect(body.notices[0]).toMatchObject({ code: 'AGENT_NOT_FOUND', mention: 'Lawyer' });
    expect(body.notices[0]!.suggestions.length).toBeLessThanOrEqual(3);
    // CR-016 (ENH-015): the new alias «Planner» is also close to «Lawyer», so Legal need not be first any more.
    expect(body.notices[0]!.suggestions.map((s) => s.name)).toContain('Legal & Compliance');
    await app.settle();
    expect(agentReplies(await messages(thread)).map((m) => m.agent!.name)).toEqual(['Finance']);
    expect(app.models.calls).toHaveLength(1);
  });

  it('US-014 RULE-005 only unknown mentions → 422 NO_VALID_ADDRESSEE with suggestions, nothing stored', async () => {
    await addConnection();
    const thread = await newThread();
    const res = await send(thread, { content: '@Lawyer check this' });
    expect(res.status).toBe(422);
    const problem = (await res.json()) as { code: string; notices: unknown[] };
    expect(problem.code).toBe('NO_VALID_ADDRESSEE');
    expect(problem.notices).toHaveLength(1);
    expect(await messages(thread)).toEqual([]);
    expect(app.models.calls).toHaveLength(0);
  });

  it('US-014 TC-045 EC-003 a disabled agent: "Agent disabled" with the agent to enable, 0 AI calls', async () => {
    await addConnection();
    const ux = await agentId('ux');
    await app.db.query(`update public.agent set enabled = false where id = $1`, [ux]);
    const thread = await newThread();
    const only = await send(thread, { content: '@UX hi' });
    expect(only.status).toBe(422);
    const problem = (await only.json()) as {
      code: string;
      notices: { code: string; suggestions: { agentId: string }[] }[];
    };
    expect(problem.code).toBe('NO_VALID_ADDRESSEE');
    expect(problem.notices[0]).toMatchObject({ code: 'AGENT_DISABLED', suggestions: [{ agentId: ux }] });
    const mixed = await send(thread, { content: '@UX @PM hi' });
    expect(mixed.status).toBe(202);
    expect(((await mixed.json()) as { notices: { code: string }[] }).notices[0]!.code).toBe('AGENT_DISABLED');
    await app.settle();
    expect(agentReplies(await messages(thread)).map((m) => m.agent!.name)).toEqual(['Product Manager']);
    expect(app.models.calls).toHaveLength(1);
  });

  it('US-014 an e-mail address is not a mention', async () => {
    await addConnection();
    const thread = await newThread();
    const res = await send(thread, { content: '@PM write to sara@example.com about it' });
    expect(((await res.json()) as { notices: unknown[] }).notices).toEqual([]);
    await app.settle();
  });
});

describe('US-015 messages without a mention (RULE-002)', () => {
  it('US-015 TC-047 EC-004 a new web thread without a mention needs the picker: 422, 0 AI calls', async () => {
    await addConnection();
    const thread = await newThread();
    const res = await send(thread, { content: 'hello' });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { code: string }).code).toBe('ROUTING_PICKER_REQUIRED');
    expect(await messages(thread)).toEqual([]);
    expect(app.models.calls).toHaveLength(0);
    // The picker sends the chosen agents.
    const picked = await send(thread, { content: 'hello', agentIds: [await agentId('ux')] });
    expect(picked.status).toBe(202);
    await app.settle();
    expect(agentReplies(await messages(thread)).map((m) => m.agent!.name)).toEqual(['UX']);
  });

  it('US-015 TC-046 RULE-002 a follow-up without a mention goes to the previous addressee', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@PM what is the scope?' });
    await app.settle();
    const res = await send(thread, { content: 'and the risks?' });
    expect(res.status).toBe(202);
    expect(((await res.json()) as { addressees: { name: string }[] }).addressees.map((a) => a.name)).toEqual([
      'Product Manager',
    ]);
    await app.settle();
    expect(agentReplies(await messages(thread)).map((m) => m.agent!.name)).toEqual([
      'Product Manager',
      'Product Manager',
    ]);
  });
});

describe('US-016 confirmation above 4 agents (RULE-003)', () => {
  it('US-016 TC-049 4 agents reply without confirmation; 5 agents need it before any AI call', async () => {
    await addConnection();
    const thread = await newThread();
    const four = await send(thread, { content: '@BA @PM @Legal @UX ideas?' });
    expect(four.status).toBe(202);
    await app.settle();
    expect(app.models.calls).toHaveLength(4);
    app.models.reset();

    const five = await send(thread, { content: '@BA @PM @Legal @UX @HR ideas?' });
    expect(five.status).toBe(409);
    const problem = (await five.json()) as {
      code: string;
      confirmToken: string;
      agents: { name: string }[];
      detail: string;
    };
    expect(problem.code).toBe('CONFIRMATION_REQUIRED');
    expect(contractErrors('Problem', problem)).toEqual([]);
    expect(problem.agents).toHaveLength(5);
    expect(problem.detail).toContain('5 agents will reply');
    expect(app.models.calls).toHaveLength(0);

    // A token for another message does not work; the right one does.
    const wrong = await send(thread, {
      content: '@BA @PM @Legal @UX @HR other?',
      confirmToken: problem.confirmToken,
    });
    expect(wrong.status).toBe(409);
    const ok = await send(thread, {
      content: '@BA @PM @Legal @UX @HR ideas?',
      confirmToken: problem.confirmToken,
    });
    expect(ok.status).toBe(202);
    await app.settle();
    expect(app.models.calls).toHaveLength(5);
  });

  it('US-016 TC-050 @team always asks; cancelling sends nothing; the token expires after 5 minutes', async () => {
    await addConnection();
    const thread = await newThread();
    const res = await send(thread, { content: '@team ideas?' });
    expect(res.status).toBe(409);
    const problem = (await res.json()) as { confirmToken: string; agents: unknown[] };
    expect(problem.agents).toHaveLength(8);
    // Cancel = the client does nothing.
    expect(await messages(thread)).toEqual([]);
    expect(app.models.calls).toHaveLength(0);
    const ids = (await app.db.query<{ id: string }>(`select id from public.agent order by created_at`)).map(
      (r) => r.id,
    );
    expect(
      verifyConfirmToken(
        Buffer.alloc(1),
        problem.confirmToken,
        {
          accountId: app.owner.accountId,
          threadId: thread,
          content: '@team ideas?',
          agentIds: ids,
          discuss: false,
        },
        app.clock.now(),
      ),
    ).toBe(false);
    app.clock.minutes(6);
    const late = await send(thread, { content: '@team ideas?', confirmToken: problem.confirmToken });
    expect(late.status).toBe(409);
  });
});

describe('US-017 discuss and cross-check (RULE-004)', () => {
  it('US-017 TC-051 discuss: round 1 answers, one review round, a consolidated answer by the first agent, ≤ 3 rounds', async () => {
    await addConnection();
    const thread = await newThread();
    const res = await send(thread, { content: '@BA @PM scope for MVP?', discuss: true });
    expect(res.status).toBe(202);
    await app.settle();
    const replies = agentReplies(await messages(thread));
    expect(replies.map((m) => [m.agent!.name, m.mode, m.round])).toEqual([
      ['Business Analyst', 'multi', 1],
      ['Product Manager', 'multi', 1],
      ['Business Analyst', 'review', 2],
      ['Product Manager', 'review', 2],
      ['Business Analyst', 'consolidated', 3],
    ]);
    expect(Math.max(...replies.map((m) => m.round!))).toBeLessThanOrEqual(3);
    // TC-052 / EC-008: the consolidator gets every answer and review and must list every disagreement.
    const last = app.models.calls.at(-1)!.messages.at(-1)!.text;
    expect(last).toContain('[Product Manager (answer)]');
    expect(last).toContain('[Product Manager (review)]');
    expect(last).toMatch(/every disagreement/);
    expect(last).toMatch(/Never leave out or soften a disagreement/);
  });

  it('US-017 TC-053 discuss off: each agent replies once, no review rounds', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@BA @PM scope for MVP?', discuss: false });
    await app.settle();
    expect(agentReplies(await messages(thread)).map((m) => m.round)).toEqual([1, 1]);
  });

  it('US-017 RULE-004 the owner can stop a discussion; later rounds do not run', async () => {
    await addConnection();
    const thread = await newThread();
    app.models.use({ chunks: Array.from({ length: 40 }, () => 'x '), delayMs: 10 });
    const res = await send(thread, { content: '@BA @PM scope?', discuss: true });
    const { turnId } = (await res.json()) as { turnId: string };
    await new Promise((r) => setTimeout(r, 120));
    await call(stopTurn, apiRequest('POST', `/threads/${thread}/turns/${turnId}/stop`, { cookie }), {
      threadId: thread,
      turnId,
    });
    await app.settle();
    const replies = agentReplies(await messages(thread));
    expect(replies.length).toBeLessThan(5);
    expect(replies.some((m) => m.mode === 'consolidated')).toBe(false);
    const [turn] = await app.db.query<{ status: string }>(
      `select status from public.chat_turn where id = $1`,
      [turnId],
    );
    expect(turn!.status).toBe('stopped');
  });
});

describe('US-004 AI provider problems (RULE-052, ModelGateway)', () => {
  it('US-004 TC-012 EC-014 a revoked key stops calls on that connection and tells the owner', async () => {
    const conn = await addConnection();
    const thread = await newThread();
    app.models.use({ status: 401 });
    await send(thread, { content: '@BA hi' });
    await app.settle();
    let [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'failed', systemCode: 'AI_KEY_INVALID', content: '' });
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [conn],
    );
    expect(row!.status).toBe('invalid');
    expect(app.models.calls).toHaveLength(1);
    // The next question makes no call on that connection.
    await send(thread, { content: '@BA again' });
    await app.settle();
    reply = (await messages(thread)).at(-1);
    expect(reply).toMatchObject({ status: 'failed', systemCode: 'AI_KEY_INVALID' });
    expect(app.models.calls).toHaveLength(1);
  });

  it('US-004 TC-013 EC-015 out of credit: alert, exactly 1 call, no retry', async () => {
    const conn = await addConnection();
    const thread = await newThread();
    app.models.use({ status: 429, responseBody: '{"error":{"code":"insufficient_quota"}}' });
    await send(thread, { content: '@BA hi' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'failed', systemCode: 'AI_OUT_OF_CREDIT' });
    expect(app.models.calls).toHaveLength(1);
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [conn],
    );
    expect(row!.status).toBe('out_of_credit');
  });

  it('US-004 TC-014 EC-016 DEF-021 rate limit: at most 3 retries within 60 seconds, then "rate limited"', async () => {
    const conn = await addConnection();
    const thread = await newThread();
    app.models.use({ status: 429 });
    const start = app.clock.now().getTime();
    await send(thread, { content: '@BA hi' });
    await app.settle();
    const [, reply] = await messages(thread);
    // DEF-021: the reason is shown as a rate limit (was the generic "agent busy").
    expect(reply).toMatchObject({ status: 'failed', systemCode: 'AI_RATE_LIMITED' });
    expect(app.models.calls).toHaveLength(4); // first attempt + 3 retries
    expect(app.sleeps).toHaveLength(3);
    expect(app.clock.now().getTime() - start).toBeLessThan(60_000);
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [conn],
    );
    expect(row!.status).toBe('active');
  });

  it('DEF-021 a Groq free-tier 429 that links the billing page is a rate limit: the connection stays active', async () => {
    const conn = await addConnection('primary', 'groq', ['openai/gpt-oss-120b']);
    await app.db.query(`delete from public.notification where link = '/settings/ai'`);
    const thread = await newThread();
    app.models.use({
      status: 429,
      retryAfterSeconds: 45,
      responseBody: JSON.stringify({
        error: {
          message:
            'Rate limit reached for model `qwen/qwen3-32b` in organization `org_x` service tier `on_demand` on tokens per day (TPD): Limit 500000, Used 499000, Requested 2000. Please try again in 2m52.8s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing',
          type: 'tokens',
          code: 'rate_limit_exceeded',
        },
      }),
    });
    await send(thread, { content: '@BA hi' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'failed', systemCode: 'AI_RATE_LIMITED' });
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [conn],
    );
    expect(row!.status).toBe('active');
    const alerts = await app.db.query(`select 1 from public.notification where link = '/settings/ai'`);
    expect(alerts).toHaveLength(0); // no "out of credit" alert
  });

  it('TC-207 DEF-020 a request too large for the model limit (413) is not retried unchanged and says so', async () => {
    await addConnection('primary', 'groq', ['openai/gpt-oss-120b']);
    const thread = await newThread();
    app.models.use({
      status: 413,
      responseBody: JSON.stringify({
        error: {
          message:
            'Request too large for model `openai/gpt-oss-120b` in organization `org_x` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 11234, please reduce your message size and try again.',
          type: 'tokens',
          code: 'rate_limit_exceeded',
        },
      }),
    });
    await send(thread, { content: '@BA hi' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'failed', systemCode: 'AI_REQUEST_TOO_LARGE' });
    expect(app.models.calls).toHaveLength(1);
  });

  it('TC-206 DEF-021 a connection wrongly marked out of credit recovers on the next successful call', async () => {
    const conn = await addConnection();
    await app.db.query(`update public.ai_connection set status = 'out_of_credit' where id = $1`, [conn]);
    const thread = await newThread();
    await send(thread, { content: '@BA hi' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'complete' });
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [conn],
    );
    expect(row!.status).toBe('active');
  });

  it('TC-206 DEF-021 a parked out-of-credit connection that still has no credit gets one call only and stays parked', async () => {
    const conn = await addConnection();
    await app.db.query(`update public.ai_connection set status = 'out_of_credit' where id = $1`, [conn]);
    const thread = await newThread();
    app.models.use({ status: 402 });
    await send(thread, { content: '@BA hi' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'failed', systemCode: 'AI_OUT_OF_CREDIT' });
    expect(app.models.calls).toHaveLength(1);
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [conn],
    );
    expect(row!.status).toBe('out_of_credit');
  });

  it('TC-208 DEF-019 with no agent model, a Groq connection uses a tool-capable chat model, not the first listed', async () => {
    await addConnection('primary', 'groq', [
      'allam-2-7b',
      'canopylabs/orpheus-arabic-saudi',
      'canopylabs/orpheus-v1-english',
      'meta-llama/llama-prompt-guard-2-22m',
      'meta-llama/llama-prompt-guard-2-86m',
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'openai/gpt-oss-safeguard-20b',
      'qwen/qwen3.8-27b',
      'whisper-large-v3',
      'whisper-large-v3-turbo',
    ]);
    const thread = await newThread();
    await send(thread, { content: '@BA hi' });
    await app.settle();
    expect(app.models.calls.map((c) => c.target.modelId)).toEqual(['openai/gpt-oss-120b']);
    expect(app.models.calls[0]!.target.provider).toBe('groq');
  });

  it('US-004 RULE-052 retries never go past 60 seconds (a long Retry-After ends them early)', async () => {
    await addConnection();
    const thread = await newThread();
    app.models.use({ status: 429, retryAfterSeconds: 40 });
    await send(thread, { content: '@BA hi' });
    await app.settle();
    expect(app.models.calls).toHaveLength(2);
    expect(app.sleeps.reduce((a, b) => a + b, 0)).toBeLessThan(60_000);
  });

  it('US-004 TC-015 EC-017 a reply cut part-way keeps its text as incomplete; Retry regenerates it', async () => {
    await addConnection();
    const thread = await newThread();
    app.models.sequence([
      { chunks: ['Part one. ', 'Part two. ', 'never'], failAfter: 2 },
      { chunks: ['Full answer.'] },
    ]);
    await send(thread, { content: '@BA explain' });
    await app.settle();
    let [, reply] = await messages(thread);
    expect(reply).toMatchObject({
      status: 'incomplete',
      content: 'Part one. Part two. ',
      systemCode: 'AI_REPLY_INCOMPLETE',
    });
    expect(app.models.calls).toHaveLength(1); // no retry after text was shown

    const retry = await call(
      retryReply,
      apiRequest('POST', `/messages/${reply!.id}/retry`, {
        cookie,
        headers: { 'idempotency-key': randomUUID() },
      }),
      { messageId: reply!.id },
    );
    expect(retry.status).toBe(202);
    expect(contractErrors('ChatTurn', await retry.json())).toEqual([]);
    await app.settle();
    [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'complete', content: 'Full answer.', systemCode: null });

    const conflict = await call(
      retryReply,
      apiRequest('POST', `/messages/${reply!.id}/retry`, {
        cookie,
        headers: { 'idempotency-key': randomUUID() },
      }),
      { messageId: reply!.id },
    );
    expect(conflict.status).toBe(409);
  });

  it('US-004 TC-016 the backup connection answers when the primary fails', async () => {
    await addConnection('primary', 'openai');
    const backup = await addConnection('backup', 'anthropic', ['backup-model']);
    const thread = await newThread();
    app.models.use((target) =>
      target.provider === 'openai' ? { status: 500 } : { chunks: ['From backup.'] },
    );
    await send(thread, { content: '@BA hi' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply).toMatchObject({ status: 'complete', content: 'From backup.' });
    const backupCalls = app.models.calls.filter((c) => c.target.provider === 'anthropic');
    expect(backupCalls).toHaveLength(1);
    expect(backupCalls[0]!.target.modelId).toBe('backup-model');
    const [usage] = await app.db.query<{ connection_id: string }>(
      `select connection_id from public.ai_usage`,
    );
    expect(usage!.connection_id).toBe(backup);
  });

  it('US-010 TC-031 the model chosen for an agent is the model called; usage and cost are metered', async () => {
    const conn = await addConnection();
    const legal = await agentId('legal');
    await app.db.query(
      `update public.agent set model_connection_id = $1, model_id = 'smart-model-2' where id = $2`,
      [conn, legal],
    );
    await app.db.query(
      `insert into ops.model_price (account_id, connection_id, model_id, input_micros_per_mtok, output_micros_per_mtok)
       values ($1, $2, 'smart-model-2', 3000000, 15000000)`,
      [app.owner.accountId, conn],
    );
    const thread = await newThread();
    app.models.use({ chunks: ['ok'], usage: { input: 1_000, output: 200 } });
    await send(thread, { content: '@Legal @BA check' });
    await app.settle();
    expect(app.models.calls.map((c) => c.target.modelId)).toEqual(['smart-model-2', 'fast-model-1']);
    const usage = await app.db.query<{
      agent_id: string;
      model_id: string;
      tokens_in: number;
      tokens_out: number;
      cost: string;
      job_kind: string;
    }>(
      `select agent_id, model_id, tokens_in, tokens_out, cost_micros_usd::text as cost, job_kind from public.ai_usage
       order by created_at`,
    );
    expect(usage[0]).toMatchObject({
      agent_id: legal,
      model_id: 'smart-model-2',
      tokens_in: 1000,
      tokens_out: 200,
      job_kind: 'chat_reply',
    });
    expect(Number(usage[0]!.cost)).toBe(6_000); // 1000 × $3/M + 200 × $15/M = $0.006
    await app.db.query(`delete from ops.model_price`);
  });
});

describe('US-051 answer language (RULE-055)', () => {
  it('US-051 TC-158 an Arabic question gets an Arabic answer; an English question an English one', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@BA ما هي خطوات تحليل الفجوات؟' });
    await send(thread, { content: '@BA what are the gap analysis steps?' });
    await app.settle();
    expect(app.models.calls[0]!.system).toContain('Answer in Arabic.');
    expect(app.models.calls[1]!.system).toContain('Answer in English.');
  });

  it('US-051 TC-159 EC-001 a mostly Arabic message with English terms is answered in Arabic', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, {
      content: '@BA أريد خطة واضحة لمشروع جديد يعتمد على API و SaaS مع مراجعة شاملة للمتطلبات قبل MVP',
    });
    await app.settle();
    expect(app.models.calls[0]!.system).toContain('Answer in Arabic.');
  });

  it('US-051 TC-160 a fixed answer language overrides the message language', async () => {
    await addConnection();
    await app.db.query(`update public.owner_settings set answer_language = 'en'`);
    const thread = await newThread();
    await send(thread, { content: '@BA ما هي الخطوات؟' });
    await app.settle();
    expect(app.models.calls[0]!.system).toContain('Answer in English.');
  });
});

describe('US-053 / US-054 disclaimers and the securities rule (RULE-058, RULE-059)', () => {
  it('US-053 TC-163 Legal, Finance and HR answers end with the disclaimer in the answer language', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@Legal @Finance @HR is this OK?' });
    await send(thread, { content: '@Legal @Finance @HR هل هذا مقبول؟' });
    await app.settle();
    const replies = agentReplies(await messages(thread));
    expect(replies.map((m) => m.content.split('\n\n').at(-1))).toEqual([
      DISCLAIMERS.legal.en,
      DISCLAIMERS.finance.en,
      DISCLAIMERS.hr.en,
      DISCLAIMERS.legal.ar,
      DISCLAIMERS.finance.ar,
      DISCLAIMERS.hr.ar,
    ]);
  });

  it('US-053 TC-164 the UX agent gets no disclaimer', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@UX review the form' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply!.content).toBe('Reply from fast-model-1.');
  });

  it('US-053 RULE-058 a partial (incomplete) Finance answer still ends with the disclaimer', async () => {
    await addConnection();
    const thread = await newThread();
    app.models.use({ chunks: ['Some ', 'text', 'lost'], failAfter: 2 });
    await send(thread, { content: '@Finance explain sukuk' });
    await app.settle();
    const [, reply] = await messages(thread);
    expect(reply!.status).toBe('incomplete');
    expect(reply!.content.endsWith(DISCLAIMERS.finance.en)).toBe(true);
  });

  it('US-054 TC-167 RULE-059 the Finance prompt carries the securities rule; other agents do not', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: '@Finance @BA should I buy Aramco shares now?' });
    await app.settle();
    expect(app.models.calls[0]!.system).toContain(BASELINE_TEXT.no_securities_advice);
    expect(app.models.calls[1]!.system).not.toContain(BASELINE_TEXT.no_securities_advice);
    expect(app.models.calls[1]!.system).toContain(BASELINE_TEXT.untrusted_content);
  });
});

describe('US-011 / US-012 threads, search and Trash (API-034..039, API-106)', () => {
  it('US-011 TC-033 RULE-008 the first message titles the thread with at most 80 characters; rename works', async () => {
    await addConnection();
    const thread = await newThread();
    await send(thread, { content: `@BA ${'word '.repeat(40)}` });
    await app.settle();
    let res = await call(getThread, apiRequest('GET', `/threads/${thread}`, { cookie }), {
      threadId: thread,
    });
    const body = (await res.json()) as { title: string; lastAddressees: { name: string }[] };
    expect(Array.from(body.title).length).toBeLessThanOrEqual(80);
    expect(body.title.startsWith('@BA word word')).toBe(true);
    expect(body.lastAddressees.map((a) => a.name)).toEqual(['Business Analyst']);
    res = await call(
      patchThread,
      apiRequest('PATCH', `/threads/${thread}`, {
        cookie,
        body: { title: 'Gap analysis', status: 'archived' },
      }),
      { threadId: thread },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ title: 'Gap analysis', status: 'archived' });
    const archived = await call(listThreads, apiRequest('GET', '/threads?status=archived', { cookie }));
    const page = (await archived.json()) as { items: { id: string; title: string }[] };
    expect(contractErrorsForArray('Thread', page.items)).toEqual([]);
    expect(page.items.map((t) => t.title)).toEqual(['Gap analysis']);
    const tooLong = await call(
      patchThread,
      apiRequest('PATCH', `/threads/${thread}`, { cookie, body: { title: 'x'.repeat(81) } }),
      { threadId: thread },
    );
    expect(tooLong.status).toBe(400);
  });

  it('US-011 TC-034 search finds a thread by message content (English and Arabic)', async () => {
    await addConnection();
    const a = await newThread('Plans');
    const b = await newThread('Other');
    await send(a, { content: '@BA prepare the feasibility study' });
    await send(b, { content: '@BA دراسة الجدوى للمشروع' });
    await app.settle();
    const search = async (q: string) => {
      const res = await call(
        listThreads,
        apiRequest('GET', `/threads?q=${encodeURIComponent(q)}`, { cookie }),
      );
      return ((await res.json()) as { items: { id: string }[] }).items.map((t) => t.id);
    };
    expect(await search('feasibility')).toEqual([a]);
    expect(await search('الجدوى')).toEqual([b]);
    expect(await search('nothing-like-this')).toEqual([]);
  });

  it('US-011 threads are paged newest first with an opaque cursor', async () => {
    for (const t of ['one', 'two', 'three']) await newThread(t);
    const first = await call(listThreads, apiRequest('GET', '/threads?limit=2', { cookie }));
    const p1 = (await first.json()) as { items: { title: string }[]; nextCursor: string };
    expect(p1.items).toHaveLength(2);
    const second = await call(
      listThreads,
      apiRequest('GET', `/threads?limit=2&cursor=${p1.nextCursor}`, { cookie }),
    );
    const p2 = (await second.json()) as { items: { title: string }[]; nextCursor: string | null };
    expect([...p1.items, ...p2.items].map((t) => t.title).sort()).toEqual(['one', 'three', 'two']);
    expect(p2.nextCursor).toBeNull();
    const bad = await call(listThreads, apiRequest('GET', '/threads?cursor=bad', { cookie }));
    expect(bad.status).toBe(400);
  });

  it('US-012 TC-035 RULE-008 restore on day 29 with all messages; day 30 permanently gone (410)', async () => {
    await addConnection();
    const keep = await newThread('Keep');
    const lose = await newThread('Lose');
    await send(keep, { content: '@BA one' });
    await app.settle();
    for (const id of [keep, lose]) {
      const res = await call(trashThread, apiRequest('DELETE', `/threads/${id}`, { cookie }), {
        threadId: id,
      });
      expect(res.status).toBe(204);
    }
    // Trashed threads are hidden from the list and from messages.
    const active = await call(listThreads, apiRequest('GET', '/threads', { cookie }));
    expect(((await active.json()) as { items: unknown[] }).items).toEqual([]);
    const trash = await call(listTrash, apiRequest('GET', '/trash', { cookie }));
    const items = ((await trash.json()) as { items: unknown[] }).items;
    expect(contractErrorsForArray('TrashItem', items)).toEqual([]);
    expect(items).toHaveLength(2);

    await app.db.query(`update public.thread set trashed_at = $1 where id = $2`, [
      new Date(app.clock.now().getTime() - 29 * 86_400_000),
      keep,
    ]);
    await app.db.query(`update public.thread set trashed_at = $1 where id = $2`, [
      new Date(app.clock.now().getTime() - 30 * 86_400_000),
      lose,
    ]);
    const restored = await call(restoreThread, apiRequest('POST', `/threads/${keep}/restore`, { cookie }), {
      threadId: keep,
    });
    expect(restored.status).toBe(200);
    expect(((await restored.json()) as { status: string }).status).toBe('active');
    expect(await messages(keep)).toHaveLength(2);
    const gone = await call(restoreThread, apiRequest('POST', `/threads/${lose}/restore`, { cookie }), {
      threadId: lose,
    });
    expect(gone.status).toBe(410);
    const [left] = await app.db.query(`select 1 from public.thread where id = $1`, [lose]);
    expect(left).toBeUndefined();
  });

  it('US-012 TC-036 EC-035 a KB item accepted from a thread survives the thread', async () => {
    const thread = await newThread('Source');
    await app.db.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`); // RULE-016 owner action
      await tx.query(
        `insert into public.kb_item (account_id, body, scope, source_type, content_hash, source_thread_id)
         values ($1, 'Accepted fact', 'shared', 'manual', $2, $3)`,
        [app.owner.accountId, randomUUID(), thread],
      );
    });
    await call(trashThread, apiRequest('DELETE', `/threads/${thread}`, { cookie }), { threadId: thread });
    await app.db.query(`delete from public.thread where id = $1`, [thread]); // purge
    const [item] = await app.db.query<{ source_thread_id: string | null }>(
      `select source_thread_id from public.kb_item where body = 'Accepted fact'`,
    );
    expect(item).toEqual({ source_thread_id: null });
    await app.db.query(`delete from public.kb_item`);
  });

  it('US-012 sending to a trashed thread or an unknown thread is 404', async () => {
    await addConnection();
    const thread = await newThread();
    await call(trashThread, apiRequest('DELETE', `/threads/${thread}`, { cookie }), { threadId: thread });
    expect((await send(thread, { content: '@BA hi' })).status).toBe(404);
    expect((await send(randomUUID(), { content: '@BA hi' })).status).toBe(404);
  });
});

describe('RULE-070 context and summaries', () => {
  it('US-023 TC-075 RULE-070 replies get at most the last 20 messages; older ones are summarised by the light model', async () => {
    const conn = await addConnection();
    await app.db.query(
      `update public.owner_settings set light_model_connection_id = $1, light_model_id = 'fast-model-1'`,
      [conn],
    );
    await app.db.query(`update public.agent set model_connection_id = $1, model_id = 'smart-model-2'`, [
      conn,
    ]);
    const thread = await newThread();
    app.models.use((target, call) =>
      call.system.includes('running summary')
        ? { chunks: ['SUMMARY-1'] }
        : { chunks: [`r ${target.modelId}`] },
    );
    for (let i = 0; i < 16; i++) {
      await send(thread, { content: `@BA question ${i}` });
      await app.settle();
    }
    const summaryCalls = app.models.calls.filter((c) => c.system.includes('running summary'));
    expect(summaryCalls.length).toBeGreaterThanOrEqual(1);
    expect(summaryCalls.every((c) => c.target.modelId === 'fast-model-1')).toBe(true); // RULE-053 light model
    const [row] = await app.db.query<{ running_summary: string }>(
      `select running_summary from public.thread where id = $1`,
      [thread],
    );
    expect(row!.running_summary).toBe('SUMMARY-1');
    const lastReply = app.models.calls.filter((c) => !c.system.includes('running summary')).at(-1)!;
    expect(lastReply.target.modelId).toBe('smart-model-2');
    // Summary + ≤ 20 history messages + the current message.
    expect(lastReply.messages.length).toBeLessThanOrEqual(22);
    expect(lastReply.messages[0]!.text).toContain('SUMMARY-1');
    const [usage] = await app.db.query<{ n: number }>(
      `select count(*)::int as n from public.ai_usage where job_kind = 'thread_summary'`,
    );
    expect(usage!.n).toBeGreaterThanOrEqual(1);
  });

  it('a running turn left by a dead process is closed so the queue moves on', async () => {
    await addConnection();
    const thread = await newThread();
    const ba = await agentId('business-analyst');
    const [turn] = await app.db.query<{ id: string }>(
      `insert into public.chat_turn (account_id, thread_id, addressees, status) values ($1, $2, $3::uuid[], 'running')
       returning id`,
      [app.owner.accountId, thread, [ba]],
    );
    await app.db.query(
      `insert into public.message (account_id, thread_id, turn_id, author_type, agent_id, content, status)
       values ($1, $2, $3, 'agent', $4, 'half', 'streaming')`,
      [app.owner.accountId, thread, turn!.id, ba],
    );
    // Bypass the updated_at trigger to simulate a heartbeat from 10 minutes ago.
    await app.pg.exec(`set session_replication_role = replica`);
    await app.db.query(
      `update public.chat_turn set updated_at = now() - interval '10 minutes' where id = $1`,
      [turn!.id],
    );
    await app.pg.exec(`set session_replication_role = origin`);
    const res = await send(thread, { content: '@BA next' });
    expect(((await res.json()) as { queued: boolean }).queued).toBe(true);
    await app.settle();
    const list = await messages(thread);
    expect(list.find((m) => m.content === 'half')!.status).toBe('incomplete');
    expect(list.at(-1)).toMatchObject({ status: 'complete', authorType: 'agent' });
  });
});

describe('CR-012 the display name stays in the app (D-2, NFR-007)', () => {
  it('US-065 TC-252 RULE-081 the owner display name is never part of a request to the AI provider', async () => {
    const name = 'Zephyrine Quillfeather';
    await app.db.query(`update public.app_user set display_name = $1 where account_id = $2`, [
      name,
      app.owner.accountId,
    ]);
    try {
      await addConnection();
      const thread = await newThread();
      app.models.use({ chunks: ['A short answer.'] });
      expect((await send(thread, { content: '@BA what is a gap analysis?' })).status).toBe(202);
      await app.settle();
      expect(app.models.calls.length).toBeGreaterThan(0);
      for (const recorded of app.models.calls) expect(JSON.stringify(recorded)).not.toContain('Zephyrine');
    } finally {
      await app.db.query(`update public.app_user set display_name = null where account_id = $1`, [
        app.owner.accountId,
      ]);
    }
  });
});
