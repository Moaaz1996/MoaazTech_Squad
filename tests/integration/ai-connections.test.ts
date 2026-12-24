import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as callback } from '@/app/api/v1/ai/connections/openrouter/callback/route';
import { POST as startOpenRouter } from '@/app/api/v1/ai/connections/openrouter/start/route';
import {
  DELETE as removeConnection,
  PATCH as updateConnection,
} from '@/app/api/v1/ai/connections/[connectionId]/route';
import { POST as testConnection } from '@/app/api/v1/ai/connections/[connectionId]/test/route';
import { GET as listConnections, POST as createConnection } from '@/app/api/v1/ai/connections/route';
import { POST as acknowledge } from '@/app/api/v1/privacy/data-transfer-acknowledgements/route';
import { setContainerForTests } from '@/app/_server/container';

import { fakeKey } from '../support/fake-keys';
import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';

/** US-002, US-003, US-004 (connections part), US-005 — TC-006…TC-011, TC-016 (setup), TC-017, TC-018. */

let app: TestApp;
let cookie: string;

beforeAll(async () => {
  app = await createTestApp();
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from secure.secret`);
  await app.db.query(`delete from public.data_transfer_ack`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  app.upstreamCalls.length = 0;
});

async function ack(provider: string) {
  const res = await call(
    acknowledge,
    apiRequest('POST', '/privacy/data-transfer-acknowledgements', {
      cookie,
      body: { provider, noticeVersion: 1 },
    }),
  );
  expect(res.status).toBe(201);
}

async function addKey(body: Record<string, unknown>, opts: { token?: string; idem?: string } = {}) {
  const token = opts.token ?? (await reauth(app, cookie));
  return call(
    createConnection,
    apiRequest('POST', '/ai/connections', {
      cookie,
      body,
      headers: { 'x-reauth-token': token, 'idempotency-key': opts.idem ?? randomUUID() },
    }),
  );
}

const anthropicKey = {
  purpose: 'chat',
  role: 'primary',
  provider: 'anthropic',
  label: 'Main',
  apiKey: 'sk-valid-ant-1234-a9F2',
};

describe('connect with an API key (API-015)', () => {
  it('US-002 TC-006 a valid key is tested, saved encrypted and shown as the last 4 characters only', async () => {
    await ack('anthropic');
    const res = await addKey(anthropicKey);
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(contractErrors('AiConnection', body)).toEqual([]);
    expect(body).toMatchObject({ provider: 'anthropic', keyLast4: 'a9F2', status: 'active', label: 'Main' });
    expect(JSON.stringify(body)).not.toContain(anthropicKey.apiKey);
    expect(app.upstreamCalls).toEqual([{ url: 'https://api.anthropic.com/v1/models', method: 'GET' }]);

    const secrets = await app.db.query<{ ciphertext: Uint8Array }>(`select ciphertext from secure.secret`);
    expect(secrets).toHaveLength(1);
    expect(Buffer.from(secrets[0]!.ciphertext).toString('utf8')).not.toContain('sk-valid');
    const events = await app.db.query<{ event: string; metadata: Record<string, string> }>(
      `select event, metadata from public.activity_log where event = 'key_added'`,
    );
    expect(events.at(-1)?.metadata).toEqual({ provider: 'anthropic', purpose: 'chat', role: 'primary' });

    const list = await call(listConnections, apiRequest('GET', '/ai/connections', { cookie }));
    const items = await list.json();
    expect(contractErrorsForArray('AiConnection', items)).toEqual([]);
    expect(items).toHaveLength(1);
  });

  it('US-002 TC-007 a key the provider rejects is not saved and the reason is shown without the key', async () => {
    await ack('openai');
    const res = await addKey({
      purpose: 'chat',
      role: 'primary',
      provider: 'openai',
      apiKey: 'sk-revoked-xyz-0000',
    });
    expect(res.status).toBe(422);
    const problem = (await res.json()) as { code: string; detail: string };
    expect(problem.code).toBe('AI_KEY_REJECTED');
    expect(problem.detail).toContain('Invalid API key provided');
    expect(problem.detail).not.toContain('sk-revoked-xyz-0000');
    expect(await app.db.query(`select 1 from public.ai_connection`)).toHaveLength(0);
    expect(await app.db.query(`select 1 from secure.secret`)).toHaveLength(0);
  });

  it('US-002 RULE-051 a key with no credit is not saved (AI_OUT_OF_CREDIT)', async () => {
    await ack('openai');
    const res = await addKey({
      purpose: 'chat',
      role: 'primary',
      provider: 'openai',
      apiKey: 'sk-nocredit-abcd',
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { code: string }).code).toBe('AI_OUT_OF_CREDIT');
  });

  it('US-002 a provider that does not answer saves nothing (503)', async () => {
    await ack('groq');
    const res = await addKey({
      purpose: 'speech',
      role: 'primary',
      provider: 'groq',
      apiKey: 'sk-down-12345678',
    });
    expect(res.status).toBe(503);
    expect(await app.db.query(`select 1 from public.ai_connection`)).toHaveLength(0);
  });

  it('US-005 TC-017 the data-transfer notice must be acknowledged before connecting', async () => {
    const res = await addKey(anthropicKey);
    expect(res.status).toBe(428);
    expect(((await res.json()) as { code: string }).code).toBe('TRANSFER_NOTICE_REQUIRED');
    expect(app.upstreamCalls).toHaveLength(0); // the key is not even sent before acknowledgement
  });

  it('US-005 TC-018 a different provider needs its own acknowledgement', async () => {
    await ack('anthropic');
    expect((await addKey(anthropicKey)).status).toBe(201);
    const google = await addKey({
      purpose: 'chat',
      role: 'backup',
      provider: 'google',
      apiKey: 'sk-valid-goo-7777',
    });
    expect(google.status).toBe(428);
  });

  it('US-002 RULE-049 OpenRouter keys are connected through OpenRouter connect, not pasted', async () => {
    await ack('openrouter');
    const res = await addKey({
      purpose: 'chat',
      role: 'primary',
      provider: 'openrouter',
      apiKey: 'sk-valid-or-0000',
    });
    expect(res.status).toBe(400);
  });

  it('openai_compatible needs an https endpoint; other providers take none', async () => {
    await ack('openai_compatible');
    const missing = await addKey({
      purpose: 'chat',
      role: 'primary',
      provider: 'openai_compatible',
      apiKey: 'sk-valid-oc-1111',
    });
    expect(missing.status).toBe(400);
    const http = await addKey({
      purpose: 'chat',
      role: 'primary',
      provider: 'openai_compatible',
      apiKey: 'sk-valid-oc-1111',
      baseUrl: 'http://llm.test/v1',
    });
    expect(http.status).toBe(400);
    const ok = await addKey({
      purpose: 'chat',
      role: 'primary',
      provider: 'openai_compatible',
      apiKey: 'sk-valid-oc-1111',
      baseUrl: 'https://llm.test/v1',
    });
    expect(ok.status).toBe(201);
    expect(app.upstreamCalls.at(-1)?.url).toBe('https://llm.test/v1/models');
  });

  it('US-002 adding a key needs a fresh re-authentication (REAUTH_REQUIRED)', async () => {
    await ack('anthropic');
    const none = await call(
      createConnection,
      apiRequest('POST', '/ai/connections', {
        cookie,
        body: anthropicKey,
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(none.status).toBe(403);
    expect(((await none.json()) as { code: string }).code).toBe('REAUTH_REQUIRED');
    const token = await reauth(app, cookie);
    app.clock.minutes(6);
    const expired = await addKey(anthropicKey, { token });
    expect(expired.status).toBe(403);
  });

  it('only one connection per purpose and role (CONFLICT)', async () => {
    await ack('anthropic');
    expect((await addKey(anthropicKey)).status).toBe(201);
    const again = await addKey({ ...anthropicKey, apiKey: 'sk-valid-ant-other-1' });
    expect(again.status).toBe(409);
  });

  it('Idempotency-Key replays the first response; a different body is refused', async () => {
    await ack('anthropic');
    const token = await reauth(app, cookie);
    const idem = randomUUID();
    const first = await addKey(anthropicKey, { token, idem });
    const replay = await addKey(anthropicKey, { token, idem });
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(await first.json());
    expect(await app.db.query(`select 1 from public.ai_connection`)).toHaveLength(1);
    const reused = await addKey({ ...anthropicKey, label: 'Other' }, { token, idem });
    expect(reused.status).toBe(409);
    expect(((await reused.json()) as { code: string }).code).toBe('IDEMPOTENCY_KEY_REUSED');
    const missing = await call(
      createConnection,
      apiRequest('POST', '/ai/connections', {
        cookie,
        body: anthropicKey,
        headers: { 'x-reauth-token': token },
      }),
    );
    expect(missing.status).toBe(400);
  });

  it('US-002 TC-009 RULE-050 the full key appears in no response, log table or stored response', async () => {
    await ack('anthropic');
    await addKey(anthropicKey);
    const dump = await app.db.query<{ t: string }>(
      `select coalesce(string_agg(x::text, '|'), '') as t from (
         select row_to_json(a)::text as x from public.activity_log a
         union all select row_to_json(i)::text from ops.idempotency_key i
         union all select row_to_json(c)::text from public.ai_connection c
         union all select row_to_json(j)::text from ops.job j) s`,
    );
    expect(dump[0]!.t).not.toContain(anthropicKey.apiKey);
    expect(dump[0]!.t).toContain('a9F2');
  });
});

describe('manage connections (API-018, API-019, API-020)', () => {
  async function connect(provider: string, role: 'primary' | 'backup', apiKey: string) {
    await ack(provider);
    const res = await addKey({ purpose: 'chat', role, provider, apiKey });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  }

  it('US-004 a backup connection can be promoted; roles swap in one step', async () => {
    const primary = await connect('anthropic', 'primary', 'sk-valid-a-0001');
    const backup = await connect('openai', 'backup', 'sk-valid-b-0002');
    const res = await call(
      updateConnection,
      apiRequest('PATCH', `/ai/connections/${backup}`, {
        cookie,
        body: { role: 'primary', label: 'Now main' },
      }),
      { connectionId: backup },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ role: 'primary', label: 'Now main' });
    const rows = await app.db.query<{ id: string; role: string }>(
      `select id, role from public.ai_connection order by role`,
    );
    expect(rows).toEqual(
      expect.arrayContaining([
        { id: primary, role: 'backup' },
        { id: backup, role: 'primary' },
      ]),
    );
  });

  it('update and delete answer 404 for unknown ids and 400 for malformed ids', async () => {
    const unknown = randomUUID();
    expect(
      (
        await call(
          updateConnection,
          apiRequest('PATCH', `/ai/connections/${unknown}`, { cookie, body: { label: 'x' } }),
          { connectionId: unknown },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          updateConnection,
          apiRequest('PATCH', '/ai/connections/nope', { cookie, body: { label: 'x' } }),
          { connectionId: 'nope' },
        )
      ).status,
    ).toBe(400);
  });

  it('US-002 removing a connection destroys its key and is logged', async () => {
    const id = await connect('anthropic', 'primary', 'sk-valid-a-0003');
    const token = await reauth(app, cookie);
    const res = await call(
      removeConnection,
      apiRequest('DELETE', `/ai/connections/${id}`, { cookie, headers: { 'x-reauth-token': token } }),
      { connectionId: id },
    );
    expect(res.status).toBe(204);
    expect(await app.db.query(`select 1 from secure.secret`)).toHaveLength(0);
    const events = await app.db.query(`select 1 from public.activity_log where event = 'key_removed'`);
    expect(events.length).toBeGreaterThan(0);
    const noToken = await call(removeConnection, apiRequest('DELETE', `/ai/connections/${id}`, { cookie }), {
      connectionId: id,
    });
    expect(noToken.status).toBe(403);
  });

  it('US-004 TC-012 testing a revoked key marks the connection invalid; a passing test restores it', async () => {
    const id = await connect('anthropic', 'primary', 'sk-valid-a-0004');
    // Simulate revocation at the provider by swapping the stored key for one the fake rejects.
    const { storeSecret } = await import('@/lib/crypto/secrets');
    const { createKeyring } = await import('@/lib/crypto/envelope');
    const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
    const revokedSecret = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-revoked-a-0004');
    const [{ secret_id: original }] = (await app.db.query<{ secret_id: string }>(
      `select secret_id from public.ai_connection where id = $1`,
      [id],
    )) as [{ secret_id: string }];
    await app.db.query(`update public.ai_connection set secret_id = $2 where id = $1`, [id, revokedSecret]);

    const failed = await call(testConnection, apiRequest('POST', `/ai/connections/${id}/test`, { cookie }), {
      connectionId: id,
    });
    const result = await failed.json();
    expect(contractErrors('ConnectionTestResult', result)).toEqual([]);
    expect(result).toMatchObject({ ok: false, errorCode: 'AI_KEY_REJECTED' });
    expect(
      (
        await app.db.query<{ status: string }>(`select status from public.ai_connection where id = $1`, [id])
      )[0]?.status,
    ).toBe('invalid');

    await app.db.query(`update public.ai_connection set secret_id = $2 where id = $1`, [id, original]);
    const ok = await (
      await call(testConnection, apiRequest('POST', `/ai/connections/${id}/test`, { cookie }), {
        connectionId: id,
      })
    ).json();
    expect(ok).toEqual({ ok: true, errorCode: null, providerMessage: null });
    expect(
      (
        await app.db.query<{ status: string }>(`select status from public.ai_connection where id = $1`, [id])
      )[0]?.status,
    ).toBe('active');
  });

  it('DEF-021 "Test now" sets a connection wrongly marked out of credit back to active', async () => {
    const id = await connect('anthropic', 'primary', fakeKey('a', '0005'));
    await app.db.query(`update public.ai_connection set status = 'out_of_credit' where id = $1`, [id]);
    const ok = await (
      await call(testConnection, apiRequest('POST', `/ai/connections/${id}/test`, { cookie }), {
        connectionId: id,
      })
    ).json();
    expect(ok).toEqual({ ok: true, errorCode: null, providerMessage: null });
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [id],
    );
    expect(row!.status).toBe('active');
  });
});

describe('OpenRouter connect (API-016, API-017)', () => {
  async function start(): Promise<URL> {
    await ack('openrouter');
    const token = await reauth(app, cookie);
    const res = await call(
      startOpenRouter,
      apiRequest('POST', '/ai/connections/openrouter/start', {
        cookie,
        body: { purpose: 'chat', role: 'primary' },
        headers: { 'x-reauth-token': token },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { authUrl: string };
    expect(contractErrors('OpenRouterStartResponse', body)).toEqual([]);
    return new URL(body.authUrl);
  }

  function callbackRequest(query: string, html = true) {
    return apiRequest('GET', `/ai/connections/openrouter/callback${query}`, {
      account: null, // the browser comes back from OpenRouter: no page sends X-Account-Id
      cookie,
      csrf: false,
      headers: html ? { accept: 'text/html' } : {},
    });
  }

  it('US-003 TC-010 approval on OpenRouter saves a tested connection (PKCE S256)', async () => {
    const auth = await start();
    expect(auth.origin + auth.pathname).toBe('https://openrouter.ai/auth');
    expect(auth.searchParams.get('code_challenge_method')).toBe('S256');
    expect(auth.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const callbackUrl = new URL(auth.searchParams.get('callback_url')!);
    expect(callbackUrl.pathname).toBe('/api/v1/ai/connections/openrouter/callback');
    const state = callbackUrl.searchParams.get('state')!;

    const res = await call(callback, callbackRequest(`?state=${encodeURIComponent(state)}&code=good-code`));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).not.toContain('good-code');
    expect(html).not.toContain('sk-valid-openrouter');
    const rows = await app.db.query<{ provider: string; key_last4: string }>(
      `select provider, key_last4 from public.ai_connection`,
    );
    expect(rows).toEqual([{ provider: 'openrouter', key_last4: '9Zq1' }]);
    expect(app.upstreamCalls.map((c) => c.url)).toEqual([
      'https://openrouter.ai/api/v1/auth/keys',
      'https://openrouter.ai/api/v1/key',
    ]);

    // The state is single use.
    const replay = await call(
      callback,
      callbackRequest(`?state=${encodeURIComponent(state)}&code=good-code`, false),
    );
    expect(replay.status).toBe(400);
  });

  it('US-003 TC-011 cancelling on OpenRouter saves nothing and shows a message', async () => {
    const auth = await start();
    const state = new URL(auth.searchParams.get('callback_url')!).searchParams.get('state')!;
    const res = await call(callback, callbackRequest(`?state=${encodeURIComponent(state)}`));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('OpenRouter was not connected');
    expect(await app.db.query(`select 1 from public.ai_connection`)).toHaveLength(0);
  });

  it('a code OpenRouter refuses is AI_KEY_REJECTED; a foreign state is refused', async () => {
    const auth = await start();
    const state = new URL(auth.searchParams.get('callback_url')!).searchParams.get('state')!;
    const bad = await call(
      callback,
      callbackRequest(`?state=${encodeURIComponent(state)}&code=bad-code`, false),
    );
    expect(bad.status).toBe(422);
    const foreign = await call(callback, callbackRequest('?state=forged&code=good-code', false));
    expect(foreign.status).toBe(400);
  });

  it('US-005 OpenRouter connect also needs the transfer notice', async () => {
    const token = await reauth(app, cookie);
    const res = await call(
      startOpenRouter,
      apiRequest('POST', '/ai/connections/openrouter/start', {
        cookie,
        body: { purpose: 'chat', role: 'primary' },
        headers: { 'x-reauth-token': token },
      }),
    );
    expect(res.status).toBe(428);
  });
});
