import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as searchUsage } from '@/app/api/v1/account/search-usage/route';
import { DELETE as removeMember } from '@/app/api/v1/account/members/[userId]/route';
import { GET as listPlaces } from '@/app/api/v1/account/places/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { POST as createThread } from '@/app/api/v1/threads/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import { withAccountContext } from '@/lib/db/context';

import type { FakeModels } from '../support/fake-models';
import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';
import { connectAi } from './support/slice7';

/**
 * CR-020 C8 (US-126, US-154; FR-145, FR-173; RULE-131, RULE-157; ADR-041 §3; SEC-083): the platform's web searches are
 * counted, and stop at the limit of the plan, at the part of a member and at the total of the team.
 */
interface Person {
  userId: string;
  accountId: string;
  cookie: string;
}
interface Reply {
  authorType: string;
  content: string;
  status: string;
  systemCode: string | null;
}

let app: TestApp;
let lone: Person;
let sara: Person;
let ali: Person;
let mona: Person;
let team: string;

async function sessionOf(userId: string, accountId: string): Promise<Person> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [accountId, userId, sha256Hex(token), app.clock.now()],
  );
  return { userId, accountId, cookie: `${SESSION_COOKIE}=${token}` };
}
const request = (who: Person, method: string, url: string, body?: unknown) =>
  apiRequest(method, url, {
    cookie: who.cookie,
    account: who.accountId,
    body,
    headers: { 'idempotency-key': randomUUID() },
  });
const as = <T>(who: Person, fn: () => Promise<T>) =>
  withAccountContext({ accountId: who.accountId, userId: who.userId, actor: 'member' }, fn);
const lookup = (who: Person) => as(who, () => app.container.web.lookup(who.accountId, 'a question'));
/** `ok`, `own`, `team` or why the lookup failed. */
const result = async (who: Person) => {
  const out = await lookup(who);
  return out.ok ? 'ok' : out.reason === 'limit' ? out.limit : out.reason;
};
const usage = async (who: Person, status = 200) => {
  const res = await call(searchUsage, request(who, 'GET', '/account/search-usage'));
  expect(res.status).toBe(status);
  return (await res.json()) as Record<string, unknown>;
};
const setLimit = (accountId: string, limit: number) =>
  app.db.query(
    `insert into public.account_limit (account_id, platform_search_monthly_limit) values ($1, $2)
     on conflict (account_id) do update set platform_search_monthly_limit = excluded.platform_search_monthly_limit`,
    [accountId, limit],
  );
const setPart = (who: Person, part: number | null) =>
  app.db.query(
    `update public.account_place set search_part = $3 where account_id = $1 and user_id = $2 and closed_at is null`,
    [who.accountId, who.userId, part],
  );
const placeSearches = async (who: Person) => {
  const res = await call(listPlaces, request(who, 'GET', '/account/places'));
  const body = (await res.json()) as {
    items: { id: string; userId: string | null; used: { platformSearches: number } }[];
    team: { used: { platformSearches: number } } | null;
  };
  return body;
};
const usedBy = async (who: Person) =>
  (await placeSearches(who)).items.find((p) => p.userId === who.userId)!.used.platformSearches;

beforeAll(async () => {
  app = await createTestApp();
  lone = await sessionOf(app.owner.userId, app.owner.accountId);
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await sessionOf(app.owner.userId, team);
  ali = await sessionOf(await seedMember(app.pg, team, 'ali@example.test'), team);
  mona = await sessionOf(await seedMember(app.pg, team, 'mona@example.test', 'admin'), team);
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  app.models.reset();
  app.search.tavily.reset();
  app.search.brave.reset();
  for (const table of [
    'ops.rate_limit_bucket',
    'ops.search_reservation',
    'public.account_search_usage',
    'public.account_place_usage',
  ])
    await app.db.query(`delete from ${table}`);
  await app.db.query(`update public.account_place set search_part = null`);
});

describe('TC-467 a personal account stops at the limit of its plan (RULE-131)', () => {
  it('SEC-083 50 searches at once with a limit of 10: exactly 10 are made', async () => {
    await setLimit(lone.accountId, 10);
    const out = await Promise.all(Array.from({ length: 50 }, () => result(lone)));
    expect(out.filter((r) => r === 'ok')).toHaveLength(10);
    expect(out.filter((r) => r === 'own')).toHaveLength(40);
    expect(app.search.tavily.queries).toHaveLength(10);
    const body = await usage(lone);
    expect(contractErrors('AccountSearchUsage', body)).toEqual([]);
    expect(body).toMatchObject({
      platformUsed: 10,
      platformLimit: 10,
      limitReachedAt: app.clock.now().toISOString(),
      definition: expect.stringContaining('One search = one web lookup') as string,
    });
  });

  it('EC-234 a failed search is given back once; the second service belongs to the same search', async () => {
    await setLimit(lone.accountId, 3);
    app.search.tavily.mode = 'fail';
    expect(await result(lone)).toBe('ok'); // the fallback answered
    expect((await usage(lone)).platformUsed).toBe(1);
    app.search.brave.mode = 'fail';
    for (let i = 0; i < 4; i++) expect(await result(lone)).toBe('failed');
    app.search.tavily.mode = 'slow';
    app.search.brave.mode = 'slow';
    expect(await result(lone)).toBe('timeout');
    expect((await usage(lone)).platformUsed).toBe(1);

    const [open] = await app.db.query<{ id: string }>(
      `select id from ops.search_reservation where released_at is null`,
    );
    const release = (who: Person) =>
      as(who, async () => {
        const [row] = await app.container.db.query<{ done: boolean }>(
          `select app.release_platform_search($1, $2) as done`,
          [open!.id, app.clock.now()],
        );
        return row!.done;
      });
    expect(await release(ali)).toBe(false); // not the account of this search
    expect([await release(lone), await release(lone)]).toEqual([true, false]);
    expect((await usage(lone)).platformUsed).toBe(0);
  });

  it('RULE-131 the next month starts at 0', async () => {
    await setLimit(lone.accountId, 1);
    expect([await result(lone), await result(lone)]).toEqual(['ok', 'own']);
    await app.db.query(
      `update public.account_search_usage set period_start = (period_start - interval '1 month')::date`,
    );
    expect(await result(lone)).toBe('ok');
  });

  it('RULE-132 without a running plan nothing is searched', async () => {
    await setLimit(lone.accountId, 5);
    await app.db.query(`update public.account set state = 'read_only' where id = $1`, [lone.accountId]);
    expect(await result(lone)).toBe('failed');
    await app.db.query(`update public.account set state = 'active' where id = $1`, [lone.accountId]);
    expect(app.search.tavily.queries).toEqual([]);
  });
});

