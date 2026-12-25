import { describe, expect, it } from 'vitest';

import type { Db } from '@/lib/db/types';
import { fixedClock } from '@/lib/time/clock';

import { BraveSearch, TavilySearch, WebSearch, searchProvidersFromEnv, type SearchProvider } from './search';
import { MAX_LOOKUPS_PER_REPLY, webSearchTool } from './tool';

const db: Db & { counts: unknown[][] } = {
  counts: [],
  async query(text, params = []) {
    if (text.includes('reserve_platform_search')) return [{ reservation_id: 'r1', refused: null }] as never[];
    if (text.includes('web_search_usage')) db.counts.push([...params]);
    return [];
  },
  async transaction(fn) {
    return fn(db);
  },
};
const clock = fixedClock('2026-11-21T09:00:00Z');

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('ADR-009 search adapters', () => {
  it('US-020 Tavily sends only the query with the key in a header and maps results', async () => {
    const { f, calls } = fakeFetch(() =>
      Response.json({
        results: [
          { title: 'Circular', url: 'https://www.sama.gov.sa/c1', content: '  text  ' },
          { title: '', url: 'https://example.org/x', content: 'y' },
          { title: 'bad', url: 'javascript:alert(1)', content: 'z' },
        ],
      }),
    );
    const results = await new TavilySearch({ apiKey: 'tvly-test', fetch: f }).search(
      'SAMA rules',
      AbortSignal.timeout(1000),
    );
    expect(results).toEqual([
      { title: 'Circular', url: 'https://www.sama.gov.sa/c1', snippet: 'text' },
      { title: 'example.org', url: 'https://example.org/x', snippet: 'y' },
    ]);
    expect(calls[0]?.url).toBe('https://api.tavily.com/search');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      query: 'SAMA rules',
      search_depth: 'basic',
      max_results: 5,
      include_answer: false,
    });
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer tvly-test');
  });

  it('US-020 Brave maps web results and strips markup', async () => {
    const { f, calls } = fakeFetch(() =>
      Response.json({
        web: { results: [{ title: 'T', url: 'https://a.example/', description: '<b>bold</b> fact' }] },
      }),
    );
    const results = await new BraveSearch({
      apiKey: 'brv',
      fetch: f,
      upstreamOrigin: 'http://127.0.0.1:1',
    }).search('q', AbortSignal.timeout(1000));
    expect(results).toEqual([{ title: 'T', url: 'https://a.example/', snippet: 'bold fact' }]);
    expect(calls[0]?.url).toBe('http://127.0.0.1:1/brave/res/v1/web/search?q=q&count=5');
  });

  it('adapters throw on HTTP errors and malformed answers', async () => {
    const down = fakeFetch(() => new Response('', { status: 432 })).f;
    const weird = fakeFetch(() => Response.json({ results: 'x' })).f;
    await expect(
      new TavilySearch({ apiKey: 'k', fetch: down }).search('q', AbortSignal.timeout(500)),
    ).rejects.toThrow('TAVILY_432');
    await expect(
      new TavilySearch({ apiKey: 'k', fetch: weird }).search('q', AbortSignal.timeout(500)),
    ).rejects.toThrow('TAVILY_MALFORMED');
    await expect(
      new BraveSearch({ apiKey: 'k', fetch: down }).search('q', AbortSignal.timeout(500)),
    ).rejects.toThrow('BRAVE_432');
  });

  it('providers come from configuration in ADR-009 order', () => {
    const http = { fetch: fakeFetch(() => new Response()).f };
    expect(searchProvidersFromEnv({}, http)).toEqual([]);
    expect(
      searchProvidersFromEnv({ TAVILY_API_KEY: 'a', BRAVE_SEARCH_API_KEY: 'b' }, http).map((p) => p.name),
    ).toEqual(['tavily', 'brave']);
  });
});

const provider = (name: 'tavily' | 'brave', behaviour: () => Promise<unknown>): SearchProvider => ({
  name,
  search: async () => (await behaviour()) as never,
});

describe('RULE-015 lookups with fallback and a time limit', () => {
  it('US-020 falls back to Brave when Tavily fails, and counts both', async () => {
    db.counts.length = 0;
    const web = new WebSearch({
      db,
      clock,
      providers: [
        provider('tavily', () => Promise.reject(new Error('quota'))),
        provider('brave', () => Promise.resolve([{ title: 't', url: 'https://x.example', snippet: 's' }])),
      ],
    });
    const out = await web.lookup('acc', 'q');
    expect(out).toEqual({
      ok: true,
      provider: 'brave',
      results: [{ title: 't', url: 'https://x.example', snippet: 's' }],
    });
    expect(db.counts.map((p) => [p[2], p[3]])).toEqual([
      ['tavily', 1],
      ['brave', 0],
    ]);
  });

  it('US-020 TC-066 a lookup that exceeds the limit stops and counts as failed', async () => {
    const web = new WebSearch({
      db,
      clock,
      timeoutMs: 50,
      providers: [provider('tavily', () => new Promise((r) => setTimeout(r, 5_000)))],
    });
    const started = performance.now();
    expect(await web.lookup('acc', 'q')).toEqual({ ok: false, reason: 'timeout' });
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(new WebSearch({ db, clock, providers: [] }).timeoutMs).toBe(20_000);
    expect(await new WebSearch({ db, clock, providers: [] }).lookup('a', 'q')).toEqual({
      ok: false,
      reason: 'not_configured',
    });
  });

  it('US-020 TC-066 one reply performs at most 5 lookups', async () => {
    let performed = 0;
    const web = new WebSearch({
      db,
      clock,
      providers: [
        provider('tavily', async () => {
          performed += 1;
          return [{ title: `r${performed}`, url: `https://r${performed}.example`, snippet: '' }];
        }),
      ],
    });
    const { tools, log } = webSearchTool({
      search: web,
      clock,
      accountId: 'a',
      privateTexts: [],
      ownerText: '',
    });
    const run = (query: string) =>
      (
        tools.web_search as unknown as { execute: (i: { query: string }, o: object) => Promise<string> }
      ).execute({ query }, { abortSignal: undefined, toolCallId: 'x', messages: [] });
    const answers: string[] = [];
    for (let i = 0; i < 7; i++) answers.push(await run(`query ${i}`));
    expect(performed).toBe(MAX_LOOKUPS_PER_REPLY);
    expect(answers[5]).toContain('LOOKUP_LIMIT');
    expect(answers[0]).toContain('[W1]');
    expect(log.sources.map((s) => s.n)).toEqual([1, 2, 3, 4, 5]);
    const fresh = webSearchTool({ search: web, clock, accountId: 'a', privateTexts: [], ownerText: '' });
    const rejected = await (
      fresh.tools.web_search as unknown as { execute: (i: { query: string }, o: object) => Promise<string> }
    ).execute({ query: 'x'.repeat(250) }, { toolCallId: 'y', messages: [] });
    expect(rejected).toContain('QUERY_REJECTED');
    expect(fresh.log.attempted).toBe(0);
  });
});
