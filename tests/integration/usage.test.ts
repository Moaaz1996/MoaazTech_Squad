import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as agendaToday } from '@/app/api/v1/agenda/today/route';
import { PATCH as patchTask } from '@/app/api/v1/tasks/[taskId]/route';
import { GET as listTasks, POST as createTask } from '@/app/api/v1/tasks/route';
import { PUT as putPrices } from '@/app/api/v1/usage/model-prices/route';
import { GET as getSummary } from '@/app/api/v1/usage/summary/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';

import { wavBytes } from '../support/audio';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { agentId, connectAi, json, resetSlice7, setNow } from './support/slice7';

/**
 * Slice 9 usage: US-049 dashboard (API-024; TC-155), US-006 price table (API-025), TD-019 usage month in the
 * owner's zone, TD-033 speech minutes in usage and budgets; DEV-59 (b) task assignee (API-074/075, agenda).
 */

const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

let app: TestApp;
let cookie: string;

beforeAll(async () => {
  app = await createTestApp();
  cookie = await signInOwner(app);
});
afterAll(async () => app.close());
beforeEach(async () => {
  setContainerForTests(app.container);
  await resetSlice7(app);
  for (const t of ['public.answer_rating', 'public.task', 'ops.model_price', 'public.data_transfer_ack']) {
    await app.db.query(`delete from ${t}`);
  }
  cookie = await signInOwner(app);
});

const summary = async (query = '') =>
  call(getSummary, apiRequest('GET', `/usage/summary${query}`, { cookie }));

async function speechConnection(): Promise<string> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-speech-a9F2');
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'speech', 'primary', 'groq', 'a9F2', $2, 'active', now()) returning id`,
    [app.owner.accountId, secretId],
  );
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'groq', 1)
     on conflict do nothing`,
    [app.owner.accountId],
  );
  return row!.id;
}

