import { tool } from 'ai';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { baseUrlFor, createLanguageModel, ModelGateway, ProviderSearch } from '@/modules/ai';

import { createFakeFetch, type UpstreamCall } from '../support/fake-upstream';
import { createTestApp, type TestApp } from './support/app';

/**
 * The real AI SDK provider adapters (ADR-010) against recorded-format fake provider streams (no network):
 * Anthropic Messages and OpenAI-style Chat Completions, as used by the e2e suite.
 */

let app: TestApp;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const calls: UpstreamCall[] = [];
const ORIGIN = 'http://fake.upstream';

function gateway(): ModelGateway {
  return new ModelGateway({
    db: app.db,
    keyring,
    clock: app.clock,
    fetch: createFakeFetch(calls),
    upstreamOrigin: ORIGIN,
    modelFactory: createLanguageModel,
    sleep: async () => undefined,
  });
}

async function connect(provider: string, apiKey: string, baseUrl: string | null = null): Promise<void> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, apiKey);
  await app.db.query(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, base_url, status, tested_at)
     values ($1, 'chat', 'primary', $2, 'a9F2', $3, $4, 'active', now())`,
    [app.owner.accountId, provider, secretId, baseUrl],
  );
}

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  calls.length = 0;
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from ops.model_list_cache`);
});

const ask = (content: string) =>
  gateway().stream({
    accountId: app.owner.accountId,
    agentId: null,
    jobKind: 'test',
    preferred: null,
    system: 'test',
    messages: [{ role: 'user', content }],
  });

describe('provider streams through the AI SDK adapters', () => {
  it.each([
    ['anthropic', null, '/anthropic/v1/messages'],
    ['openai', null, '/openai/v1/chat/completions'],
    ['groq', null, '/groq/openai/v1/chat/completions'],
    ['openrouter', null, '/openrouter/api/v1/chat/completions'],
    ['openai_compatible', 'https://compat.test/v1', '/v1/chat/completions'],
  ])('US-013 %s streams a complete reply with usage', async (provider, baseUrl, path) => {
    await connect(provider, 'sk-valid-stream', baseUrl);
    const result = await ask('@BA hello there');
    // DEF-019: the default is a tool-capable chat model: OpenRouter reports tools for fast-model-1; the other
    // lists say nothing about tools, so the model with the largest context window is used.
    const model = provider === 'openrouter' ? 'fast-model-1' : 'smart-model-2';
    expect(result).toMatchObject({
      status: 'complete',
      modelId: model,
      tokensIn: 120,
      tokensOut: 30,
    });
    expect(result.text).toBe(`Answer from ${model}: hello there. Done.`);
    expect(calls.some((c) => c.method === 'POST' && new URL(c.url).pathname === path)).toBe(true);
  });

  it.each(['groq', 'openrouter'])(
    'DEF-047 %s: a model that thinks answers after a tool call',
    async (provider) => {
      await connect(provider, 'sk-valid-stream');
      const result = await gateway().stream({
        accountId: app.owner.accountId,
        agentId: null,
        jobKind: 'test',
        preferred: null,
        system: 'test',
        messages: [{ role: 'user', content: 'rules [[web]]' }],
        tools: {
          web_search: tool({
            inputSchema: z.object({ query: z.string() }),
            execute: async () => 'a page',
          }),
        },
        maxSteps: 3,
      });
      expect(result).toMatchObject({ status: 'complete', attempts: 1 });
      expect(result.text).toContain('Banks must notify SAMA');
    },
  );

  it('DEF-006 OpenRouter usage.cost in the last stream chunk is metered when the owner has no price', async () => {
    await app.db.query(`delete from public.ai_usage`);
    await app.db.query(`delete from ops.model_price`);
    await connect('openrouter', 'sk-valid-stream');
    expect((await ask('hello [[cost]]')).status).toBe('complete');
    // A provider without a reported cost (Groq here) stays 0 without a price.
    await app.db.query(`delete from public.ai_connection`);
    await connect('groq', 'sk-valid-stream');
    expect((await ask('hello [[cost]]')).status).toBe('complete');
    const rows = await app.db.query<{ cost_micros_usd: string | number; tokens_in: number }>(
      `select cost_micros_usd, tokens_in from public.ai_usage order by cost_micros_usd desc`,
    );
    expect(rows.map((r) => [Number(r.cost_micros_usd), r.tokens_in])).toEqual([
      [345, 120],
      [0, 120],
    ]);
  });

  it.each(['anthropic', 'openai'])(
    'US-004 EC-017 %s: a dropped stream keeps the text as incomplete',
    async (provider) => {
      await connect(provider, 'sk-valid-stream');
      const result = await ask(`please [[cut]] ${provider}`);
      expect(result).toMatchObject({ status: 'incomplete', code: 'AI_REPLY_INCOMPLETE' });
      expect(result.text).toBe(`Answer from smart-model-2: please  ${provider}`); // DEF-019 default
      const again = await ask(`please [[cut]] ${provider}`);
      expect(again.status).toBe('complete');
    },
  );

  it.each(['anthropic', 'openai'])('US-004 EC-014 %s: 401 marks the key invalid', async (provider) => {
    await connect(provider, 'sk-valid-stream');
    await app.db.query(
      `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at)
       select id, account_id, '{"items":[{"id":"m"}]}'::jsonb, now() from public.ai_connection`,
    );
    await app.db.query(`delete from secure.secret`).catch(() => undefined);
    const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-revoked-stream');
    await app.db.query(`update public.ai_connection set secret_id = $1`, [secretId]);
    const result = await ask('hi');
    expect(result).toMatchObject({ status: 'failed', code: 'AI_KEY_INVALID', attempts: 1 });
  });

  it('base URLs per provider, and the e2e origin rewrite', () => {
    expect(baseUrlFor({ provider: 'google', baseUrl: null })).toBe(
      'https://generativelanguage.googleapis.com/v1beta',
    );
    expect(baseUrlFor({ provider: 'google', baseUrl: null }, ORIGIN)).toBe(`${ORIGIN}/google/v1beta`);
    expect(baseUrlFor({ provider: 'openai_compatible', baseUrl: 'https://x.test/v1/' })).toBe(
      'https://x.test/v1',
    );
    expect(() => baseUrlFor({ provider: 'openai_compatible', baseUrl: null })).toThrow();
    const model = createLanguageModel(
      { provider: 'google', apiKey: 'k', baseUrl: null, modelId: 'gemini-x' },
      { fetch: createFakeFetch() },
    );
    expect(typeof model === 'object' && model.modelId).toBe('gemini-x');
  });
});

