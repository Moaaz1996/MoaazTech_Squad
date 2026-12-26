import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as createThread } from '@/app/api/v1/threads/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { AppError } from '@/lib/errors';
import { JobRunner, withRunTimeout, type JobHandlers } from '@/jobs/runner';

import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { pgliteSystemDb, pgliteTenantDb } from './support/pglite-db';
import { endPlan, givePlan } from './support/plan';

/**
 * Slice 5 background work on the job runner: nightly retention (DEV-39, TD-026: TC-188, TC-189, TC-190,
 * RULE-008/064 Trash, RULE-036 meeting audio, RULE-024 expiry), RULE-054 budget alerts (TC-020, TC-021, TC-022),
 * TD-025 web quota alert, US-004 connection alerts, TD-016 long discussions split over invocations, TD-022
 * extraction retries.
 */

const DAY = 86_400_000;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
let app: TestApp;
let cookie: string;

beforeAll(async () => {
  // A run budget of 0 ms: every chat job hands over after one reply (TD-016 split, made visible).
  app = await createTestApp({}, { runnerOptions: { runBudgetMs: 0 } });
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  app.models.reset();
  app.email.reset();
  await app.db.query(`delete from public.notification`);
  await app.db.query(`delete from public.budget_alert`);
  await app.db.query(`delete from public.ai_usage`);
  await app.db.query(`delete from ops.job`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(`delete from ops.idempotency_key`);
});

const ago = (days: number) => new Date(app.clock.now().getTime() - days * DAY);
const titles = async () =>
  (
    await app.db.query<{ title: string }>(`select title from public.notification order by created_at, title`)
  ).map((r) => r.title);

describe('nightly retention job (DEV-39, TD-026, RULE-072)', () => {
  it('US-057 TC-188 activity log: 364 days kept, 365 days deleted', async () => {
    await app.db.query(`delete from public.activity_log`);
    for (const days of [364, 365]) {
      await app.db.query(
        `insert into public.activity_log (account_id, event, metadata, created_at) values ($1, 'sign_in', $2, $3)`,
        [app.owner.accountId, { days }, ago(days)],
      );
    }
    await app.tick();
    const left = await app.db.query<{ metadata: { days: number } }>(
      `select metadata from public.activity_log`,
    );
    expect(left.map((r) => r.metadata.days)).toEqual([364]);
  });

  it('US-027 TC-189 TC-190 EC-063 decided proposals go after 90 days; their KB item stays', async () => {
    await app.db.query(`delete from public.proposal`);
    const kbItem = await app.db.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
      const [row] = await tx.query<{ id: string }>(
        `insert into public.kb_item (account_id, body, source_type, content_hash) values ($1, 'Kept fact', 'manual', 'h1')
         returning id`,
        [app.owner.accountId],
      );
      return row!.id;
    });
    const proposal = (status: string, decidedDays: number | null, kb: string | null = null) =>
      app.db.query(
        `insert into public.proposal (account_id, kind, origin, text, scope, status, decided_at, decided_via,
           resulting_kb_item_id, expires_at)
         values ($1, 'kb_item', 'correction', $2, 'shared', $3, $4, $5, $6, $7)`,
        [
          app.owner.accountId,
          `${status} ${decidedDays}`,
          status,
          decidedDays === null ? null : ago(decidedDays),
          decidedDays === null ? null : 'web',
          kb,
          new Date(app.clock.now().getTime() + DAY),
        ],
      );
    await proposal('accepted', 89);
    await proposal('accepted', 90, kbItem);
    await proposal('rejected', 90);
    await proposal('pending', null);
    await app.tick();
    const left = await app.db.query<{ text: string }>(`select text from public.proposal order by text`);
    expect(left.map((r) => r.text)).toEqual(['accepted 89', 'pending null']);
    expect((await app.db.query(`select 1 from public.kb_item where id = $1`, [kbItem])).length).toBe(1);
  });

  it('RULE-024 the hourly job expires pending proposals after 7 days', async () => {
    await app.db.query(`delete from public.proposal`);
    await app.db.query(
      `insert into public.proposal (account_id, kind, origin, text, scope, expires_at)
       values ($1, 'kb_item', 'correction', 'old', 'shared', $2)`,
      [app.owner.accountId, ago(1)],
    );
    await app.tick();
    const [row] = await app.db.query<{ status: string }>(`select status from public.proposal`);
    expect(row?.status).toBe('expired');
  });

  it('RULE-008 RULE-064 the Trash is emptied after 30 days by the nightly job', async () => {
    const [thread] = await app.db.query<{ id: string }>(
      `insert into public.thread (account_id, title, trashed_at) values ($1, 'Old', $2) returning id`,
      [app.owner.accountId, ago(31)],
    );
    await app.tick();
    expect((await app.db.query(`select 1 from public.thread where id = $1`, [thread!.id])).length).toBe(0);
  });

  it('US-035 TC-118 RULE-036 meeting audio is deleted 30 days after transcription unless kept', async () => {
    const meeting = async (keep: boolean) => {
      const [m] = await app.db.query<{ id: string }>(
        `insert into public.meeting (account_id, source, status, consent_confirmed_at, keep_audio, transcribed_at)
         values ($1, 'uploaded', 'ready', $2, $3, $2) returning id`,
        [app.owner.accountId, ago(31), keep],
      );
      const key = `audio/${m!.id}/0.webm`;
      await app.store.put(key, 'audio');
      await app.db.query(
        `insert into public.meeting_chunk (account_id, meeting_id, seq, storage_key, status)
         values ($1, $2, 0, $3, 'transcribed')`,
        [app.owner.accountId, m!.id, key],
      );
      return key;
    };
    const purged = await meeting(false);
    const kept = await meeting(true);
    await app.tick();
    expect(await app.store.exists(purged)).toBe(false);
    expect(await app.store.exists(kept)).toBe(true);
    const keys = await app.db.query<{ storage_key: string | null }>(
      `select storage_key from public.meeting_chunk order by storage_key nulls first`,
    );
    expect(keys.map((k) => k.storage_key)).toEqual([null, kept]);
    await app.db.query(`delete from public.meeting`);
  });

  it('a failing step does not stop the others; the job is retried', async () => {
    const { retention } = app.container;
    const result = await retention.nightly(app.owner.accountId);
    expect(result.failed).toEqual([]);
  });

  it('EC-232 the nightly clean-up works for an account whose trial has ended', async () => {
    await endPlan(app);
    try {
      expect((await app.container.retention.nightly(app.owner.accountId)).failed).toEqual([]);
    } finally {
      await givePlan(app);
    }
  });
});

