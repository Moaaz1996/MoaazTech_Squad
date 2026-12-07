import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listActivity } from '@/app/api/v1/activity-log/route';
import { GET as getSummary } from '@/app/api/v1/usage/summary/route';
import { setContainerForTests } from '@/app/_server/container';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { agentId, json, resetSlice7, setNow } from './support/slice7';

/**
 * CR-012 build PR 3: the per-day filters of API-024 (US-070, FR-105, D-10: TC-271) and the filters and order of the
 * security activity log, API-105 (US-071, FR-105, D-11: TC-273). Every response is checked against openapi.yaml;
 * rows of another account are never counted or listed.
 */

let app: TestApp;
let cookie: string;
let otherAccount: string;

beforeAll(async () => {
  app = await createTestApp();
  cookie = await signInOwner(app);
});
afterAll(async () => app.close());
beforeEach(async () => {
  setContainerForTests(app.container);
  await resetSlice7(app);
  if (otherAccount) {
    await app.db.query(`delete from public.agent where account_id = $1`, [otherAccount]);
    await app.db.query(`delete from public.account where id = $1`, [otherAccount]);
  }
  otherAccount = randomUUID();
  await app.db.query(`insert into public.account (id, name) values ($1, 'Other')`, [otherAccount]);
  setNow(app, '2026-11-26T15:00:00Z');
  cookie = await signInOwner(app);
  // After the sign-in, so the log holds only what a test seeds.
  await app.db.query(`delete from public.activity_log`);
});

const summary = async (query = '') =>
  call(getSummary, apiRequest('GET', `/usage/summary${query}`, { cookie }));
const activity = async (query = '') =>
  call(listActivity, apiRequest('GET', `/activity-log${query}`, { cookie }));

interface Summary {
  spentMicrosUsd: number;
  perAgent: { agentId: string; spentMicrosUsd: number }[];
  perModel: { modelId: string; spentMicrosUsd: number }[];
  perDay: { date: string; tokensIn: number; spentMicrosUsd: number }[];
}

async function usageRow(
  account: string,
  agent: string | null,
  model: string,
  at: string,
  micros: number,
  tokensIn = 10,
): Promise<void> {
  await app.db.query(
    `insert into public.ai_usage (account_id, agent_id, job_kind, model_id, tokens_in, tokens_out, cost_micros_usd,
       usage_month, created_at)
     values ($1, $2, 'chat_reply', $3, $4, 5, $5, '2026-11-01', $6)`,
    [account, agent, model, tokensIn, micros, at],
  );
}