describe('TC-536 a team never uses more than its plan (RULE-157)', () => {
  it('EC-309 the part of a member, then the total of the team; the others go on until then', async () => {
    await setLimit(team, 5);
    await setPart(ali, 2);
    await setPart(sara, 0);
    await setPart(mona, 3);
    expect([await result(ali), await result(ali), await result(ali)]).toEqual(['ok', 'ok', 'own']);
    expect(await result(sara)).toBe('own');
    expect(await result(mona)).toBe('ok');
    expect(await usedBy(ali)).toBe(2);

    // The used part of Ali moves to Mona: the team still stops at 5 together, also with searches at the same moment.
    await setPart(ali, 0);
    await setPart(mona, 5);
    const out = await Promise.all(Array.from({ length: 6 }, () => result(mona)));
    expect(out.sort()).toEqual(['ok', 'ok', 'team', 'team', 'team', 'team']);
    expect((await placeSearches(sara)).team!.used.platformSearches).toBe(5);
    expect(await usage(mona)).toMatchObject({ platformUsed: 5, platformLimit: 5 });
  });

  it('RULE-107 a member does not see the numbers of the team', async () => {
    expect(await usage(ali, 403)).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('EC-258 what was used stays with the place when the person leaves', async () => {
    await setLimit(team, 30);
    await result(ali);
    const place = (await placeSearches(sara)).items.find((p) => p.userId === ali.userId)!;
    await call(removeMember, request(sara, 'DELETE', `/account/members/${ali.userId}`), {
      userId: ali.userId,
    });
    expect((await placeSearches(sara)).items.find((p) => p.id === place.id)).toMatchObject({
      userId: null,
      used: { platformSearches: 1 },
    });
    expect(await result(ali)).toBe('failed'); // no place, no account, no search
  });
});

describe('US-126 the agent goes on without web search and says so', () => {
  const searching: Parameters<FakeModels['use']>[0] = (_target, made) =>
    made.messages.some((m) => m.role === 'tool')
      ? { chunks: ['From what I know.'] }
      : {
          toolCalls: ['first', 'second'].map((query) => ({ toolName: 'web_search', input: { query } })),
        };
  /** An AI connection whose data-transfer notice was read (RULE-012). */
  async function connect(accountId: string): Promise<void> {
    await connectAi(app, accountId);
    await app.db.query(
      `insert into public.data_transfer_ack (account_id, provider, notice_version)
       select $1, provider, 1 from public.ai_connection where account_id = $1 on conflict do nothing`,
      [accountId],
    );
  }
  async function ask(who: Person, content: string): Promise<Reply> {
    const thread = await call(createThread, request(who, 'POST', '/threads', {}));
    const threadId = ((await thread.json()) as { id: string }).id;
    const sent = await call(sendMessage, request(who, 'POST', `/threads/${threadId}/messages`, { content }), {
      threadId,
    });
    expect(sent.status).toBe(202);
    await app.settle();
    const list = await call(listMessages, request(who, 'GET', `/threads/${threadId}/messages?limit=10`), {
      threadId,
    });
    const { items } = (await list.json()) as { items: Reply[] };
    expect(contractErrorsForArray('Message', items)).toEqual([]);
    return items.find((m) => m.authorType === 'agent')!;
  }

  it('EC-234 a personal account: the answer, the notice, and no search', async () => {
    await connect(lone.accountId);
    await setLimit(lone.accountId, 0);
    app.models.use(searching);
    const reply = await ask(lone, '@Legal what is new?');
    expect(reply).toMatchObject({ status: 'complete', systemCode: 'PLATFORM_SEARCH_LIMIT_REACHED' });
    expect(reply.content).toContain('From what I know.');
    expect(reply.content).toContain('You have no web searches left this month');
    expect(reply.content).not.toContain('No web source was found');
    expect(app.search.tavily.queries).toEqual([]);
  });

  it('EC-309 in a team: the own part, then the total of the team, in the language of the question', async () => {
    await connect(team);
    await setLimit(team, 2);
    await setPart(sara, 1);
    app.models.use(searching);
    const first = await ask(sara, '@Legal what is new?');
    expect(app.search.tavily.queries).toEqual(['first']);
    expect(first.content).toContain('You have no web searches left this month');

    await setPart(sara, 0);
    await setPart(mona, 1);
    app.models.use(searching);
    const reply = await ask(mona, '@Legal ما الجديد في الأنظمة هذا الشهر؟');
    expect(reply.content).toContain('لم تتبقَّ لفريقك عمليات بحث في الويب');
    expect(app.search.tavily.queries).toEqual(['first', 'first']);
  });
});