describe('US-049 dashboard (API-024)', () => {
  it('US-049 TC-155 4 days used this week, ratings per agent (7 good, 3 corrected), KB promoted, AI cost', async () => {
    // Sunday 22 November 2026 (Riyadh) starts the week; the owner writes on Sun, Mon, Wed and Thu.
    setNow(app, '2026-11-26T15:00:00Z');
    cookie = await signInOwner(app);
    const a = app.owner.accountId;
    const legal = await agentId(app, 'legal');
    const finance = await agentId(app, 'finance');
    const thread = randomUUID();
    await app.db.query(`insert into public.thread (id, account_id, title) values ($1, $2, 'Week')`, [
      thread,
      a,
    ]);
    for (const day of ['2026-11-22', '2026-11-23', '2026-11-25', '2026-11-26']) {
      await app.db.query(
        `insert into public.message (account_id, thread_id, author_type, content, created_at)
         values ($1, $2, 'owner', 'Question', $3)`,
        [a, thread, `${day}T07:00:00Z`],
      );
    }
    // A message at 22:30 UTC on 21 November is 01:30 on the 22nd in Riyadh: the same day, not a fifth.
    await app.db.query(
      `insert into public.message (account_id, thread_id, author_type, content, created_at)
       values ($1, $2, 'owner', 'Late', '2026-11-21T22:30:00Z')`,
      [a, thread],
    );
    const ratings = [
      ...Array.from({ length: 5 }, () => ({ agent: legal, rating: 'good' })),
      ...Array.from({ length: 2 }, () => ({ agent: legal, rating: 'needs_correction' })),
      ...Array.from({ length: 2 }, () => ({ agent: finance, rating: 'good' })),
      { agent: finance, rating: 'needs_correction' },
    ];
    for (const r of ratings) {
      const [m] = await app.db.query<{ id: string }>(
        `insert into public.message (account_id, thread_id, author_type, agent_id, content, created_at)
         values ($1, $2, 'agent', $3, 'Answer', '2026-11-23T08:00:00Z') returning id`,
        [a, thread, r.agent],
      );
      await app.db.query(
        `insert into public.answer_rating (message_id, account_id, rating) values ($1, $2, $3)`,
        [m!.id, a, r.rating],
      );
    }
    await app.db.query(
      `insert into public.proposal (account_id, kind, origin, text, scope, status, decided_at)
       values ($1, 'kb_item', 'correction', 'Fact', 'shared', 'accepted', '2026-11-24T10:00:00Z'),
              ($1, 'kb_item', 'correction', 'Other', 'shared', 'rejected', '2026-11-24T10:00:00Z')`,
      [a],
    );
    await app.db.query(
      `insert into public.ai_usage (account_id, agent_id, job_kind, model_id, tokens_in, tokens_out, cost_micros_usd,
         usage_month, created_at)
       values ($1, $2, 'chat_reply', 'main-1', 1000, 500, 12000, '2026-11-01', '2026-11-23T08:00:00Z'),
              ($1, $3, 'chat_reply', 'main-1', 400, 100, 3000, '2026-11-01', '2026-11-25T08:00:00Z'),
              ($1, null, 'thread_summary', 'light-1', 200, 50, 500, '2026-11-01', '2026-11-25T09:00:00Z')`,
      [a, legal, finance],
    );
    await app.db.query(
      `update public.owner_settings set budget_unit = 'usd', budget_amount = 20000000 where account_id = $1`,
      [a],
    );

    const res = await summary();
    expect(res.status).toBe(200);
    const body = await json<
      Record<string, unknown> & {
        perAgent: { agentId: string; messages: number; ratingsGood: number; ratingsCorrected: number }[];
        daysUsedPerWeek: { weekStart: string; days: number }[];
      }
    >(res);
    expect(contractErrors('UsageSummary', body)).toEqual([]);
    expect(body).toMatchObject({
      month: '2026-11',
      spentMicrosUsd: 15500,
      tokensIn: 1600,
      tokensOut: 650,
      kbItemsPromoted: 1,
      percentOfBudget: 0.1,
      budget: { unit: 'usd', amountMicrosUsd: 20000000, tokens: null, hardStop: false },
    });
    expect(body.daysUsedPerWeek.find((w) => w.weekStart === '2026-11-22')?.days).toBe(4);
    expect(body.perAgent.find((p) => p.agentId === legal)).toEqual({
      agentId: legal,
      messages: 7,
      ratingsGood: 5,
      ratingsCorrected: 2,
      spentMicrosUsd: 12000,
    });
    expect(body.perAgent.find((p) => p.agentId === finance)).toMatchObject({
      ratingsGood: 2,
      ratingsCorrected: 1,
    });
    const good = body.perAgent.reduce((n, p) => n + p.ratingsGood, 0);
    const corrected = body.perAgent.reduce((n, p) => n + p.ratingsCorrected, 0);
    expect([good, corrected]).toEqual([7, 3]);

    // CR-005 §6.1 point 1: API-024 carries the per-model, per-day and audio figures the Usage page shows.
    const figures = body as unknown as {
      audioSeconds: number;
      perModel: { modelId: string; tokensIn: number; tokensOut: number; spentMicrosUsd: number }[];
      perDay: { date: string; tokensIn: number; spentMicrosUsd: number }[];
    };
    expect(figures.audioSeconds).toBe(0);
    expect(figures.perModel).toEqual([
      { modelId: 'main-1', tokensIn: 1400, tokensOut: 600, audioSeconds: 0, spentMicrosUsd: 15000 },
      { modelId: 'light-1', tokensIn: 200, tokensOut: 50, audioSeconds: 0, spentMicrosUsd: 500 },
    ]);
    expect(figures.perDay).toEqual([
      { date: '2026-11-23', tokensIn: 1000, tokensOut: 500, audioSeconds: 0, spentMicrosUsd: 12000 },
      { date: '2026-11-25', tokensIn: 600, tokensOut: 150, audioSeconds: 0, spentMicrosUsd: 3500 },
    ]);
    // The page view and the API agree.
    const page = await app.container.usageStats.dashboard(a);
    expect(page.perModel).toEqual(figures.perModel);
    expect(page.perDay).toEqual(figures.perDay);
    // Another month is empty; a malformed month is refused.
    expect(await json<{ spentMicrosUsd: number }>(await summary('?month=2026-10'))).toMatchObject({
      spentMicrosUsd: 0,
    });
    expect((await summary('?month=2026-13')).status).toBe(400);
  });
});

