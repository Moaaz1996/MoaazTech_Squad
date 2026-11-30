import { describe, expect, it } from 'vitest';

import { createFakeFetch, type UpstreamCall } from '../../../tests/support/fake-upstream';
import { classifyFailure, endpointFor, providerMessage, testApiKey } from './provider-test';
import { authUrl, challengeFor, createVerifier, exchangeCode } from './openrouter';

function respond(status: number, body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
}

describe('key test before saving (RULE-051)', () => {
  it('calls a free endpoint per provider with the right auth header', () => {
    expect(endpointFor({ provider: 'anthropic', apiKey: 'k' })).toEqual({
      url: 'https://api.anthropic.com/v1/models',
      headers: { 'x-api-key': 'k', 'anthropic-version': '2023-06-01' },
    });
    expect(endpointFor({ provider: 'openai', apiKey: 'k' }).headers).toEqual({ authorization: 'Bearer k' });
    expect(endpointFor({ provider: 'google', apiKey: 'k' }).headers).toEqual({ 'x-goog-api-key': 'k' });
    expect(endpointFor({ provider: 'groq', apiKey: 'k' }).url).toBe('https://api.groq.com/openai/v1/models');
    expect(endpointFor({ provider: 'openrouter', apiKey: 'k' }).url).toBe('https://openrouter.ai/api/v1/key');
    expect(
      endpointFor({ provider: 'openai_compatible', apiKey: 'k', baseUrl: 'https://x.test/v1/' }).url,
    ).toBe('https://x.test/v1/models');
    expect(() => endpointFor({ provider: 'openai_compatible', apiKey: 'k' })).toThrow();
    expect(endpointFor({ provider: 'openai', apiKey: 'k' }, 'http://127.0.0.1:9').url).toBe(
      'http://127.0.0.1:9/openai/v1/models',
    );
  });

  it.each([
    ['sk-valid-1', { ok: true }],
    ['sk-revoked-1', { ok: false, errorCode: 'AI_KEY_REJECTED' }],
    ['sk-nocredit-1', { ok: false, errorCode: 'AI_OUT_OF_CREDIT' }],
    ['sk-busy-1', { ok: false, errorCode: 'AI_RATE_LIMITED' }],
    ['sk-down-1', { ok: false, errorCode: 'AI_TIMEOUT' }],
  ])('%s → %o', async (apiKey, expected) => {
    const calls: UpstreamCall[] = [];
    const result = await testApiKey({ provider: 'openai', apiKey }, { fetch: createFakeFetch(calls) });
    expect(result).toMatchObject(expected);
    expect(calls).toHaveLength(1);
  });

  it('maps other provider statuses', async () => {
    const t = (status: number, body: unknown) =>
      testApiKey({ provider: 'google', apiKey: 'key-123456' }, { fetch: respond(status, body) });
    await expect(t(402, {})).resolves.toMatchObject({ errorCode: 'AI_OUT_OF_CREDIT' });
    await expect(
      t(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }),
    ).resolves.toMatchObject({ errorCode: 'AI_KEY_REJECTED' });
    await expect(t(404, {})).resolves.toMatchObject({ errorCode: 'AI_KEY_REJECTED' });
    await expect(t(500, {})).resolves.toMatchObject({ errorCode: 'AI_TIMEOUT' });
    const notJson = (async () => new Response('<html>', { status: 503 })) as typeof fetch;
    await expect(testApiKey({ provider: 'openai', apiKey: 'k' }, { fetch: notJson })).resolves.toEqual({
      ok: false,
      errorCode: 'AI_TIMEOUT',
      providerMessage: null,
    });
  });

  it('detects OpenRouter keys with no credit left', async () => {
    const result = await testApiKey(
      { provider: 'openrouter', apiKey: 'sk-nocredit-or' },
      { fetch: createFakeFetch() },
    );
    expect(result).toMatchObject({ ok: false, errorCode: 'AI_OUT_OF_CREDIT' });
    await expect(
      testApiKey({ provider: 'openrouter', apiKey: 'sk-valid-or' }, { fetch: createFakeFetch() }),
    ).resolves.toEqual({ ok: true });
  });

  it('RULE-050 provider messages are truncated and never contain the key', () => {
    expect(providerMessage({ error: { message: 'bad key sk-123456 here' } }, 'sk-123456')).toBe(
      'bad key [redacted] here',
    );
    expect(providerMessage({ error: 'plain' }, 'k')).toBe('plain');
    expect(providerMessage({ message: 'top-level' }, 'k')).toBe('top-level');
    expect(providerMessage({ error: { message: 'x'.repeat(400) } }, 'k')).toHaveLength(300);
    expect(providerMessage(null, 'k')).toBeNull();
    expect(providerMessage({ other: 1 }, 'k')).toBeNull();
  });
});

describe('OpenRouter PKCE (US-003)', () => {
  it('RFC 7636 appendix B test vector', () => {
    expect(challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('verifiers are 43–128 url-safe characters and the auth URL carries S256', () => {
    const v = createVerifier();
    expect(v).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    const url = new URL(authUrl('https://msq.test/cb?state=s', 'chal'));
    expect(url.searchParams.get('callback_url')).toBe('https://msq.test/cb?state=s');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('exchanges a code for a key and fails safely otherwise', async () => {
    await expect(exchangeCode('good-code', 'v', { fetch: createFakeFetch() })).resolves.toEqual({
      ok: true,
      key: 'sk-valid-openrouter-key-9Zq1',
    });
    await expect(exchangeCode('bad', 'v', { fetch: createFakeFetch() })).resolves.toEqual({ ok: false });
    await expect(exchangeCode('c', 'v', { fetch: respond(200, { key: 1 }) })).resolves.toEqual({ ok: false });
    const failing = (async () => {
      throw new Error('net');
    }) as typeof fetch;
    await expect(exchangeCode('c', 'v', { fetch: failing })).resolves.toEqual({ ok: false });
    const calls: UpstreamCall[] = [];
    await exchangeCode('good-code', 'v', {
      fetch: createFakeFetch(calls),
      upstreamOrigin: 'http://127.0.0.1:9',
    });
    expect(calls[0]?.url).toBe('http://127.0.0.1:9/openrouter/api/v1/auth/keys');
  });

  it('DEF-021 a Groq rate limit that links the billing page is AI_RATE_LIMITED, never AI_OUT_OF_CREDIT', () => {
    const body = {
      error: {
        message:
          'Rate limit reached for model `x` on requests per day (RPD): Limit 1000, Used 1000, Requested 1. Please try again in 1m26.4s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing',
        type: 'requests',
        code: 'rate_limit_exceeded',
      },
    };
    expect(classifyFailure(429, body)).toBe('AI_RATE_LIMITED');
    expect(classifyFailure(429, { error: { code: 'insufficient_quota' } })).toBe('AI_OUT_OF_CREDIT');
    expect(classifyFailure(503, {})).toBe('AI_TIMEOUT');
  });
});