describe('US-070 FR-105 API-024 per-day filters (TC-271)', () => {
  it('US-070 TC-271 agentId and modelId narrow perDay only; the month totals and the other tables do not change', async () => {
    const a = app.owner.accountId;
    const finance = await agentId(app, 'finance');
    const hr = await agentId(app, 'hr');
    await usageRow(a, finance, 'model-x', '2026-11-02T09:00:00Z', 1_000, 100);
    await usageRow(a, finance, 'model-y', '2026-11-02T10:00:00Z', 2_000, 200);
    await usageRow(a, hr, 'model-x', '2026-11-03T09:00:00Z', 4_000, 400);
    await usageRow(a, finance, 'model-x', '2026-11-05T21:30:00Z', 8_000, 800); // 00:30 on 6 Nov in Riyadh
    await usageRow(a, null, 'model-x', '2026-11-07T09:00:00Z', 16_000, 1_600); // speech, no agent

    const all = await summary('?month=2026-11');
    expect(all.status).toBe(200);
    const whole = await json<Summary>(all);
    expect(contractErrors('UsageSummary', whole)).toEqual([]);
    expect(whole.perDay.map((d) => d.date)).toEqual(['2026-11-02', '2026-11-03', '2026-11-06', '2026-11-07']);

    const res = await summary(`?month=2026-11&agentId=${finance}&modelId=model-x`);
    expect(res.status).toBe(200);
    const narrowed = await json<Summary>(res);
    expect(contractErrors('UsageSummary', narrowed)).toEqual([]);
    expect(narrowed.perDay.map((d) => [d.date, d.tokensIn, d.spentMicrosUsd])).toEqual([
      ['2026-11-02', 100, 1_000],
      ['2026-11-06', 800, 8_000],
    ]);
    // D-10: the month totals, the per-agent and the per-model tables stay the whole month.
    expect(narrowed.spentMicrosUsd).toBe(whole.spentMicrosUsd);
    expect(narrowed.perAgent).toEqual(whole.perAgent);
    expect(narrowed.perModel).toEqual(whole.perModel);

    const byAgent = await json<Summary>(await summary(`?month=2026-11&agentId=${hr}`));
    expect(byAgent.perDay.map((d) => [d.date, d.spentMicrosUsd])).toEqual([['2026-11-03', 4_000]]);
    const byModel = await json<Summary>(await summary('?month=2026-11&modelId=model-y'));
    expect(byModel.perDay.map((d) => [d.date, d.spentMicrosUsd])).toEqual([['2026-11-02', 2_000]]);
    // A model without use in the month: an empty perDay, not an error.
    const unused = await summary('?month=2026-11&modelId=never-used');
    expect(unused.status).toBe(200);
    expect((await json<Summary>(unused)).perDay).toEqual([]);
  });

  it("US-070 TC-271 an unknown agent, another account's agent and bad values are 400 VALIDATION_FAILED", async () => {
    const [other] = await app.db.query<{ id: string }>(
      `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar)
       values ($1, 'finance', 'Finance', 'المالية', 'R', 'د') returning id`,
      [otherAccount],
    );
    await usageRow(otherAccount, other!.id, 'model-x', '2026-11-02T09:00:00Z', 9_000);
    for (const query of [
      `?agentId=${randomUUID()}`, // unknown
      `?agentId=${other!.id}`, // another account's (RLS / ownership)
      '?agentId=not-a-uuid',
      `?modelId=${'m'.repeat(201)}`,
      '?modelId=',
      '?sort=cost',
    ]) {
      const res = await summary(query);
      expect(res.status, query).toBe(400);
      const problem = await json<{ code: string }>(res);
      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(contractErrors('Problem', problem)).toEqual([]);
    }
    // The other account's use never shows in the owner's figures.
    const own = await json<Summary>(await summary('?month=2026-11&modelId=model-x'));
    expect(own.perDay).toEqual([]);
    expect(own.spentMicrosUsd).toBe(0);
  });
});

