import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PUT as setMode } from '@/app/api/v1/account/agents/[agentId]/web-search/route';
import { GET as accountUsage } from '@/app/api/v1/account/search-usage/route';
import { GET as allUsage } from '@/app/api/v1/admin/search-usage/route';
import { POST as createTask } from '@/app/api/v1/scheduled-tasks/route';
import { GET as listMessages, POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { POST as createThread } from '@/app/api/v1/threads/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { createKeyring } from '@/lib/crypto/envelope';
import { sha256Hex } from '@/lib/crypto/hash';
import { storeSecret } from '@/lib/crypto/secrets';
import { messagesFor } from '@/lib/i18n/messages';
import { ProviderSearch, supportsProviderSearch } from '@/modules/ai';

import type { Script } from '../support/fake-models';
import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';
import { localAt, nextDay, tickAt } from './support/slice7';
import {
  invitationLink,
  setUpStaff,
  setUpOwner,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/**
 * CR-020 C8 (US-125, US-126; FR-145; RULE-131, RULE-015; EC-235; ADR-041; SEC-078): the web search of each agent, the searches
 * of the AI provider on the customer's key, and the usage of all accounts.
 */
type Body = Record<string, unknown>;
interface Person {
  userId: string;
  accountId: string;
  cookie: string;
}
interface Reply {
  authorType: string;
  content: string;
  systemCode: string | null;
  citations: { kind: string; title: string; url: string | null }[];
}

const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const MODELS = { anthropic: 'claude-sonnet-4-5', openai: 'gpt-5-mini', groq: 'openai/gpt-oss-120b' } as const;
const SOURCES = [
  { url: 'https://zatca.gov.sa/vat', title: 'VAT rules', citedText: 'The rate is 15%.' },
  { url: 'https://zatca.gov.sa/news', title: 'VAT news', citedText: 'No change this year.' },
];
const SEARCHED: Script = { searches: 2, sources: SOURCES, chunks: ['The rate is 15%.'] };
const REFUSED: Script = {
  status: 400,
  responseBody:
    '{"type":"error","error":{"type":"invalid_request_error","message":"Web search is not enabled"}}',
};

let app: TestApp;
let lone: Person;
let ali: Person;
let sara: Person;
let team: string;
let staffOwner: StaffPerson;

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
const agentOf = async (who: Person, slug: string) => {
  const [row] = await app.db.query<{ id: string }>(
    `select id from public.agent where account_id = $1 and slug = $2`,
    [who.accountId, slug],
  );
  return row!.id;
};
/** The one AI connection of the account, with one listed model. */
async function connect(who: Person, provider: keyof typeof MODELS, reported?: boolean): Promise<void> {
  await app.db.query(`delete from public.ai_connection where account_id = $1`, [who.accountId]);
  const secretId = await storeSecret(app.db, keyring, who.accountId, 'sk-valid-a9F2');
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', 'primary', $2, 'a9F2', $3, 'active', now()) returning id`,
    [who.accountId, provider, secretId],
  );
  await app.db.query(
    `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at) values ($1, $2, $3::jsonb, now())`,
    [row!.id, who.accountId, { items: [{ id: MODELS[provider], name: 'm', webSearch: reported }] }],
  );
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, $2, 2) on conflict do nothing`,
    [who.accountId, provider],
  );
}
async function choose(who: Person, slug: string, mode: string, status = 200): Promise<Body> {
  const agentId = await agentOf(who, slug);
  const res = await call(setMode, request(who, 'PUT', `/account/agents/${agentId}/web-search`, { mode }), {
    agentId,
  });
  const body = (await res.json()) as Body;
  expect(res.status, JSON.stringify(body)).toBe(status);
  if (status === 200) expect(contractErrors('AgentWebSearch', body)).toEqual([]);
  return body;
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
const usage = async (who: Person) =>
  (await (await call(accountUsage, request(who, 'GET', '/account/search-usage'))).json()) as Body;
/** A model that calls the platform's tool once and then answers. */
const platformSearch = (made: { messages: { role: string }[] }): Script =>
  made.messages.some((m) => m.role === 'tool')
    ? { chunks: ['From the platform [W1].'] }
    : { toolCalls: [{ toolName: 'web_search', input: { query: 'vat rate' } }] };

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  staffOwner = await setUpOwner(app);
  lone = await sessionOf(app.owner.userId, app.owner.accountId);
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await sessionOf(app.owner.userId, team);
  ali = await sessionOf(await seedMember(app.pg, team, 'ali@example.test'), team);
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  app.models.reset();
  app.search.tavily.reset();
  app.search.brave.reset();
  app.search.tavily.results = [
    { title: 'Tavily page', url: 'https://example.com/vat', snippet: 'VAT is 15%' },
  ];
  for (const table of [
    'ops.rate_limit_bucket',
    'ops.search_reservation',
    'public.account_search_usage',
    'public.account_place_usage',
  ])
    await app.db.query(`delete from ${table}`);
  await app.db.query(`update public.agent set web_search_mode = 'auto'`);
});

describe('API-211 the mode of an agent (US-125)', () => {
  it('TC-464 a new agent is on: the search of the AI provider when the model has one, otherwise of the platform', async () => {
    await connect(lone, 'anthropic');
    expect(await choose(lone, 'finance', 'auto')).toMatchObject({
      mode: 'auto',
      effective: 'provider',
      providerSupported: true,
    });
    await connect(lone, 'groq');
    expect(await choose(lone, 'finance', 'auto')).toMatchObject({
      effective: 'platform',
      providerSupported: false,
    });
    // What the provider itself says about a model counts more than its name.
    await connect(lone, 'anthropic', false);
    expect(await choose(lone, 'finance', 'auto')).toMatchObject({ effective: 'platform' });
  });

  it('TC-465 "provider" is refused for a model without it; a mode that stops fitting works like "on"', async () => {
    await connect(lone, 'groq');
    expect(await choose(lone, 'finance', 'provider', 422)).toMatchObject({
      code: 'WEB_SEARCH_MODE_UNSUPPORTED',
    });
    await connect(lone, 'openai');
    expect(await choose(lone, 'finance', 'provider')).toMatchObject({ effective: 'provider' });
    await connect(lone, 'groq');
    expect(await choose(lone, 'finance', 'provider')).toMatchObject({
      mode: 'provider',
      effective: 'platform',
    });
  });

  it('is changed by the owner and the admins only, is logged, and is a setting of one account', async () => {
    await choose(ali, 'finance', 'off', 403);
    await choose(sara, 'finance', 'sometimes', 400);
    expect(await choose(sara, 'finance', 'off')).toMatchObject({ mode: 'off', effective: 'off' });
    const [log] = await app.db.query<{ metadata: Body }>(
      `select metadata from public.activity_log where account_id = $1 order by created_at desc limit 1`,
      [team],
    );
    expect(log!.metadata).toMatchObject({ fields: 'agentWebSearch' });
    expect(await app.db.query(`select 1 from public.agent where web_search_mode = 'off'`)).toHaveLength(1);
  });
});

describe('one question (ADR-041 §2)', () => {
  it.each(['anthropic', 'openai'] as const)(
    'TC-464 %s searches on the key of the customer: cited, counted for information, no platform search',
    async (provider) => {
      await connect(lone, provider);
      app.models.use(SEARCHED);
      const reply = await ask(lone, '@Finance what is the VAT rate?');
      expect(app.models.calls).toHaveLength(1);
      expect(app.models.calls[0]).toMatchObject({ providerSearch: true, tools: ['web_search'] });
      expect(reply.content).toContain('The rate is 15%. [W1] [W2]');
      expect(reply.citations.filter((c) => c.kind === 'web').map((c) => c.url)).toEqual(
        SOURCES.map((s) => s.url),
      );
      expect(app.search.tavily.queries).toEqual([]);
      expect(await usage(lone)).toMatchObject({ platformUsed: 0, providerUsed: 2 });
    },
  );

  it('TC-464 a provider without its own search: the platform searches; "off": nobody does', async () => {
    await connect(lone, 'groq');
    app.models.use((_t, made) => platformSearch(made));
    const reply = await ask(lone, '@Finance what is the VAT rate?');
    expect(reply.citations).toMatchObject([{ url: 'https://example.com/vat' }]);
    expect(await usage(lone)).toMatchObject({ platformUsed: 1, providerUsed: 0 });

    await choose(lone, 'finance', 'off');
    app.models.reset();
    await ask(lone, '@Finance what is the VAT rate?');
    expect(app.models.calls[0]).toMatchObject({ tools: [], providerSearch: false });
    expect(app.search.tavily.queries).toHaveLength(1);
  });

  it('"platform": a model with its own search still gets the search of the platform', async () => {
    await connect(lone, 'anthropic');
    await choose(lone, 'finance', 'platform');
    app.models.use((_t, made) => platformSearch(made));
    await ask(lone, '@Finance what is the VAT rate?');
    expect(app.models.calls.every((c) => !c.providerSearch)).toBe(true);
    expect(app.search.tavily.queries).toEqual(['vat rate']);
  });

  it('EC-235 TC-465 the provider refuses its search: "on" uses the platform, "provider" answers without and says so', async () => {
    await connect(lone, 'anthropic');
    app.models.use((_t, made) => (made.providerSearch ? REFUSED : platformSearch(made)));
    const reply = await ask(lone, '@Finance what is the VAT rate?');
    expect(reply.content).toContain('From the platform [W1].');
    expect(app.search.tavily.queries).toEqual(['vat rate']);

    await choose(lone, 'finance', 'provider');
    app.models.use((_t, made) => (made.providerSearch ? REFUSED : { chunks: ['From what I know.'] }));
    app.models.calls.length = 0;
    const without = await ask(lone, '@Finance what is the VAT rate?');
    expect(app.models.calls.map((c) => c.tools)).toEqual([['web_search'], []]);
    expect(without.content).toContain('From what I know.');
    expect(without.content).toContain('Your AI provider refused its web search');
    const [conn] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where account_id = $1`,
      [lone.accountId],
    );
    expect(conn!.status).toBe('active');
  });

  it('a key that is really wrong is still found and marked, after one more try without the search', async () => {
    await connect(lone, 'openai');
    app.models.use({ status: 401 });
    expect(await ask(lone, '@Finance hello')).toMatchObject({ systemCode: 'AI_KEY_INVALID' });
    expect(app.models.calls).toHaveLength(2);
  });

  it('RULE-014 a search that failed at the provider is said, and is not counted', async () => {
    await connect(lone, 'anthropic');
    app.models.use({ searches: 1, searchFails: true, chunks: ['An answer.'] });
    expect((await ask(lone, '@Finance hello')).content).toContain('No web source was found');
    expect(await usage(lone)).toMatchObject({ providerUsed: 0 });
  });
});