describe('DEF-006 provider-reported cost (OpenRouter usage.cost) in ai_usage and USD budgets', () => {
  const ask = () =>
    app.container.gateway.stream({
      accountId: app.owner.accountId,
      agentId: null,
      jobKind: 'chat_reply',
      preferred: null,
      system: 'You are a test.',
      messages: [{ role: 'user', content: 'hello' }],
    });
  const costs = async () =>
    (
      await app.db.query<{ cost_micros_usd: string | number }>(
        `select cost_micros_usd from public.ai_usage order by created_at, id`,
      )
    ).map((r) => Number(r.cost_micros_usd));
  const alertTitles = async () =>
    (
      await app.db.query<{ title: string }>(
        `select title from public.notification where type = 'system_alert' order by created_at, title`,
      )
    ).map((n) => n.title);

  const put = (body: unknown) => call(putPrices, apiRequest('PUT', '/usage/model-prices', { cookie, body }));

  beforeEach(async () => {
    await app.db.query(`delete from public.ai_usage`);
    await connectAi(app);
  });

  it('DEF-006 RULE-054 TC-020 with no price table, the 80 % and 100 % USD alerts fire from the reported cost alone', async () => {
    await app.db.query(
      `update public.owner_settings set budget_unit = 'usd', budget_amount = 20000000, budget_hard_stop = false
       where account_id = $1`,
      [app.owner.accountId],
    );
    expect(await app.db.query(`select 1 from ops.model_price`)).toHaveLength(0);
    app.models.use({ chunks: ['Hi.'], costUsd: 15.99 });
    expect((await ask()).status).toBe('complete');
    expect(await costs()).toEqual([15_990_000]);
    expect(await alertTitles()).toEqual([]);
    app.models.use({ chunks: ['Hi.'], costUsd: 0.01 });
    await ask();
    expect(await alertTitles()).toEqual(['80 % of your monthly AI budget used']);
    app.models.use({ chunks: ['Hi.'], costUsd: 4 });
    await ask();
    expect((await costs()).sort((a, b) => a - b)).toEqual([10_000, 4_000_000, 15_990_000]);
    expect(await alertTitles()).toEqual(['80 % of your monthly AI budget used', 'Monthly AI budget reached']);
  });

  it('DEF-006 the owner price table wins over a reported cost; no price and no reported cost stays 0', async () => {
    await put({
      items: [{ modelId: 'main-1', inputMicrosUsdPerMTok: 1_000_000, outputMicrosUsdPerMTok: 2_000_000 }],
    });
    // 100 tokens in, 20 out (fake default): 100 × 1 + 20 × 2 = 140 micro-units, not the reported US$5.
    app.models.use({ chunks: ['Hi.'], costUsd: 5 });
    await ask();
    expect(await costs()).toEqual([140]);
    // No price for the model and nothing reported: 0, as before.
    await put({ items: [] });
    app.models.use({ chunks: ['Hi.'] });
    await ask();
    expect((await costs()).sort((a, b) => a - b)).toEqual([0, 140]);
  });
});