/** ADR-041 §2: the search tools of the providers, in the documented format of their event streams. */
describe('RULE-131 the web search of the provider', () => {
  const PAGE = { url: 'https://zatca.gov.sa/vat', title: 'VAT rules' };
  const anthropicEvents = (stopReason: string) => [
    {
      type: 'message_start',
      message: {
        id: 'm1',
        model: 'claude-sonnet-4-5',
        role: 'assistant',
        usage: { input_tokens: 10, output_tokens: 1 },
      },
    },
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} },
    },
    {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'input_json_delta', partial_json: '{"query":"vat rate"}' },
    },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'content_block_start',
      index: 1,
      content_block: {
        type: 'web_search_tool_result',
        tool_use_id: 's1',
        content: [
          { type: 'web_search_result', ...PAGE, encrypted_content: 'x', page_age: null },
          { type: 'web_search_result', url: 'https://b.test', title: 'Not cited', encrypted_content: 'x' },
        ],
      },
    },
    { type: 'content_block_stop', index: 1 },
    { type: 'content_block_start', index: 2, content_block: { type: 'text', text: '', citations: [] } },
    { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: 'The rate is 15%' } },
    {
      type: 'content_block_delta',
      index: 2,
      delta: {
        type: 'citations_delta',
        citation: {
          type: 'web_search_result_location',
          ...PAGE,
          cited_text: 'VAT is 15 percent.',
          encrypted_index: 'x',
        },
      },
    },
    { type: 'content_block_stop', index: 2 },
    { type: 'content_block_start', index: 3, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 3, delta: { type: 'text_delta', text: '.' } },
    { type: 'content_block_stop', index: 3 },
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 9 },
    },
    { type: 'message_stop' },
  ];
  const answer = 'The rate is 15% ([VAT rules](https://zatca.gov.sa/vat)).';
  const message = {
    type: 'message',
    id: 'msg1',
    role: 'assistant',
    status: 'completed',
    content: [{ type: 'output_text', text: answer, annotations: [] }],
  };
  const openaiEvents = [
    { type: 'response.created', response: { id: 'r1', created_at: 1, model: 'gpt-5-mini' } },
    {
      type: 'response.output_item.added',
      output_index: 0,
      item: { type: 'web_search_call', id: 'ws1', status: 'in_progress' },
    },
    {
      type: 'response.output_item.done',
      output_index: 0,
      item: {
        type: 'web_search_call',
        id: 'ws1',
        status: 'completed',
        action: { type: 'search', query: 'vat rate' },
      },
    },
    {
      type: 'response.output_item.done',
      output_index: 1,
      item: {
        type: 'web_search_call',
        id: 'ws2',
        status: 'completed',
        action: { type: 'open_page', url: PAGE.url },
      },
    },
    { type: 'response.output_item.added', output_index: 2, item: { type: 'message', id: 'msg1' } },
    { type: 'response.output_text.delta', item_id: 'msg1', output_index: 2, content_index: 0, delta: answer },
    {
      type: 'response.output_text.annotation.added',
      item_id: 'msg1',
      output_index: 2,
      content_index: 0,
      annotation_index: 0,
      annotation: { type: 'url_citation', start_index: 16, end_index: 54, ...PAGE },
    },
    { type: 'response.output_item.done', output_index: 2, item: message },
    {
      type: 'response.completed',
      response: { id: 'r1', usage: { input_tokens: 10, output_tokens: 9 }, incomplete_details: null },
    },
  ];

  /** Every call gets these events; the request bodies are kept. */
  async function search(provider: 'anthropic' | 'openai', model: string, events: { type: string }[]) {
    await connect(provider, 'sk-valid-stream');
    await app.db.query(
      `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at)
       select id, account_id, $1::jsonb, now() from public.ai_connection`,
      [{ items: [{ id: model, name: model }] }],
    );
    const bodies: { path: string; body: Record<string, unknown> }[] = [];
    const providerSearch = new ProviderSearch(5, 'platform');
    const result = await new ModelGateway({
      db: app.db,
      keyring,
      clock: app.clock,
      sleep: async () => undefined,
      limits: { maxRetries: 0 },
      fetch: async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        bodies.push({ path: url.pathname, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
        const text = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
        return new Response(text, { headers: { 'content-type': 'text/event-stream' } });
      },
    }).stream({
      accountId: app.owner.accountId,
      agentId: null,
      jobKind: 'test',
      preferred: null,
      system: 'test',
      messages: [{ role: 'user', content: 'vat?' }],
      providerSearch,
    });
    return { result, providerSearch, bodies };
  }

  it('Anthropic: the tool with its limit, the cited page only, and its number in the text', async () => {
    const { result, providerSearch, bodies } = await search(
      'anthropic',
      'claude-sonnet-4-5',
      anthropicEvents('end_turn'),
    );
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.body.tools).toEqual([
      expect.objectContaining({ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }),
    ]);
    expect(result).toMatchObject({ status: 'complete', text: 'The rate is 15% [W1].' });
    expect(providerSearch.sources).toEqual([{ ...PAGE, snippet: 'VAT is 15 percent.' }]);
    expect([providerSearch.calls, providerSearch.searches]).toEqual([1, 1]);
  });

  it('Anthropic: a search that was stopped before the answer was done is not a complete answer', async () => {
    const { result } = await search('anthropic', 'claude-sonnet-4-5', anthropicEvents('pause_turn'));
    expect(result).toMatchObject({ status: 'incomplete', code: 'AI_REPLY_INCOMPLETE' });
  });

  it('OpenAI: the Responses API with its limit, nothing stored there, opened pages are no searches', async () => {
    const { result, providerSearch, bodies } = await search('openai', 'gpt-5-mini', openaiEvents);
    expect(bodies[0]).toMatchObject({
      path: '/v1/responses',
      body: { store: false, max_tool_calls: 5, tools: [{ type: 'web_search' }] },
    });
    expect(result).toMatchObject({ status: 'complete', text: answer });
    expect(providerSearch.sources).toEqual([{ ...PAGE, snippet: 'The rate is 15%' }]);
    expect(providerSearch.searches).toBe(1);
  });
});