describe('RULE-131 tracking uses the search of its agent', () => {
  const run = async (day: number, date: ReturnType<typeof nextDay>['date']) => {
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', day));
    const [last] = await app.db.query<{ status: string; error_code: string | null; new_items: number }>(
      `select status, error_code, new_items from public.task_run order by scheduled_for desc limit 1`,
    );
    return last!;
  };

  it('the provider searches and only new pages are reported; "off" skips the run', async () => {
    const { date } = nextDay(app);
    lone = await sessionOf(app.owner.userId, app.owner.accountId);
    await connect(lone, 'anthropic');
    app.models.use((_t, made) => (made.providerSearch ? SEARCHED : { chunks: ['- New rule [W1].'] }));
    const res = await call(
      createTask,
      request(lone, 'POST', '/scheduled-tasks', {
        agentId: await agentOf(lone, 'legal'),
        topic: 'VAT',
        frequency: 'daily',
        localTime: '08:00',
        channels: ['in_app'],
      }),
    );
    expect(res.status).toBe(201);
    expect(await run(1, date)).toEqual({ status: 'succeeded', error_code: null, new_items: 2 });
    const [note] = await app.db.query<{ body: string }>(
      `select body from public.notification where source_type = 'task_run' order by created_at desc limit 1`,
    );
    expect(note!.body).toContain('VAT rules — https://zatca.gov.sa/vat');
    expect(app.search.tavily.queries).toEqual([]);
    expect(await run(2, date)).toMatchObject({ status: 'succeeded', new_items: 0 });

    await app.db.query(`update public.agent set web_search_mode = 'off' where account_id = $1`, [
      lone.accountId,
    ]);
    app.models.calls.length = 0;
    expect(await run(3, date)).toMatchObject({ status: 'skipped', error_code: 'WEB_SEARCH_OFF' });
    expect(app.models.calls).toEqual([]);
  });
});

