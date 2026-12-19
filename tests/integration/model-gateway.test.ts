import { APICallError, StreamProviderError } from 'ai';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { classifyError, estimateTokens, ModelGateway, type GatewayRequest } from '@/modules/ai';

import { FakeModels } from '../support/fake-models';
import { createFakeFetch, type UpstreamCall } from '../support/fake-upstream';
import { createTestApp, type TestApp } from './support/app';

/** ModelGateway (ADR-010, RULE-052) edge cases not covered through the chat API: US-004, TC-012..TC-016. */

let app: TestApp;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const models = new FakeModels();
const upstream: UpstreamCall[] = [];

function gateway(limits: Record<string, number> = {}): ModelGateway {
  return new ModelGateway({
    db: app.db,
    keyring,
    clock: app.clock,
    fetch: createFakeFetch(upstream),
    modelFactory: models.factory,
    sleep: async (ms) => app.clock.advance(ms),
    limits,
  });
}

async function connection(
  apiKey: string,
  role: 'primary' | 'backup' = 'primary',
  status = 'active',
): Promise<string> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, apiKey);
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', $2, 'openai', 'a9F2', $3, $4, now()) returning id`,
    [app.owner.accountId, role, secretId, status],
  );
  return row!.id;
}

function request(overrides: Partial<GatewayRequest> = {}): GatewayRequest {
  return {
    accountId: app.owner.accountId,
    agentId: null,
    jobKind: 'test',
    preferred: null,
    system: 'You are a test.',
    messages: [{ role: 'user', content: 'hello' }],
    ...overrides,
  };
}

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  models.reset();
  upstream.length = 0;
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from public.ai_usage`);
  await app.db.query(`delete from ops.model_list_cache`);
});

describe('ModelGateway', () => {
  it('US-004 NO_AI_CONNECTION without a chat connection, no call', async () => {
    const result = await gateway().stream(request());
    expect(result).toMatchObject({ status: 'failed', code: 'NO_AI_CONNECTION', attempts: 0 });
    expect(models.calls).toHaveLength(0);
  });

  it('US-010 DEF-019 the default model comes from the provider list (fetched once, then cached)', async () => {
    await connection('sk-valid-gw');
    const first = await gateway().stream(request());
    // Neither listed model is known to support tools: the larger context window wins, not the first name.
    expect(first).toMatchObject({
      status: 'complete',
      modelId: 'smart-model-2',
      text: 'Reply from smart-model-2.',
    });
    await gateway().stream(request());
    expect(upstream.filter((c) => c.url.includes('/models'))).toHaveLength(1);
  });

  it('US-004 TC-012 a key rejected while listing models marks the connection invalid', async () => {
    const id = await connection('sk-revoked-gw');
    const result = await gateway().stream(request());
    expect(result).toMatchObject({ status: 'failed', code: 'AI_KEY_INVALID' });
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [id],
    );
    expect(row!.status).toBe('invalid');
    expect(models.calls).toHaveLength(0);
  });

  it('US-004 TC-013 a connection already out of credit is skipped; the backup answers', async () => {
    await connection('sk-valid-a', 'primary', 'out_of_credit');
    await connection('sk-valid-b', 'backup');
    const result = await gateway().stream(request());
    expect(result).toMatchObject({ status: 'complete', usedBackup: true, attempts: 1 });
  });

  it('US-004 TC-016 both connections failing reports the first failure', async () => {
    await connection('sk-valid-a');
    await connection('sk-valid-b', 'backup');
    models.use({ status: 402 });
    const result = await gateway().stream(request());
    expect(result).toMatchObject({ status: 'failed', code: 'AI_OUT_OF_CREDIT', attempts: 2 });
  });

  it('US-004 RULE-052 a provider error object inside the stream is classified from its payload', async () => {
    // AI SDK 7 wraps such objects in StreamProviderError; the billing code in the payload must still count.
    const id = await connection('sk-valid-a');
    models.use({
      streamError: { error: { code: 'insufficient_quota', message: 'You exceeded your current quota.' } },
    });
    const result = await gateway().stream(request());
    expect(result).toMatchObject({ status: 'failed', code: 'AI_OUT_OF_CREDIT', attempts: 1 });
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [id],
    );
    expect(row?.status).toBe('out_of_credit');
  });

  it('US-004 TC-015 EC-017 a stream that stalls part-way times out and keeps the text (incomplete)', async () => {
    await connection('sk-valid-gw');
    models.use({ chunks: ['one ', 'two ', 'three'], stallAfter: 2 });
    const deltas: string[] = [];
    const result = await gateway({ idleTimeoutMs: 60 }).stream(
      request({ onDelta: (d) => void deltas.push(d) }),
    );
    expect(result).toMatchObject({
      status: 'incomplete',
      text: 'one two ',
      code: 'AI_REPLY_INCOMPLETE',
      attempts: 1,
    });
    expect(deltas).toEqual(['one ', 'two ']);
    const [usage] = await app.db.query<{ tokens_out: number }>(`select tokens_out from public.ai_usage`);
    expect(usage!.tokens_out).toBe(estimateTokens('one two '));
  });

  it('US-004 EC-016 a stall before any text is retried like a timeout', async () => {
    await connection('sk-valid-gw');
    models.sequence([{ chunks: ['x'], stallAfter: 0 }, { chunks: ['ok'] }]);
    const result = await gateway({ idleTimeoutMs: 40 }).stream(request());
    expect(result).toMatchObject({ status: 'complete', text: 'ok', attempts: 2 });
  });

  it('US-013 Stop ends the stream and keeps the text so far', async () => {
    await connection('sk-valid-gw');
    models.use({ chunks: Array.from({ length: 30 }, () => 'w '), delayMs: 10 });
    const controller = new AbortController();
    const result = await gateway().stream(
      request({
        signal: controller.signal,
        onDelta: () => {
          if (!controller.signal.aborted) setTimeout(() => controller.abort(), 30);
        },
      }),
    );
    expect(result.status).toBe('stopped');
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.text.length).toBeLessThan(60);
  });

  it('RULE-052 error classes', () => {
    const api = (statusCode: number | undefined, responseBody = '', headers?: Record<string, string>) =>
      new APICallError({
        message: 'x',
        url: 'u',
        requestBodyValues: {},
        statusCode,
        responseBody,
        responseHeaders: headers,
      });
    expect(classifyError(api(401)).failure).toBe('key_invalid');
    expect(classifyError(api(403)).failure).toBe('key_invalid');
    expect(classifyError(api(402)).failure).toBe('no_credit');
    expect(classifyError(api(429, 'insufficient_quota')).failure).toBe('no_credit');
    expect(classifyError(api(429, '', { 'retry-after': '7' }))).toEqual({
      failure: 'rate_limited', // DEF-021: a rate limit, never "out of credit"
      retryAfterMs: 7000,
    });
    expect(classifyError(api(413)).failure).toBe('too_large'); // DEF-020
    expect(classifyError(api(503)).failure).toBe('retryable');
    expect(classifyError(api(undefined)).failure).toBe('retryable');
    expect(classifyError(api(400)).failure).toBe('rejected');
    expect(classifyError(new TypeError('fetch failed')).failure).toBe('retryable');
    // In-stream provider errors (AI SDK 7 StreamProviderError): the original payload is classified.
    const inStream = (data: unknown, message = 'x') => new StreamProviderError({ message, data });
    expect(classifyError(inStream({ error: { code: 'insufficient_quota', message: 'quota' } })).failure).toBe(
      'no_credit',
    );
    expect(classifyError(inStream({ error: { type: 'rate_limit_exceeded', message: 'slow' } })).failure).toBe(
      'rate_limited',
    );
    expect(classifyError(inStream(undefined, 'Request too large for model')).failure).toBe('too_large');
    expect(classifyError(inStream(undefined, 'Internal error')).failure).toBe('retryable');
  });
});