describe('US-071 FR-105 API-105 filters and order of the security activity (TC-273)', () => {
  const EVENTS = ['sign_in', 'settings_changed', 'key_added', 'sign_out'] as const;

  /** 120 entries over 3 weeks (from 1 to 21 November 2026, Riyadh), incl. 4 failed sign-ins. */
  async function seed(): Promise<void> {
    const a = app.owner.accountId;
    const values: string[] = [];
    const params: unknown[] = [a];
    let n = 0;
    const add = (event: string, at: string) => {
      params.push(event, at);
      values.push(`($1, $${params.length - 1}, $${params.length})`);
      n += 1;
    };
    for (let i = 0; i < 116; i++) {
      const day = 1 + (i % 21);
      add(
        EVENTS[i % EVENTS.length]!,
        `2026-11-${String(day).padStart(2, '0')}T${String(6 + (i % 12)).padStart(2, '0')}:00:00Z`,
      );
    }
    add('sign_in_failed', '2026-10-31T21:30:00Z'); // 00:30 on 1 Nov in Riyadh: inside 1–7 Nov
    add('sign_in_failed', '2026-11-04T08:00:00Z');
    add('sign_in_failed', '2026-11-07T20:59:00Z'); // 23:59 on 7 Nov in Riyadh: inside
    add('sign_in_failed', '2026-11-07T21:00:00Z'); // 00:00 on 8 Nov in Riyadh: outside
    expect(n).toBe(120);
    await app.db.query(
      `insert into public.activity_log (account_id, event, created_at) values ${values.join(', ')}`,
      params,
    );
    // Another account's failed sign-in in the same days is never listed.
    await app.db.query(
      `insert into public.activity_log (account_id, event, created_at) values ($1, 'sign_in_failed', '2026-11-03T09:00:00Z')`,
      [otherAccount],
    );
  }

  interface Page {
    items: { id: string; event: string; createdAt: string }[];
    nextCursor: string | null;
  }

  async function all(query: string): Promise<Page['items']> {
    const items: Page['items'] = [];
    let cursor: string | null = null;
    do {
      const res = await activity(`${query}${cursor ? `&cursor=${cursor}` : ''}`);
      expect(res.status).toBe(200);
      const page = await json<Page>(res);
      expect(Object.keys(page).sort()).toEqual(['items', 'nextCursor']);
      for (const item of page.items) expect(contractErrors('ActivityLogEntry', item)).toEqual([]);
      items.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    return items;
  }

  it("US-071 TC-273 event and dates in the owner's time zone, over the whole log, page by page", async () => {
    await seed();
    const failed = await all('?event=sign_in_failed&from=2026-11-01&to=2026-11-07&limit=1');
    expect(failed.map((i) => i.createdAt)).toEqual([
      '2026-11-07T20:59:00.000Z',
      '2026-11-04T08:00:00.000Z',
      '2026-10-31T21:30:00.000Z',
    ]);
    // The cursor alone carries the filters: the second page without repeating them is the same.
    const first = await json<Page>(
      await activity('?event=sign_in_failed&from=2026-11-01&to=2026-11-07&limit=1'),
    );
    const second = await json<Page>(await activity(`?limit=1&cursor=${first.nextCursor}`));
    expect(second.items.map((i) => i.createdAt)).toEqual(['2026-11-04T08:00:00.000Z']);

    // Several kinds (the parameter repeats); a single date; only one side of the range.
    const two = await all('?event=sign_in_failed&event=sign_out&from=2026-11-04&to=2026-11-04&limit=50');
    expect(new Set(two.map((i) => i.event))).toEqual(new Set(['sign_in_failed', 'sign_out']));
    expect(
      two.every((i) => i.createdAt.startsWith('2026-11-04') || i.createdAt.startsWith('2026-11-03T2')),
    ).toBe(true);
    const since = await all('?from=2026-11-21&limit=50');
    expect(since.length).toBeGreaterThan(0);
    expect(since.every((i) => i.createdAt >= '2026-11-20T21:00:00.000Z')).toBe(true);
    const total = await all('?limit=100');
    expect(total).toHaveLength(120);
  });

  it('US-071 TC-273 order=asc lists the oldest first and every page keeps the order and the filters', async () => {
    await seed();
    const asc = await all('?order=asc&limit=7');
    expect(asc).toHaveLength(120);
    const times = asc.map((i) => i.createdAt);
    expect([...times].sort()).toEqual(times);
    expect(times[0]).toBe('2026-10-31T21:30:00.000Z');
    const desc = await all('?order=desc&limit=7');
    expect(desc.map((i) => i.id)).toEqual([...asc].reverse().map((i) => i.id));
    const failedAsc = await all('?event=sign_in_failed&order=asc&limit=1');
    expect(failedAsc.map((i) => i.createdAt)).toEqual([
      '2026-10-31T21:30:00.000Z',
      '2026-11-04T08:00:00.000Z',
      '2026-11-07T20:59:00.000Z',
      '2026-11-07T21:00:00.000Z',
    ]);
  });

  it('US-071 TC-273 from after to, a cursor with other filters and bad values are 400 VALIDATION_FAILED', async () => {
    await seed();
    const page = await json<Page>(await activity('?event=sign_in&limit=2'));
    expect(page.nextCursor).not.toBeNull();
    for (const query of [
      '?from=2026-11-08&to=2026-11-01',
      `?event=sign_out&cursor=${page.nextCursor}`, // a cursor used with other filters
      `?order=asc&cursor=${page.nextCursor}`,
      '?event=unknown_event',
      '?from=2026-02-30',
      '?to=7-11-2026',
      '?order=newest',
      `?${Array.from({ length: 21 }, () => 'event=sign_in').join('&')}`,
    ]) {
      const res = await activity(query);
      expect(res.status, query).toBe(400);
      const problem = await json<{ code: string; errors?: { field: string }[] }>(res);
      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(contractErrors('Problem', problem)).toEqual([]);
    }
    // The same filters sent again with their cursor are accepted.
    const same = await activity(`?event=sign_in&limit=2&cursor=${page.nextCursor}`);
    expect(same.status).toBe(200);
  });
});