describe('DEF-003 API-024 per-day figures', () => {
  it('DEF-003 grouped per local day; a row metered before a time zone change stays inside its month', async () => {
    setNow(app, '2026-11-26T15:00:00Z');
    const a = app.owner.accountId;
    // 00:30 on 1 November in Riyadh (usage month November), then the owner moves to London (still 31 October).
    await app.db.query(
      `insert into public.ai_usage (account_id, job_kind, model_id, tokens_in, tokens_out, cost_micros_usd, usage_month,
         created_at)
       values ($1, 'chat_reply', 'main-1', 10, 5, 100, '2026-11-01', '2026-10-31T21:30:00Z'),
              ($1, 'chat_reply', 'main-1', 20, 5, 200, '2026-11-01', '2026-11-10T09:00:00Z'),
              ($1, 'chat_reply', 'main-1', 30, 5, 300, '2026-11-01', '2026-11-10T10:00:00Z')`,
      [a],
    );
    await app.db.query(`update public.owner_settings set time_zone = 'Europe/London' where account_id = $1`, [
      a,
    ]);
    cookie = await signInOwner(app);
    const body = await json<{ perDay: { date: string; tokensIn: number; spentMicrosUsd: number }[] }>(
      await summary('?month=2026-11'),
    );
    expect(body.perDay.map((d) => [d.date, d.tokensIn, d.spentMicrosUsd])).toEqual([
      ['2026-11-01', 10, 100],
      ['2026-11-10', 50, 500],
    ]);
  });
});