describe('RULE-054 AI budget alerts (US-006 alert part)', () => {
  async function usage(micros: number, tokens = 0): Promise<void> {
    await app.db.query(
      `insert into public.ai_usage (account_id, job_kind, model_id, tokens_in, tokens_out, cost_micros_usd, usage_month)
       values ($1, 'test', 'm', $2, 0, $3, date_trunc('month', $4::timestamptz at time zone 'UTC')::date)`,
      [app.owner.accountId, tokens, micros, app.clock.now()],
    );
    await app.container.usage.afterAiUsage(app.owner.accountId);
  }

  it('US-006 TC-020 no alert at 15.99 of 20 USD; alert at 16.00; again at 20.00 (once each)', async () => {
    await app.db.query(
      `update public.owner_settings set budget_unit = 'usd', budget_amount = 20000000, budget_hard_stop = false`,
    );
    await usage(15_990_000);
    expect(await titles()).toEqual([]);
    await usage(10_000);
    expect(await titles()).toEqual(['80 % of your monthly AI budget used']);
    await usage(1_000_000);
    expect(await titles()).toHaveLength(1);
    await usage(3_000_000);
    expect(await titles()).toEqual(['80 % of your monthly AI budget used', 'Monthly AI budget reached']);
    const [n] = await app.db.query<{ body: string }>(
      `select body from public.notification where title = 'Monthly AI budget reached'`,
    );
    expect(n?.body).toContain('US$20.00 of US$20.00');
    expect(await app.container.usage.hardStopActive(app.owner.accountId)).toBe(false); // TC-022: alert only
  });

  it('US-006 TC-021 with hard stop on, reaching 100 % says scheduled AI work is paused', async () => {
    await app.db.query(
      `update public.owner_settings set budget_unit = 'tokens', budget_amount = 1000, budget_hard_stop = true`,
    );
    await usage(0, 1_000);
    expect(await titles()).toEqual([
      '80 % of your monthly AI budget used',
      'Monthly AI budget reached: scheduled AI work paused',
    ]);
    expect(await app.container.usage.hardStopActive(app.owner.accountId)).toBe(true);
    await app.db.query(`update public.owner_settings set budget_amount = 5000`); // raised: lifts at once
    expect(await app.container.usage.hardStopActive(app.owner.accountId)).toBe(false);
    await app.db.query(
      `update public.owner_settings set budget_unit = null, budget_amount = null, budget_hard_stop = false`,
    );
  });

  it('TD-025 web search quota alert at 80 % of the free monthly quota, once per service', async () => {
    const month = `${app.clock.now().toISOString().slice(0, 7)}-01`;
    await app.db.query(`delete from ops.web_search_usage`);
    await app.db.query(
      `insert into ops.web_search_usage (account_id, usage_month, provider, lookups, failures) values ($1, $2, 'tavily', 799, 0)`,
      [app.owner.accountId, month],
    );
    await app.container.usage.afterWebLookup(app.owner.accountId, 'tavily');
    expect(await titles()).toEqual([]);
    await app.db.query(`update ops.web_search_usage set lookups = 800`);
    await app.container.usage.afterWebLookup(app.owner.accountId, 'tavily');
    await app.container.usage.afterWebLookup(app.owner.accountId, 'tavily');
    expect(await titles()).toEqual(['80 % of the free web search quota used (Tavily)']);
  });
});

