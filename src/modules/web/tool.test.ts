import type { ToolExecutionOptions } from 'ai';
import { describe, expect, it } from 'vitest';

import type { LookupOutcome, WebSearch } from './search';
import { WEB_EXTRACT_CHARS, webSearchTool } from './tool';

const clock = { now: () => new Date('2026-11-30T10:00:00Z') };
const longText = (n: number) => 'word '.repeat(Math.ceil(n / 5)).slice(0, n);

function fakeSearch(
  results: { title: string; url: string; snippet: string }[],
): WebSearch & { calls: number } {
  const search = {
    calls: 0,
    configured: true,
    lookup: async (): Promise<LookupOutcome> => {
      search.calls += 1;
      return { ok: true, provider: 'tavily', results };
    },
  };
  return search as unknown as WebSearch & { calls: number };
}

function run(tools: ReturnType<typeof webSearchTool>['tools'], query: string): Promise<string> {
  const execute = tools.web_search!.execute as (
    input: { query: string },
    o: ToolExecutionOptions<unknown>,
  ) => Promise<string>;
  return execute({ query }, {
    toolCallId: 't',
    messages: [],
    context: undefined,
  } as ToolExecutionOptions<unknown>);
}

const five = Array.from({ length: 5 }, (_, i) => ({
  title: `Result ${i + 1}`,
  url: `https://example.test/${i + 1}`,
  snippet: longText(600),
}));

describe('DEF-022 web results within the context budget (RULE-014, RULE-015)', () => {
  it('DEF-022 each result is a short extract, and the total stays within the budget', async () => {
    const made = webSearchTool({
      search: fakeSearch(five),
      clock,
      accountId: 'a',
      privateTexts: [],
      ownerText: 'q',
      budgetTokens: 500,
    });
    const out = await run(made.tools, 'saudi vat rate');
    const body = out.split('\n').filter((l) => l.startsWith('word'));
    expect(body.every((l) => l.length <= WEB_EXTRACT_CHARS)).toBe(true);
    expect(out.length).toBeLessThan(500 * 3.5 + 600); // budget + block framing
    // Lower-ranked results are the ones left out, and only the sent ones are cited.
    expect(made.log.sources.map((s) => s.n)).toEqual(made.log.sources.map((_, i) => i + 1));
    expect(made.log.sources[0]!.title).toBe('Result 1');
    expect(made.log.sources.length).toBeLessThan(5);
    for (const s of made.log.sources) expect(out).toContain(`[W${s.n}] ${s.title}`);
  });

  it('DEF-022 once the web budget is used, further lookups are refused without searching', async () => {
    const search = fakeSearch(five);
    const made = webSearchTool({
      search,
      clock,
      accountId: 'a',
      privateTexts: [],
      ownerText: 'q',
      budgetTokens: 400,
    });
    await run(made.tools, 'first query');
    const second = await run(made.tools, 'second query');
    expect(second).toMatch(/^LOOKUP_LIMIT: the space for web results/);
    expect(search.calls).toBe(1);
  });

  it('DEF-022 the lookup limit follows the budget (2 for small budgets) and never exceeds RULE-015', async () => {
    const search = fakeSearch([{ title: 'T', url: 'https://example.test/t', snippet: 'short' }]);
    const made = webSearchTool({
      search,
      clock,
      accountId: 'a',
      privateTexts: [],
      ownerText: 'q',
      maxLookups: 2,
    });
    await run(made.tools, 'one');
    await run(made.tools, 'two');
    expect(await run(made.tools, 'three')).toMatch(/LOOKUP_LIMIT: the limit of 2 lookups/);
    expect(search.calls).toBe(2);
    const wide = webSearchTool({
      search,
      clock,
      accountId: 'a',
      privateTexts: [],
      ownerText: 'q',
      maxLookups: 9,
    });
    for (const q of ['a1', 'a2', 'a3', 'a4', 'a5']) await run(wide.tools, q);
    expect(await run(wide.tools, 'a6')).toMatch(/limit of 5 lookups/);
  });
});
