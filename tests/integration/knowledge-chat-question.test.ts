import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as linkCodes } from '@/app/api/v1/channels/telegram/link-codes/route';
import { POST as webhook } from '@/app/api/v1/channels/telegram/webhook/route';
import { POST as sendReportNow } from '@/app/api/v1/daily-reports/send-now/route';
import { POST as createItem } from '@/app/api/v1/kb/items/route';
import { POST as answerRoute } from '@/app/api/v1/kb/proposals/[proposalId]/answer/route';
import { POST as decideRoute } from '@/app/api/v1/kb/proposals/[proposalId]/decision/route';
import { GET as listProposals } from '@/app/api/v1/kb/proposals/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { setContainerForTests } from '@/app/_server/container';

import { FakeTelegramTransport } from '../support/fake-telegram';
import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';
import { agentId, connectAi, json, postJson, resetSlice7, setNow } from './support/slice7';

/**
 * CR-009 part 2 (US-062; FR-099; RULE-078, RULE-069, RULE-017, RULE-024, RULE-025; EC-076, EC-077, EC-079;
 * API-112, API-041, API-058): the in-chat knowledge question. After an agent reply, the owner's own statements
 * are checked against the knowledge that agent may use; repeats and contradictions are asked in one card under
 * the reply (web) and in one Telegram message with buttons. Real services, SQL on PGlite, jobs in process, fake
 * AI models and a fake Telegram transport (no network).
 */
const SECRET = 'tg-webhook-secret-test-only';
const OWNER_TG = 555_031;
const DAY = 24 * 3600_000;
const STATEMENTS = 'You read one message the owner wrote';
const JUDGE = 'You compare two knowledge-base statements';

interface Question {
  proposalId: string;
  flag: string;
  relatedKbItemId?: string;
  existingText: string;
  newText: string;
  status: string;
  choice: string | null;
  expiresAt: string;
}
interface Msg {
  id: string;
  authorType: string;
  content: string;
  agent: { agentId: string; name: string } | null;
  knowledgeQuestions?: Question[];
  moreKnowledgeQuestions?: number;
}
interface Proposal {
  id: string;
  kind: string;
  origin: string;
  text: string;
  flag: string;
  status: string;
  scope: string;
  agentIds: string[];
  relatedKbItemId: string | null;
}
interface KbRow {
  id: string;
  body: string;
  scope: string;
  source_type: string;
  source_thread_id: string | null;
  source_document_id: string | null;
  trashed_at: Date | null;
}