describe('US-006 price table (API-025) and speech in usage (TD-033, TD-019)', () => {
  const put = (body: unknown) => call(putPrices, apiRequest('PUT', '/usage/model-prices', { cookie, body }));

  it('US-006 API-025 the table is replaced as a whole; unknown connections and duplicates are refused', async () => {
    const chat = await connectAi(app);
    const res = await put({
      items: [
        { modelId: 'main-1', inputMicrosUsdPerMTok: 3_000_000, outputMicrosUsdPerMTok: 15_000_000 },
        {
          connectionId: chat,
          modelId: 'main-1',
          inputMicrosUsdPerMTok: 2_500_000,
          outputMicrosUsdPerMTok: 10_000_000,
        },
        {
          modelId: 'whisper-large-v3',
          inputMicrosUsdPerMTok: 0,
          outputMicrosUsdPerMTok: 0,
          microsUsdPerAudioMinute: 1_850,
        },
      ],
    });
    expect(res.status).toBe(200);
    const table = await json<{ items: unknown[] }>(res);
    expect(contractErrors('ModelPriceTable', table)).toEqual([]);
    expect(table.items).toHaveLength(3);
    const replaced = await json<{ items: unknown[] }>(
      await put({ items: [{ modelId: 'light-1', inputMicrosUsdPerMTok: 1, outputMicrosUsdPerMTok: 2 }] }),
    );
    expect(replaced.items).toEqual([
      { modelId: 'light-1', inputMicrosUsdPerMTok: 1, outputMicrosUsdPerMTok: 2 },
    ]);

    const unknown = await put({
      items: [
        { connectionId: randomUUID(), modelId: 'x', inputMicrosUsdPerMTok: 1, outputMicrosUsdPerMTok: 1 },
      ],
    });
    expect(unknown.status).toBe(400);
    const twice = await put({
      items: [
        { modelId: 'x', inputMicrosUsdPerMTok: 1, outputMicrosUsdPerMTok: 1 },
        { modelId: 'x', inputMicrosUsdPerMTok: 2, outputMicrosUsdPerMTok: 2 },
      ],
    });
    expect(twice.status).toBe(400);
    expect(
      (await put({ items: [{ modelId: 'x', inputMicrosUsdPerMTok: -1, outputMicrosUsdPerMTok: 0 }] })).status,
    ).toBe(400);
    // Nothing changed by the refused requests.
    expect((await app.container.usageStats.prices(app.owner.accountId)).items).toHaveLength(1);
  });

  it('TC-195 TD-033 RULE-054 a voice message is metered in audio seconds, priced per minute and counts in a USD budget', async () => {
    await speechConnection();
    await put({
      items: [
        {
          modelId: 'whisper-large-v3',
          inputMicrosUsdPerMTok: 0,
          outputMicrosUsdPerMTok: 0,
          microsUsdPerAudioMinute: 1_200,
        },
      ],
    });
    // Budget US$0.000100 (100 micro-units): 5 seconds at US$0.0012 a minute = 100 micro-units → 100 %.
    await app.db.query(
      `update public.owner_settings set budget_unit = 'usd', budget_amount = 100, budget_hard_stop = true
       where account_id = $1`,
      [app.owner.accountId],
    );
    const result = await app.container.speech.transcribeVoice(app.owner.accountId, {
      audio: wavBytes(4),
      mimeType: 'audio/wav',
      languageHint: 'en',
    });
    expect(result.text.length).toBeGreaterThan(0);
    const [row] = await app.db.query<{
      job_kind: string;
      audio_seconds: number;
      cost_micros_usd: string;
      tokens_in: number;
    }>(`select job_kind, audio_seconds, cost_micros_usd, tokens_in from public.ai_usage`);
    // The fake provider reports 4.2 s → 5 s (rounded up).
    expect(row).toMatchObject({ job_kind: 'voice_input', audio_seconds: 5, tokens_in: 0 });
    expect(Number(row!.cost_micros_usd)).toBe(100);
    const alerts = await app.db.query<{ threshold: number }>(
      `select threshold from public.budget_alert order by 1`,
    );
    expect(alerts.map((x) => x.threshold)).toEqual([80, 100]);
    expect(await app.container.usage.hardStopActive(app.owner.accountId)).toBe(true);
    const page = await app.container.usageStats.dashboard(app.owner.accountId);
    expect(page).toMatchObject({ audioSeconds: 5, hardStopActive: true });
    expect(page.perModel[0]).toMatchObject({ modelId: 'whisper-large-v3', audioSeconds: 5 });
    // CR-005 §6.1 point 1: the API shows the same audio figures.
    cookie = await signInOwner(app);
    const api = await json<Record<string, unknown>>(await summary());
    expect(contractErrors('UsageSummary', api)).toEqual([]);
    expect(api).toMatchObject({
      audioSeconds: 5,
      perModel: [{ modelId: 'whisper-large-v3', audioSeconds: 5, spentMicrosUsd: 100 }],
    });
  });

  it('TC-195 RULE-054 a token budget does not count speech: no alert, no hard stop', async () => {
    await speechConnection();
    await put({
      items: [
        {
          modelId: 'whisper-large-v3',
          inputMicrosUsdPerMTok: 0,
          outputMicrosUsdPerMTok: 0,
          microsUsdPerAudioMinute: 1_200,
        },
      ],
    });
    // A 1-token budget would be reached by any token use; speech uses none.
    await app.db.query(
      `update public.owner_settings set budget_unit = 'tokens', budget_amount = 1, budget_hard_stop = true
       where account_id = $1`,
      [app.owner.accountId],
    );
    await app.container.speech.transcribeVoice(app.owner.accountId, {
      audio: wavBytes(4),
      mimeType: 'audio/wav',
      languageHint: 'en',
    });
    const [row] = await app.db.query<{ audio_seconds: number; tokens_in: number; tokens_out: number }>(
      `select audio_seconds, tokens_in, tokens_out from public.ai_usage`,
    );
    expect(row).toMatchObject({ audio_seconds: 5, tokens_in: 0, tokens_out: 0 });
    expect(await app.db.query(`select threshold from public.budget_alert`)).toEqual([]);
    expect(await app.container.usage.hardStopActive(app.owner.accountId)).toBe(false);
    expect(await app.container.usageStats.dashboard(app.owner.accountId)).toMatchObject({
      percentOfBudget: 0,
      hardStopActive: false,
    });
  });

  it('TD-019 usage at 00:30 on 1 December in Riyadh (21:30 UTC on 30 November) counts in December', async () => {
    await speechConnection();
    setNow(app, '2026-11-30T21:30:00Z');
    await app.container.speech.transcribeVoice(app.owner.accountId, {
      audio: wavBytes(2),
      mimeType: 'audio/wav',
      languageHint: 'en',
    });
    const [row] = await app.db.query<{ usage_month: Date }>(`select usage_month from public.ai_usage`);
    expect(new Date(row!.usage_month).toISOString().slice(0, 10)).toBe('2026-12-01');
    cookie = await signInOwner(app);
    const dec = await json<{ month: string }>(await summary());
    expect(dec.month).toBe('2026-12');
    expect((await app.container.usageStats.dashboard(app.owner.accountId, '2026-11')).audioSeconds).toBe(0);
    expect((await app.container.usageStats.dashboard(app.owner.accountId)).audioSeconds).toBe(5);
    // In New York the same instant is still 30 November.
    await app.db.query(`delete from public.ai_usage`);
    await app.db.query(`update public.owner_settings set time_zone = 'America/New_York'`);
    await app.container.speech.transcribeVoice(app.owner.accountId, {
      audio: wavBytes(2),
      mimeType: 'audio/wav',
      languageHint: 'en',
    });
    const [ny] = await app.db.query<{ usage_month: Date }>(`select usage_month from public.ai_usage`);
    expect(new Date(ny!.usage_month).toISOString().slice(0, 10)).toBe('2026-11-01');
    await app.db.query(`update public.owner_settings set time_zone = 'Asia/Riyadh'`);
  });
});