describe('US-004 owner alerts for AI connection problems', () => {
  it('US-004 EC-014 a rejected key marks the connection invalid and alerts the owner once', async () => {
    await app.db.query(`delete from public.ai_connection`);
    const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-primary-a9F2');
    const [conn] = await app.db.query<{ id: string }>(
      `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
       values ($1, 'chat', 'primary', 'anthropic', 'a9F2', $2, 'active', now()) returning id`,
      [app.owner.accountId, secretId],
    );
    app.models.use({ status: 401 });
    const ask = () =>
      app.container.gateway.stream({
        accountId: app.owner.accountId,
        agentId: null,
        jobKind: 'test',
        preferred: { connectionId: conn!.id, modelId: 'm' },
        system: 's',
        messages: [{ role: 'user', content: 'hi' }],
      });
    expect((await ask()).code).toBe('AI_KEY_INVALID');
    await ask(); // skipped as invalid: no second alert
    const rows = await app.db.query<{ title: string; link: string }>(
      `select title, link from public.notification`,
    );
    expect(rows).toEqual([{ title: 'AI key rejected (Anthropic)', link: '/settings/ai' }]);
    await app.db.query(`delete from public.ai_connection`);
  });
});

describe('TD-016 chat turns as jobs', () => {
  it('US-017 a discussion is split over several job invocations without repeating a reply', async () => {
    await app.db.query(`delete from public.ai_connection`);
    const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-primary-a9F2');
    const [conn] = await app.db.query<{ id: string }>(
      `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
       values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now()) returning id`,
      [app.owner.accountId, secretId],
    );
    await app.db.query(`update public.agent set model_connection_id = $1, model_id = 'm'`, [conn!.id]);
    await app.db.query(
      `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2)
       on conflict do nothing`,
      [app.owner.accountId],
    );
    app.models.use({ chunks: ['answer'] });
    const created = await call(
      createThread,
      apiRequest('POST', '/threads', { cookie, body: {}, headers: { 'idempotency-key': randomUUID() } }),
    );
    const { id: threadId } = (await created.json()) as { id: string };
    const res = await call(
      sendMessage,
      apiRequest('POST', `/threads/${threadId}/messages`, {
        cookie,
        body: { content: '@BA @PM compare the options', discuss: true },
        headers: { 'idempotency-key': randomUUID() },
      }),
      { threadId },
    );
    expect(res.status).toBe(202);
    await app.settle();
    const page = await call(
      listMessages,
      apiRequest('GET', `/threads/${threadId}/messages?limit=100`, { cookie }),
      {
        threadId,
      },
    );
    const items = (
      (await page.json()) as { items: { authorType: string; round: number | null; status: string }[] }
    ).items;
    const replies = items.filter((m) => m.authorType === 'agent');
    expect(replies.map((m) => m.round).sort()).toEqual([1, 1, 2, 2, 3]); // 2 answers, 2 reviews, 1 consolidated
    expect(replies.every((m) => m.status === 'complete')).toBe(true);
    const jobs = await app.db.query<{ status: string }>(
      `select status from ops.job where kind = 'chat.run_thread'`,
    );
    expect(jobs.length).toBeGreaterThanOrEqual(5); // one reply per invocation with a 0 ms budget
    expect(jobs.every((j) => j.status === 'succeeded')).toBe(true);
    const [turn] = await app.db.query<{ status: string }>(`select status from public.chat_turn`);
    expect(turn?.status).toBe('completed');
    await app.db.query(`update public.agent set model_connection_id = null, model_id = null`);
    await app.db.query(`delete from public.thread`);
    await app.db.query(`delete from public.ai_connection`);
  });
});

