import { describe, expect, it } from 'vitest';

import { fetchModels, modelsEndpoint, parseModels } from './models';

function fakeFetch(status: number, body: unknown, seen: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    seen.push(String(input));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe('US-010 API-021 model lists', () => {
  it('use each provider’s free model-list endpoint', () => {
    expect(modelsEndpoint({ provider: 'anthropic', apiKey: 'k' }).url).toBe(
      'https://api.anthropic.com/v1/models?limit=1000',
    );
    expect(modelsEndpoint({ provider: 'openai', apiKey: 'k' }).url).toBe('https://api.openai.com/v1/models');
    expect(modelsEndpoint({ provider: 'google', apiKey: 'k' }).url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
    );
    expect(modelsEndpoint({ provider: 'groq', apiKey: 'k' }).url).toBe(
      'https://api.groq.com/openai/v1/models',
    );
    expect(modelsEndpoint({ provider: 'openrouter', apiKey: 'k' }).url).toBe(
      'https://openrouter.ai/api/v1/models',
    );
    expect(
      modelsEndpoint({ provider: 'openai_compatible', apiKey: 'k', baseUrl: 'https://llm.example.test/v1/' })
        .url,
    ).toBe('https://llm.example.test/v1/models');
    expect(modelsEndpoint({ provider: 'openrouter', apiKey: 'k' }, 'http://127.0.0.1:1').url).toBe(
      'http://127.0.0.1:1/openrouter/api/v1/models',
    );
    expect(modelsEndpoint({ provider: 'anthropic', apiKey: 'k' }).headers).toMatchObject({
      'x-api-key': 'k',
    });
  });

  it('parse Anthropic/OpenAI-style lists, sorted by name, without duplicates', () => {
    expect(
      parseModels('anthropic', {
        data: [
          { id: 'b-model', display_name: 'B Model' },
          { id: 'a-model', display_name: 'A Model', max_input_tokens: 200000 },
          { id: 'a-model', display_name: 'A Model' },
          { display_name: 'no id' },
        ],
      }),
    ).toEqual([
      { id: 'a-model', name: 'A Model', contextWindow: 200000, supportsTools: null },
      { id: 'b-model', name: 'B Model', contextWindow: null, supportsTools: null },
    ]);
    expect(parseModels('groq', { data: [{ id: 'g1', context_window: 8192 }] })).toEqual([
      { id: 'g1', name: 'g1', contextWindow: 8192, supportsTools: null },
    ]);
  });

  it('parse Gemini lists (generateContent models only, "models/" prefix removed)', () => {
    expect(
      parseModels('google', {
        models: [
          {
            name: 'models/g-pro',
            displayName: 'G Pro',
            inputTokenLimit: 1000,
            supportedGenerationMethods: ['generateContent'],
          },
          { name: 'models/embed', supportedGenerationMethods: ['embedContent'] },
          { name: 'models/no-methods' },
          { displayName: 'nameless' },
        ],
      }),
    ).toEqual([
      { id: 'g-pro', name: 'G Pro', contextWindow: 1000, supportsTools: null },
      { id: 'no-methods', name: 'no-methods', contextWindow: null, supportsTools: null },
    ]);
  });

  it('parse OpenRouter lists with tool support', () => {
    expect(
      parseModels('openrouter', {
        data: [
          { id: 'x/tools', name: 'Tools', context_length: 4096, supported_parameters: ['tools'] },
          { id: 'x/plain', name: 'Plain', supported_parameters: [] },
          { id: 'x/unknown' },
          'junk',
        ],
      }),
    ).toEqual([
      { id: 'x/plain', name: 'Plain', contextWindow: null, supportsTools: false },
      { id: 'x/tools', name: 'Tools', contextWindow: 4096, supportsTools: true },
      { id: 'x/unknown', name: 'x/unknown', contextWindow: null, supportsTools: null },
    ]);
    expect(parseModels('openrouter', null)).toEqual([]);
  });

  it('fetchModels returns the list, or the same error codes as the key test', async () => {
    const seen: string[] = [];
    expect(
      await fetchModels(
        { provider: 'openai', apiKey: 'k' },
        { fetch: fakeFetch(200, { data: [{ id: 'm' }] }, seen) },
      ),
    ).toEqual({ ok: true, models: [{ id: 'm', name: 'm', contextWindow: null, supportsTools: null }] });
    expect(seen).toEqual(['https://api.openai.com/v1/models']);
    expect(
      await fetchModels(
        { provider: 'openai', apiKey: 'sk-secret-key' },
        { fetch: fakeFetch(401, { error: { message: 'bad key sk-secret-key' } }) },
      ),
    ).toEqual({ ok: false, errorCode: 'AI_KEY_REJECTED', providerMessage: 'bad key [redacted]' });
    expect(
      await fetchModels({ provider: 'openai', apiKey: 'k' }, { fetch: fakeFetch(429, {}) }),
    ).toMatchObject({
      errorCode: 'AI_RATE_LIMITED',
    });
    expect(
      await fetchModels({ provider: 'openai', apiKey: 'k' }, { fetch: fakeFetch(502, 'x') }),
    ).toMatchObject({
      errorCode: 'AI_TIMEOUT',
    });
    const broken = (async () => new Response('not json', { status: 200 })) as unknown as typeof fetch;
    expect(await fetchModels({ provider: 'openai', apiKey: 'k' }, { fetch: broken })).toEqual({
      ok: true,
      models: [],
    });
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect(await fetchModels({ provider: 'openai', apiKey: 'k' }, { fetch: down })).toEqual({
      ok: false,
      errorCode: 'AI_TIMEOUT',
      providerMessage: null,
    });
  });
});