describe('DEV-59 (b) task assignee (API-074, API-075, agenda)', () => {
  it('US-034 TC-198 DEV-59 a task has an assignee, editable and shown on the list and the agenda', async () => {
    const now = app.clock.now();
    const created = await call(
      createTask,
      apiRequest('POST', '/tasks', {
        cookie,
        body: {
          title: 'Send the proposal',
          assignee: ' Sara ',
          dueAt: new Date(now.getTime() + 3600_000).toISOString(),
        },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(created.status).toBe(201);
    const task = await json<{ id: string; title: string; assignee: string | null }>(created);
    expect(contractErrors('Task', task)).toEqual([]);
    expect(task).toMatchObject({ title: 'Send the proposal', assignee: 'Sara' });

    const changed = await call(
      patchTask,
      apiRequest('PATCH', `/tasks/${task.id}`, { cookie, body: { assignee: 'Omar' } }),
      { taskId: task.id },
    );
    expect(await json<{ assignee: string; title: string }>(changed)).toMatchObject({
      assignee: 'Omar',
      title: 'Send the proposal',
    });
    const agenda = await json<{ items: { id: string; assignee: string | null }[] }>(
      await call(agendaToday, apiRequest('GET', '/agenda/today', { cookie })),
    );
    expect(contractErrors('Agenda', agenda)).toEqual([]);
    expect(agenda.items.find((i) => i.id === task.id)?.assignee).toBe('Omar');

    const cleared = await call(
      patchTask,
      apiRequest('PATCH', `/tasks/${task.id}`, { cookie, body: { assignee: null } }),
      { taskId: task.id },
    );
    expect((await json<{ assignee: string | null }>(cleared)).assignee).toBeNull();
    const tooLong = await call(
      patchTask,
      apiRequest('PATCH', `/tasks/${task.id}`, { cookie, body: { assignee: 'x'.repeat(201) } }),
      { taskId: task.id },
    );
    expect(tooLong.status).toBe(400);

    // Tasks created before slice 9 (owner in the title) stay as they are, without an assignee.
    await app.db.query(`insert into public.task (account_id, title) values ($1, 'Book the room (Moaaz)')`, [
      app.owner.accountId,
    ]);
    const list = await json<{ items: { title: string; assignee: string | null }[] }>(
      await call(listTasks, apiRequest('GET', '/tasks?limit=10', { cookie })),
    );
    expect(list.items.find((i) => i.title === 'Book the room (Moaaz)')?.assignee).toBeNull();
  });
});