describe('API-209 the searches of all accounts (US-126, RULE-116)', () => {
  const read = async (person: StaffPerson, query = '', status = 200) => {
    const res = await call(
      allUsage,
      staffRequest('GET', `/admin/search-usage${query}`, { cookie: person.cookie }),
    );
    const body = (await res.json()) as Body & { items: Body[]; nextCursor: string | null };
    expect(res.status, JSON.stringify(body)).toBe(status);
    if (status === 200) expect(contractErrors('SearchUsagePage', body)).toEqual([]);
    return body;
  };

  it('highest share first, with totals, a filter, pages and earlier months; no text of a customer', async () => {
    staffOwner = await setUpOwner(app);
    const now = app.clock.now();
    const month = (back: number) =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 10);
    for (const [accountId, limit] of [
      [lone.accountId, 10],
      [team, 100],
    ] as const)
      await app.db.query(
        `insert into public.account_limit (account_id, platform_search_monthly_limit) values ($1, $2)
         on conflict (account_id) do update set platform_search_monthly_limit = excluded.platform_search_monthly_limit`,
        [accountId, limit],
      );
    const add = (accountId: string, start: string, platform: number, provider: number) =>
      app.db.query(
        `insert into public.account_search_usage (account_id, period_start, platform_used, provider_used) values ($1, $2, $3, $4)`,
        [accountId, start, platform, provider],
      );
    await add(lone.accountId, month(0), 10, 0);
    await add(team, month(0), 40, 7);
    await add(team, month(1), 5, 1);

    const all = await read(staffOwner);
    expect(all.totals).toEqual({ platformUsed: 50, providerUsed: 7, accountsAtLimit: 1 });
    expect(all.items.map((i) => [i.accountId, i.platformUsed, i.platformLimit, i.providerUsed])).toEqual([
      [lone.accountId, 10, 10, 0],
      [team, 40, 100, 7],
    ]);
    expect(all.items[1]).toMatchObject({ type: 'organization', name: 'Alpha Co' });
    const first = await read(staffOwner, '?limit=1');
    expect(first.items).toHaveLength(1);
    const second = await read(staffOwner, `?limit=1&cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect([second.items[0]!.accountId, second.nextCursor]).toEqual([team, null]);
    expect((await read(staffOwner, '?atLeastPercent=80')).items).toHaveLength(1);
    expect(await read(staffOwner, `?month=${month(1)}`)).toMatchObject({
      periodStart: month(1),
      totals: { platformUsed: 5, providerUsed: 1 },
    });
    await read(staffOwner, '?month=2026-12-24', 400);
  });

  it('RULE-115 needs the permission to see usage', async () => {
    const email = 'errors.only@example.test';
    const person = await setUpStaff(
      app,
      email,
      await invitationLink(app, email, ['errors.view'], 'operations'),
    );
    await read(person, '', 403);
  });
});

describe('the rules in one place', () => {
  it('RULE-015 what the provider searched counts for the 5 of a reply; unusable addresses are no source', () => {
    const search = new ProviderSearch(5, 'platform');
    search.called();
    search.called();
    expect(search.left).toBe(3);
    const source = (url: string) => ({ source: { sourceType: 'url', url, title: 'T' } });
    // OpenAI gives the place in the text and writes the link itself: no number is added.
    expect(search.cite('One fact.', [{ ...source('https://a.test/1'), startIndex: 9 }])).toBe('');
    expect(
      search.cite('Two.', [
        source('javascript:alert(1)'),
        source('https://a.test/1'),
        source('https://b.test'),
      ]),
    ).toBe(' [W1] [W2]');
    expect(search.sources.map((s) => [s.url, s.snippet])).toEqual([
      ['https://a.test/1', 'One fact.'],
      ['https://b.test', 'Two.'],
    ]);
  });

  it('knows which models search', () => {
    const can = (provider: 'anthropic' | 'openai' | 'google', id: string) =>
      supportsProviderSearch(provider, { id });
    expect(['claude-opus-5-6', 'claude-3-7-sonnet-latest'].every((id) => can('anthropic', id))).toBe(true);
    expect(can('anthropic', 'claude-3-haiku-20240307')).toBe(false);
    expect(['gpt-4o-mini', 'gpt-4.1', 'gpt-5-mini', 'gpt-6.3-astra'].every((id) => can('openai', id))).toBe(
      true,
    );
    expect(['gpt-4.1-nano', 'gpt-3.5-turbo', 'gpt-4o-audio-preview'].some((id) => can('openai', id))).toBe(
      false,
    );
    expect(can('google', 'gemini-3.5-flash')).toBe(false);
  });

  it('TC-485 the notice before the first use says it, in both languages (RULE-012)', () => {
    expect(messagesFor('en').aiSettings.noticeBody).toContain(
      "When provider search is used, your question may be sent to your AI provider's search service.",
    );
    expect(messagesFor('ar').aiSettings.noticeBody).toContain('خدمة البحث لدى مزوّد الذكاء الاصطناعي');
  });
});
