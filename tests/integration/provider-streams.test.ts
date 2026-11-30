import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { baseUrlFor, createLanguageModel, ModelGateway } from '@/modules/ai';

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