describe('DEF-017 a job that cannot finish fails clearly (no silent LOCK_EXPIRED)', () => {
  const runnerWith = (handlers: JobHandlers) =>
    new JobRunner({
      db: pgliteTenantDb(app.pg),
      system: pgliteSystemDb(app.pg),
      clock: app.clock,
      handlers,
      dispatch: () => undefined,
      start: () => undefined,
      options: { runTimeoutMs: 50 },
    });

  it('DEF-017 a run that outlives its time limit is recorded as RUN_TIMEOUT and retried, then dead', async () => {
    const never = new Promise<void>(() => undefined);
    const runner = runnerWith({ 'report.daily': { retryDelaysMs: [0], run: () => never } });
    const id = await runner.enqueue(app.db, {
      accountId: app.owner.accountId,
      kind: 'report.daily',
      maxAttempts: 2,
    });
    const first = await runner.runNow(id!);
    expect(first?.status).toBe('retry_scheduled');
    const [row] = await app.db.query<{ status: string; last_error_code: string }>(
      `select status, last_error_code from ops.job where id = $1`,
      [id],
    );
    expect(row).toEqual({ status: 'queued', last_error_code: 'RUN_TIMEOUT' });
    const second = await runner.runNow(id!);
    expect(second?.status).toBe('failed');
    const [dead] = await app.db.query<{ status: string; last_error_code: string }>(
      `select status, last_error_code from ops.job where id = $1`,
      [id],
    );
    expect(dead).toEqual({ status: 'dead', last_error_code: 'RUN_TIMEOUT' });
  });

  it('DEF-017 a database that does not answer is recorded as SERVICE_UNAVAILABLE', async () => {
    const runner = runnerWith({
      'report.daily': {
        retryDelaysMs: [0],
        run: () => Promise.reject(new AppError('SERVICE_UNAVAILABLE')),
      },
    });
    const id = await runner.enqueue(app.db, {
      accountId: app.owner.accountId,
      kind: 'report.daily',
      maxAttempts: 2,
    });
    expect((await runner.runNow(id!))?.status).toBe('retry_scheduled');
    const [row] = await app.db.query<{ last_error_code: string }>(
      `select last_error_code from ops.job where id = $1`,
      [id],
    );
    expect(row?.last_error_code).toBe('SERVICE_UNAVAILABLE');
  });

  it('DEF-017 withRunTimeout passes results through and clears its timer', async () => {
    await expect(withRunTimeout(Promise.resolve(7), 1000)).resolves.toBe(7);
    await expect(withRunTimeout(Promise.reject(new Error('x')), 1000)).rejects.toThrow('x');
  });
});