describe('CR-009 in-chat knowledge question (US-062)', () => {
  let app: TestApp;
  let cookie: string;
  const tg = new FakeTelegramTransport();
  let updateId = 1;
  /** What the light model finds in each owner message (by message text); default: every non-question sentence. */
  let statementsFor: (text: string) => string[] = () => [];
  let judgeSays = 'DIFFERENT';
  let lightDown = false;
  let reportJson: unknown = { threads: [], proposals: [] };

  beforeAll(async () => {
    app = await createTestApp(
      { TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_BOT_USERNAME: 'MsqTestBot' },
      { telegramTransport: tg },
    );
    cookie = await signInOwner(app);
  });
  afterAll(async () => app.close());

  beforeEach(async () => {
    setContainerForTests(app.container);
    await app.settle();
    await resetSlice7(app);
    for (const table of [
      'ops.channel_inbound',
      'ops.channel_action',
      'public.link_code',
      'public.unlinked_contact',
      'public.document',
      'public.data_transfer_ack',
    ]) {
      await app.db.query(`delete from ${table}`);
    }
    await app.db.query(`update public.owner_settings set telegram_expert_access = false, ui_language = 'en'`);
    tg.reset();
    cookie = await signInOwner(app);
    await connectAi(app);
    await app.db.query(
      `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2)`,
      [app.owner.accountId],
    );
    statementsFor = () => [];
    judgeSays = 'DIFFERENT';
    lightDown = false;
    reportJson = { threads: [], proposals: [] };
    app.models.use((_target, c) => {
      if (c.system.startsWith(STATEMENTS)) {
        if (lightDown) return { status: 429, retryAfterSeconds: 1 };
        return { chunks: [JSON.stringify({ statements: statementsFor(c.messages.at(-1)?.text ?? '') })] };
      }
      if (c.system.startsWith(JUDGE)) return lightDown ? { status: 429 } : { chunks: [judgeSays] };
      if (c.system.includes("owner's daily report")) return { chunks: [JSON.stringify(reportJson)] };
      return { chunks: ['Noted, thank you.'] };
    });
  });

  // --- helpers -----------------------------------------------------------------------------------------------

  async function addItem(
    body: string,
    access: { agents?: string[]; keepBoth?: boolean } = {},
  ): Promise<string> {
    const resolution = access.keepBoth ? { resolution: { action: 'keep_both' } } : {};
    const res = await call(
      createItem,
      apiRequest('POST', '/kb/items', {
        cookie,
        headers: { 'idempotency-key': randomUUID() },
        body: access.agents
          ? {
              body,
              scope: 'agents',
              agentIds: await Promise.all(access.agents.map((s) => agentId(app, s))),
              ...resolution,
            }
          : { body, scope: 'shared', ...resolution },
      }),
    );
    expect(res.status).toBe(201);
    return (await json<{ id: string }>(res)).id;
  }

  async function newThread(): Promise<string> {
    const id = randomUUID();
    await app.db.query(
      `insert into public.thread (id, account_id, title, last_message_at) values ($1, $2, 'VAT', $3)`,
      [id, app.owner.accountId, app.clock.now()],
    );
    return id;
  }

  async function say(threadId: string, content: string, extra: Record<string, unknown> = {}): Promise<void> {
    const res = await call(
      sendMessage,
      apiRequest('POST', `/threads/${threadId}/messages`, {
        cookie,
        body: { content, ...extra },
        headers: { 'idempotency-key': randomUUID(), 'accept-language': 'en' },
      }),
      { threadId },
    );
    expect(res.status).toBe(202);
    await app.settle();
  }

  async function messages(threadId: string): Promise<Msg[]> {
    const res = await call(
      listMessages,
      apiRequest('GET', `/threads/${threadId}/messages?limit=100`, { cookie }),
      { threadId },
    );
    expect(res.status).toBe(200);
    const body = await json<{ items: Msg[] }>(res);
    expect(contractErrorsForArray('Message', body.items)).toEqual([]);
    return body.items;
  }

  async function reply(threadId: string): Promise<Msg> {
    const found = (await messages(threadId)).find((m) => m.authorType === 'agent');
    expect(found).toBeDefined();
    return found!;
  }

  async function answer(id: string, choice: string): Promise<Response> {
    return call(answerRoute, apiRequest('POST', `/kb/proposals/${id}/answer`, { cookie, body: { choice } }), {
      proposalId: id,
    });
  }

  async function pending(): Promise<Proposal[]> {
    const res = await call(listProposals, apiRequest('GET', '/kb/proposals?status=pending', { cookie }));
    expect(res.status).toBe(200);
    const body = await json<{ items: Proposal[] }>(res);
    expect(contractErrorsForArray('Proposal', body.items)).toEqual([]);
    return body.items;
  }

  const items = () =>
    app.db.query<KbRow>(
      `select id, body, scope, source_type, source_thread_id, source_document_id, trashed_at
       from public.kb_item order by created_at, id`,
    );

  const agentsOf = async (kbItemId: string) =>
    (
      await app.db.query<{ agent_id: string }>(
        `select agent_id from public.kb_item_agent where kb_item_id = $1 order by agent_id`,
        [kbItemId],
      )
    ).map((r) => r.agent_id);

  async function hook(update: Record<string, unknown>): Promise<void> {
    const res = await call(
      webhook,
      apiRequest('POST', '/channels/telegram/webhook', {
        body: update,
        csrf: false,
        headers: { 'x-telegram-bot-api-secret-token': SECRET },
      }),
    );
    expect(res.status).toBe(200);
    await app.settle();
  }

  const tgSay = (text: string) =>
    hook({
      update_id: ++updateId,
      message: {
        message_id: updateId,
        from: { id: OWNER_TG, is_bot: false, first_name: 'Moaaz', language_code: 'en' },
        chat: { id: OWNER_TG, type: 'private' },
        text,
      },
    });

  const press = (data: string) =>
    hook({
      update_id: ++updateId,
      callback_query: {
        id: `cb${updateId}`,
        from: { id: OWNER_TG, is_bot: false, first_name: 'Moaaz' },
        message: { message_id: 900 + updateId, chat: { id: OWNER_TG, type: 'private' } },
        data,
      },
    });

  async function linkTelegram(): Promise<string> {
    const token = await reauth(app, cookie);
    const res = await call(
      linkCodes,
      apiRequest('POST', '/channels/telegram/link-codes', { cookie, headers: { 'x-reauth-token': token } }),
    );
    expect(res.status).toBe(201);
    const { code } = await json<{ code: string }>(res);
    await tgSay(`/start ${code}`);
    tg.reset();
    const [link] = await app.db.query<{ thread_id: string | null }>(
      `select thread_id from public.channel_link where status = 'active'`,
    );
    return link?.thread_id ?? '';
  }

  /** Every sentence of the message that is not a question, without @mentions (what a good model returns). */
  const ownSentences = (text: string) =>
    text
      .replace(/@\w+/gu, '')
      .split(/(?<=[.!])\s+/u)
      .map((s) => s.trim())
      .filter((s) => s && !s.endsWith('?'));

  it('DEF-048 the judge has room to think, and an empty answer is not "different"', async () => {
    await addItem('VAT in KSA is 15%');
    statementsFor = () => ['Companies in KSA pay VAT of 15% each quarter'];
    judgeSays = '';
    const threadId = await newThread();
    await say(threadId, '@Finance Companies in KSA pay VAT of 15% each quarter');
    await app.settle();
    const judged = app.models.calls.filter((c) => c.system.startsWith(JUDGE));
    expect(judged.length).toBeGreaterThan(0);
    expect(judged[0]!.maxOutputTokens).toBeGreaterThanOrEqual(1_000);
    // It waits on the Suggestions tab instead of being taken as new.
    const waiting = await app.db.query(`select 1 from public.proposal where status = 'pending'`);
    expect(waiting).toHaveLength(1);
  });

  // --- web card --------------------------------------------------------------------------------------------

  it('US-062 TC-233 RULE-078 RULE-016 a contradiction is asked under the reply; Keep old stores nothing', async () => {
    const old = await addItem('VAT in KSA is 15%');
    statementsFor = () => ['VAT in KSA is now 5% for us'];
    judgeSays = 'CONFLICT';
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is now 5% for us');

    const r = await reply(threadId);
    expect(r.agent?.name).toBe('Finance');
    expect(r.content.startsWith('Noted, thank you.')).toBe(true); // the reply is never delayed or changed
    expect(r.knowledgeQuestions).toHaveLength(1);
    const q = r.knowledgeQuestions![0]!;
    expect(contractErrors('KnowledgeQuestion', q)).toEqual([]);
    expect(q).toMatchObject({
      flag: 'conflict',
      relatedKbItemId: old,
      existingText: 'VAT in KSA is 15%',
      newText: 'VAT in KSA is now 5% for us',
      status: 'pending',
      choice: null,
    });
    expect(Date.parse(q.expiresAt) - app.clock.now().getTime()).toBe(7 * DAY);
    expect(r.moreKnowledgeQuestions ?? 0).toBe(0);
    expect(app.live.some((e) => e.event === 'message.knowledge')).toBe(true);
    // RULE-016: nothing is stored before the owner answers.
    expect(await items()).toHaveLength(1);

    const res = await answer(q.proposalId, 'keep_old');
    expect(res.status).toBe(200);
    const decided = await json<Proposal & { decidedVia: string }>(res);
    expect(contractErrors('Proposal', decided)).toEqual([]);
    expect(decided).toMatchObject({ status: 'rejected', origin: 'chat', decidedVia: 'web' });
    expect(await items()).toHaveLength(1);
    const after = (await reply(threadId)).knowledgeQuestions![0]!;
    expect(after).toMatchObject({ status: 'rejected', choice: 'keep_old' });
  });

  it('US-062 TC-233 Use new stores the statement as a chat item and moves the old item to the Trash', async () => {
    const old = await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 5%. Please update the budget.');
    const q = (await reply(threadId)).knowledgeQuestions![0]!;
    expect(q).toMatchObject({ flag: 'conflict', newText: 'VAT in KSA is 5%.' }); // numbers differ: no model call
    expect(app.models.calls.filter((c) => c.system.startsWith(JUDGE))).toHaveLength(0);

    const res = await answer(q.proposalId, 'use_new');
    expect(res.status).toBe(200);
    expect(await json<Proposal>(res)).toMatchObject({ status: 'accepted' });
    const rows = await items();
    expect(rows.find((i) => i.id === old)?.trashed_at).not.toBeNull();
    const stored = rows.find((i) => i.id !== old)!;
    expect(stored).toMatchObject({
      body: 'VAT in KSA is 5%.',
      scope: 'shared',
      source_type: 'chat',
      source_thread_id: threadId,
      trashed_at: null,
    });
    expect((await reply(threadId)).knowledgeQuestions![0]).toMatchObject({
      status: 'accepted',
      choice: 'use_new',
    });
  });

  it('US-062 TC-233 Keep both stores the statement beside the old item with the access of the compared item', async () => {
    // The compared item is for Finance and Legal: the new item gets the same access (copied, not linked).
    const old = await addItem('VAT in KSA is 15%', { agents: ['finance', 'legal'] });
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 5%.');
    const q = (await reply(threadId)).knowledgeQuestions![0]!;

    const res = await answer(q.proposalId, 'keep_both');
    expect(res.status).toBe(200);
    const rows = await items();
    expect(rows).toHaveLength(2);
    expect(rows.find((i) => i.id === old)?.trashed_at).toBeNull();
    const stored = rows.find((i) => i.id !== old)!;
    expect(stored).toMatchObject({ scope: 'agents', source_type: 'chat', source_document_id: null });
    expect(await agentsOf(stored.id)).toEqual(await agentsOf(old));
    expect((await reply(threadId)).knowledgeQuestions![0]).toMatchObject({ choice: 'keep_both' });
  });

  it('US-062 TC-234 a repeat asks "I already know this"; Keep old stores nothing', async () => {
    await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 15%');
    const q = (await reply(threadId)).knowledgeQuestions![0]!;
    expect(q).toMatchObject({ flag: 'duplicate', existingText: 'VAT in KSA is 15%' });
    expect((await answer(q.proposalId, 'keep_old')).status).toBe(200);
    expect(await items()).toHaveLength(1);
  });

  it('D-6 new information that repeats nothing asks no question; questions only ask nothing (no model call)', async () => {
    await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance Our office moved to Jeddah.');
    expect((await reply(threadId)).knowledgeQuestions ?? []).toEqual([]);
    expect(await pending()).toEqual([]);

    app.models.calls.length = 0;
    await say(threadId, '@Finance What is the VAT rate?');
    expect(app.models.calls.filter((c) => c.system.startsWith(STATEMENTS))).toHaveLength(0);
    expect(await pending()).toEqual([]);
  });

  it('US-062 TC-235 RULE-024 EC-076 an unanswered question waits on Suggestions, then expires (410)', async () => {
    const old = await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 5%.');
    const q = (await reply(threadId)).knowledgeQuestions![0]!;
    const waiting = await pending();
    expect(waiting.map((p) => [p.id, p.origin, p.flag])).toEqual([[q.proposalId, 'chat', 'conflict']]);

    setNow(app, new Date(Date.parse(q.expiresAt) - 60_000)); // day 6 23:59
    cookie = await signInOwner(app);
    expect((await pending()).map((p) => p.id)).toEqual([q.proposalId]);

    setNow(app, new Date(q.expiresAt)); // day 7
    cookie = await signInOwner(app);
    expect((await reply(threadId)).knowledgeQuestions![0]).toMatchObject({ status: 'expired', choice: null });
    const res = await answer(q.proposalId, 'use_new');
    expect(res.status).toBe(410);
    expect((await json<{ code: string }>(res)).code).toBe('PROPOSAL_EXPIRED');
    const rows = await items();
    expect(rows.map((i) => [i.id, i.trashed_at])).toEqual([[old, null]]);
  });

  it('US-062 TC-237 RULE-025 EC-077 the first answer wins; a second answer is 409 PROPOSAL_ALREADY_DECIDED', async () => {
    await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 5%.');
    const q = (await reply(threadId)).knowledgeQuestions![0]!;
    const [first, second] = await Promise.all([
      answer(q.proposalId, 'keep_old'),
      answer(q.proposalId, 'use_new'),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);
    const late = await answer(q.proposalId, 'keep_both');
    expect(late.status).toBe(409);
    expect((await json<{ code: string }>(late)).code).toBe('PROPOSAL_ALREADY_DECIDED');
  });

  it('US-062 TC-238 EC-079 light model unavailable: the reply is normal, no question, a pending suggestion', async () => {
    await addItem('VAT in KSA is 15%');
    lightDown = true;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is now 5% for us.');
    const r = await reply(threadId);
    expect(r.content.startsWith('Noted, thank you.')).toBe(true);
    expect(await pending()).toEqual([]); // first attempt: retried once, 30 seconds later

    setNow(app, new Date(app.clock.now().getTime() + 31_000));
    await app.tick();
    await app.settle();
    cookie = await signInOwner(app);
    expect((await reply(threadId)).knowledgeQuestions ?? []).toEqual([]);
    const [p] = await pending();
    expect(p).toMatchObject({ origin: 'chat', flag: 'none', text: 'VAT in KSA is now 5% for us.' });

    // When the owner decides it, the RULE-020 check runs then (the model is back): a conflict needs a resolution.
    lightDown = false;
    judgeSays = 'CONFLICT';
    const res = await call(
      decideRoute,
      apiRequest('POST', `/kb/proposals/${p!.id}/decision`, { cookie, body: { decision: 'accept' } }),
      { proposalId: p!.id },
    );
    expect(res.status).toBe(409);
    expect(await items()).toHaveLength(1);
  });

  it('US-062 TC-239 RULE-017 an item for HR only never makes a question for Finance', async () => {
    await addItem('VAT in KSA is 15%', { agents: ['hr'] });
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 5%.');
    const r = await reply(threadId);
    expect(r.knowledgeQuestions ?? []).toEqual([]);
    expect(JSON.stringify(await messages(threadId))).not.toContain('15%');
    expect(await pending()).toEqual([]);
  });

  it('US-062 TC-242 one card of at most 5 lines, each decided on its own; the rest wait (more = 2)', async () => {
    const facts = ['Rent', 'Payroll', 'Marketing', 'Travel', 'Training', 'Hosting', 'Insurance'];
    for (const f of facts) await addItem(`${f} budget is 1000 SAR per month`, { keepBoth: true });
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, `@Finance Rent budget is 2000 SAR per month. Payroll budget is 2000 SAR per month.`);
    const two = (await reply(threadId)).knowledgeQuestions!;
    expect(two.map((q) => q.newText)).toEqual([
      'Rent budget is 2000 SAR per month.',
      'Payroll budget is 2000 SAR per month.',
    ]);
    expect((await answer(two[0]!.proposalId, 'keep_old')).status).toBe(200);
    const partly = (await reply(threadId)).knowledgeQuestions!;
    expect(partly.map((q) => [q.status, q.choice])).toEqual([
      ['rejected', 'keep_old'],
      ['pending', null],
    ]);

    const other = await newThread();
    await say(other, `@Finance ${facts.map((f) => `${f} budget is 3000 SAR per month.`).join(' ')}`);
    const r = await reply(other);
    expect(r.knowledgeQuestions).toHaveLength(5);
    expect(r.moreKnowledgeQuestions).toBe(2);
    expect(await pending()).toHaveLength(1 + 7);
  });

  it('US-062 TC-242 RULE-069 text that is not the owner’s own words (a file, the web) never asks', async () => {
    await addItem('VAT in KSA is 15%');
    statementsFor = () => ['VAT in KSA is 0%']; // read from an attached file, not written by the owner
    const threadId = await newThread();
    await say(threadId, '@Finance Summarise the attached invoice for me please.');
    expect((await reply(threadId)).knowledgeQuestions ?? []).toEqual([]);
    expect(await pending()).toEqual([]);
  });

  it('OQ-19 D-6 a pending chat question is not proposed again by the daily report; new facts still are', async () => {
    await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 5%. Our office moved to Jeddah.');
    expect((await reply(threadId)).knowledgeQuestions).toHaveLength(1);
    // The report covers the day by the test clock (messages are stamped by the database clock).
    await app.db.query(`update public.message set created_at = $1, updated_at = $1`, [
      new Date(app.clock.now().getTime() - 60_000),
    ]);
    reportJson = {
      threads: [{ n: 1, bullets: ['VAT and the office'] }],
      proposals: [
        { text: 'VAT in KSA is 5%', n: 1, agent: null },
        { text: 'Our office moved to Jeddah', n: 1, agent: null },
      ],
    };
    const res = await postJson(sendReportNow, '/daily-reports/send-now', cookie, undefined);
    expect(res.status).toBe(202);
    await app.settle();
    const fromReport = await app.db.query<{ text: string; number: number }>(
      `select text, number from public.proposal where origin = 'daily_report' order by number`,
    );
    expect(fromReport).toEqual([{ text: 'Our office moved to Jeddah', number: 1 }]);
  });

  it('API-112 answers 409 CONFLICT for a suggestion that is not a chat question; API-058 decides a chat question', async () => {
    const old = await addItem('VAT in KSA is 15%');
    const [p] = await app.db.query<{ id: string }>(
      `insert into public.proposal (account_id, kind, origin, text, scope, flag, status, expires_at)
       values ($1, 'kb_item', 'correction', 'VAT is 5%', 'shared', 'conflict', 'pending', $2) returning id`,
      [app.owner.accountId, new Date(app.clock.now().getTime() + 7 * DAY)],
    );
    const res = await answer(p!.id, 'keep_old');
    expect(res.status).toBe(409);
    expect((await json<{ code: string }>(res)).code).toBe('CONFLICT');
    expect((await answer(randomUUID(), 'keep_old')).status).toBe(404);
    expect((await answer(p!.id, 'maybe')).status).toBe(400);

    statementsFor = ownSentences;
    const threadId = await newThread();
    await say(threadId, '@Finance VAT in KSA is 5%.');
    const q = (await reply(threadId)).knowledgeQuestions![0]!;
    const decided = await call(
      decideRoute,
      apiRequest('POST', `/kb/proposals/${q.proposalId}/decision`, {
        cookie,
        body: { decision: 'accept', conflictResolution: { action: 'replace', replaceItemId: old } },
      }),
      { proposalId: q.proposalId },
    );
    expect(decided.status).toBe(200);
    expect((await reply(threadId)).knowledgeQuestions![0]).toMatchObject({ choice: 'use_new' });
    expect((await items()).find((i) => i.id === old)?.trashed_at).not.toBeNull();
  });

  // --- Telegram ----------------------------------------------------------------------------------------------

  it('US-062 TC-236 RULE-043 on Telegram the card follows the reply; a button decides its line and edits it', async () => {
    await linkTelegram();
    await addItem('VAT in KSA is 15%');
    await addItem('Rent budget is 1000 SAR per month');
    statementsFor = ownSentences;
    await tgSay('VAT in KSA is 5%. Rent budget is 1000 SAR per month.');

    // The Coordinator answers (expert access off) and asks: reply first, then one card with a row per line.
    expect(tg.sent).toHaveLength(2);
    expect(tg.sent[0]!.text.startsWith('**Coordinator**')).toBe(true);
    const card = tg.sent[1]!;
    expect(card.text).toContain('Knowledge questions');
    expect(card.text).toContain('This contradicts what I know: VAT in KSA is 15%');
    expect(card.text).toContain('I already know this: Rent budget is 1000 SAR per month');
    expect(card.buttons).toHaveLength(2);
    expect(card.buttons[0]!.map((b) => b.text)).toEqual(['1 · Keep old', '1 · Use new', '1 · Keep both']);
    const data = card.buttons[0]![1]!.data;
    expect(data).toMatch(/^kq:[0-9a-f-]{36}:0n$/u);
    expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);

    await press(data);
    expect(tg.answered.at(-1)?.text).toBe('Done: Use new.');
    const edited = tg.edited.at(-1)!;
    expect(edited.text).toContain('Your choice: Use new');
    expect(edited.buttons).toHaveLength(1); // line 1 lost its buttons, line 2 keeps them
    expect(edited.buttons[0]![0]!.data).toMatch(/:1o$/u);
    const stored = (await items()).find((i) => i.body === 'VAT in KSA is 5%.');
    expect(stored).toMatchObject({ source_type: 'chat', trashed_at: null });
    const [decided] = await app.db.query<{ decided_via: string; choice: string }>(
      `select decided_via, choice from public.proposal where status = 'accepted'`,
    );
    expect(decided).toEqual({ decided_via: 'telegram', choice: 'use_new' });

    // A second card is never sent for the same reply.
    await app.tick();
    await app.settle();
    expect(tg.sent).toHaveLength(2);
  });

  it('US-062 TC-237 EC-077 answered on the web first: the Telegram press says "already decided"', async () => {
    const threadId = await linkTelegram();
    await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    await tgSay('VAT in KSA is 5%.');
    const card = tg.sent[1]!;
    const [link] = await app.db.query<{ thread_id: string }>(
      `select thread_id from public.channel_link where status = 'active'`,
    );
    const q = (await reply(threadId || link!.thread_id)).knowledgeQuestions![0]!;

    expect((await answer(q.proposalId, 'keep_old')).status).toBe(200);
    // The web answer edits the Telegram card at once.
    expect(tg.edited.at(-1)?.text).toContain('Your choice: Keep old');
    expect(tg.edited.at(-1)?.buttons).toEqual([]);

    await press(card.buttons[0]![1]!.data);
    expect(tg.answered.at(-1)?.text).toBe('This question was already decided.');
    expect(await items()).toHaveLength(1);
  });

  it('US-062 TC-235 a press on an expired line answers "expired" and stores nothing', async () => {
    await linkTelegram();
    await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    await tgSay('VAT in KSA is 5%.');
    const card = tg.sent[1]!;
    setNow(app, new Date(app.clock.now().getTime() + 7 * DAY + 1000));
    await press(card.buttons[0]![2]!.data);
    expect(tg.answered.at(-1)?.text).toBe('Expired: nothing was stored.');
    expect(tg.edited.at(-1)?.text).toContain('Expired: nothing was stored.');
    expect(await items()).toHaveLength(1);
  });

  it('US-062 TC-238 EC-079 on Telegram with the light model down the reply arrives and no card is sent', async () => {
    await linkTelegram();
    await addItem('VAT in KSA is 15%');
    lightDown = true;
    await tgSay('VAT in KSA is 5%.');
    setNow(app, new Date(app.clock.now().getTime() + 31_000));
    await app.tick();
    await app.settle();
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0]!.text.startsWith('**Coordinator**')).toBe(true);
    expect((await pending()).map((p) => p.flag)).toEqual(['none']);
  });
  // --- TD-067: the hourly job edits open cards whose questions expired ------------------------------------------

  /** Moves the clock and runs one tick (the hourly maintenance job is created once per UTC hour) and its jobs. */
  const HOUR = 3600_000;
  /** One minute past the first full hour at or after `ms` (so a retry 5 minutes later stays in that hour). */
  const nextHour = (ms: number) => Math.ceil(ms / HOUR) * HOUR + 60_000;

  async function hourlyAt(ms: number): Promise<void> {
    setNow(app, new Date(ms));
    await app.tick();
    await app.settle();
  }

  it('US-062 TC-235 RULE-024 TD-067 the hourly job shows expired lines on the Telegram card at once, only once', async () => {
    await linkTelegram();
    await addItem('VAT in KSA is 15%');
    await addItem('Rent budget is 1000 SAR per month');
    statementsFor = ownSentences;
    await tgSay('VAT in KSA is 5%. Rent budget is 1000 SAR per month.');
    const card = tg.sent[1]!;
    const sentAt = app.clock.now().getTime();
    await press(card.buttons[0]![1]!.data); // line 1: Use new
    expect(tg.edited).toHaveLength(1);
    const messageId = tg.edited[0]!.messageId;

    // Before the 7 days nothing changes, so the card is not edited.
    await hourlyAt(nextHour(sentAt));
    expect(tg.edited).toHaveLength(1);

    // Day 7: line 2 expires; the card says so and loses its buttons; the decided line stays as it was.
    const day7 = nextHour(sentAt + 7 * DAY);
    await hourlyAt(day7);
    expect(tg.edited).toHaveLength(2);
    const edited = tg.edited[1]!;
    expect(edited.messageId).toBe(messageId);
    expect(edited.text).toContain('Your choice: Use new');
    expect(edited.text).toContain('Expired: nothing was stored.');
    expect(edited.buttons).toEqual([]);
    const rows = await app.db.query<{ status: string; choice: string | null }>(
      `select status, choice from public.proposal where origin = 'chat' order by created_at, id`,
    );
    expect(rows).toEqual([
      { status: 'accepted', choice: 'use_new' },
      { status: 'expired', choice: null },
    ]);

    // The next run finds nothing new: no second edit.
    await hourlyAt(day7 + HOUR);
    expect(tg.edited).toHaveLength(2);
  });

  it('US-062 TC-235 TD-067 a failed card edit is retried by the job; a permanent failure is not retried', async () => {
    await linkTelegram();
    await addItem('VAT in KSA is 15%');
    statementsFor = ownSentences;
    await tgSay('VAT in KSA is 5%.');
    const sentAt = app.clock.now().getTime();
    expect(tg.sent).toHaveLength(2);

    tg.failEdits(1); // network error on the first try
    const day7 = nextHour(sentAt + 7 * DAY);
    await hourlyAt(day7);
    expect(tg.edited).toHaveLength(0);
    const [job] = await app.db.query<{ status: string }>(
      `select status from ops.job where kind = 'maintenance.hourly' order by created_at desc limit 1`,
    );
    expect(job?.status).toBe('queued');

    await hourlyAt(day7 + 5 * 60_000 + 1000); // the job's retry, same hour
    expect(tg.edited).toHaveLength(1);
    expect(tg.edited[0]!.text).toContain('Expired: nothing was stored.');
    expect(tg.edited[0]!.buttons).toEqual([]);

    // A second card whose message was deleted in Telegram: logged once, never tried again.
    cookie = await signInOwner(app);
    await addItem('Rent budget is 1000 SAR per month');
    await tgSay('Rent budget is 1000 SAR per month.');
    const secondAt = app.clock.now().getTime();
    expect(tg.sent).toHaveLength(4);
    tg.failEdits(1, { status: 'permanent', code: 'TELEGRAM_REJECTED' });
    const second7 = nextHour(secondAt + 7 * DAY);
    await hourlyAt(second7);
    await hourlyAt(second7 + 5 * 60_000 + 1000);
    await hourlyAt(second7 + HOUR);
    expect(tg.edited).toHaveLength(1);
    const [second] = await app.db.query<{ shown: string[] }>(
      `select payload->'expiredShown' as shown from ops.channel_action
       where kind = 'kb_question' order by created_at desc limit 1`,
    );
    expect(second?.shown).toHaveLength(1); // the failure was seen and recorded, so it is not tried again
  });
});
