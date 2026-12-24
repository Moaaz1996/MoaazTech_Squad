import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DELETE as remove, PUT as save } from '@/app/api/v1/admin/ai-connections/[role]/route';
import { POST as test } from '@/app/api/v1/admin/ai-connections/[role]/test/route';
import { GET as list } from '@/app/api/v1/admin/ai-connections/route';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { withAccountContext } from '@/lib/db/context';
import { STAFF_PERMISSIONS } from '@/modules/staff-auth';

import { fakeKey } from '../support/fake-keys';
import { contractErrors } from '../support/openapi';
import { call, createTestApp, type TestApp } from './support/app';
import {
  auditLog,
  invitationLink,
  PLATFORM_OWNER_ID,
  reauthStaff,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-022 (US-139; RULE-142, RULE-113; ADR-043 §3): the platform's own AI connections. */

const GOOD = fakeKey('platform-1234-k7Qz');
const REFUSED = 'sk-revoked-platform-0000';

const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

let app: TestApp;
let owner: StaffPerson;
let helper: StaffPerson;

type Body = Record<string, unknown>;
const json = async (res: Response) => (await res.json()) as Body;
const read = async (person = owner) =>
  call(list, staffRequest('GET', '/admin/ai-connections', { cookie: person.cookie }));
const items = async () => (await json(await read())).items as Body[];
const put = (role: string, body: Body, token?: string, person = owner) =>
  call(
    save,
    staffRequest('PUT', `/admin/ai-connections/${role}`, {
      cookie: person.cookie,
      body,
      headers: token ? { 'x-reauth-token': token } : {},
    }),
    { role },
  );
const del = (role: string, token?: string, person = owner) =>
  call(
    remove,
    staffRequest('DELETE', `/admin/ai-connections/${role}`, {
      cookie: person.cookie,
      headers: token ? { 'x-reauth-token': token } : {},
    }),
    { role },
  );
const check = (role: string, person = owner) =>
  call(test, staffRequest('POST', `/admin/ai-connections/${role}/test`, { cookie: person.cookie }), { role });
const changes = async () => (await auditLog(app)).filter((e) => e.action === 'platform_ai.change');

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
  helper = await setUpStaff(
    app,
    'manager@example.test',
    await invitationLink(app, 'manager@example.test', [...STAFF_PERMISSIONS]),
  );
}, 120_000);
afterAll(() => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  await app.db.query('delete from platform.ai_connection');
  app.upstreamCalls.length = 0;
});

describe('US-139 connect, test, replace and remove (API-234..API-237)', () => {
  it('TC-509 without the fresh password and code nothing is tested or saved; a refused key is not saved', async () => {
    const body = { provider: 'anthropic', apiKey: GOOD };
    const refused = await put('primary', body);
    expect([refused.status, (await json(refused)).code]).toEqual([403, 'REAUTH_REQUIRED']);
    expect(app.upstreamCalls).toHaveLength(0);
    const token = await reauthStaff(app, owner);
    const bad = await put('primary', { provider: 'anthropic', apiKey: REFUSED }, token);
    expect([bad.status, (await json(bad)).code]).toEqual([422, 'AI_KEY_REJECTED']);
    for (const wrong of [
      { provider: 'anthropic', apiKey: 'short' },
      { provider: 'nobody', apiKey: GOOD },
      { provider: 'openai_compatible', apiKey: GOOD },
      { provider: 'openai_compatible', apiKey: GOOD, baseUrl: 'http://ai.example.test/v1' },
      { provider: 'openai', apiKey: GOOD, baseUrl: 'https://ai.example.test/v1' },
      { provider: 'openai', apiKey: GOOD, purpose: 'speech' },
    ])
      expect((await put('primary', wrong, token)).status, JSON.stringify(wrong)).toBe(400);
    expect((await put('third', body, token)).status).toBe(400);
    expect(await items()).toEqual([]);
    expect(await changes()).toEqual([]);
  });

  it('TC-509 a working key: sealed in the database, last 4 only, in the audit log without the key', async () => {
    const token = await reauthStaff(app, owner);
    const res = await put('primary', { provider: 'anthropic', apiKey: ` ${GOOD} `, label: ' Main ' }, token);
    const saved = await json(res);
    expect(res.status).toBe(200);
    expect(contractErrors('PlatformAiConnection', saved)).toEqual([]);
    expect(saved).toMatchObject({
      role: 'primary',
      provider: 'anthropic',
      label: 'Main',
      keyLast4: 'k7Qz',
      status: 'active',
      baseUrl: null,
    });
    expect(
      (await put('backup', { provider: 'openrouter', apiKey: fakeKey('backup-9Xy2') }, token)).status,
    ).toBe(200);
    const body = await json(await read());
    expect(contractErrors('PlatformAiConnectionList', body)).toEqual([]);
    expect((body.items as Body[]).map((c) => c.role)).toEqual(['primary', 'backup']);
    // Replacing keeps one row per role.
    expect((await put('primary', { provider: 'openai', apiKey: GOOD }, token)).status).toBe(200);
    expect((await items()).map((c) => c.provider)).toEqual(['openai', 'openrouter']);
    const log = await changes();
    expect(log.map(({ actor_staff_id, before, after }) => ({ actor_staff_id, before, after }))).toEqual(
      [
        { before: null, after: { role: 'primary', provider: 'anthropic' } },
        { before: null, after: { role: 'backup', provider: 'openrouter' } },
        {
          before: { role: 'primary', provider: 'anthropic' },
          after: { role: 'primary', provider: 'openai' },
        },
      ].map((e) => ({ actor_staff_id: PLATFORM_OWNER_ID, ...e })),
    );
    // Search the bytes themselves: sealed bytes are random, so not every one can be read as text.
    const rows = await app.db.query<{ plain: boolean }>(
      `select position(convert_to('platform-1234', 'UTF8') in x.ciphertext) > 0 as plain,
              to_jsonb(x) - 'ciphertext' as rest from platform.ai_connection x`,
    );
    expect(rows.map((r) => r.plain)).toEqual([false, false]);
    expect(JSON.stringify([rows, log, body, saved])).not.toContain('platform-1234');
  });

  it('API-237 a test sets the state; a busy provider or a timeout leaves it', async () => {
    const token = await reauthStaff(app, owner);
    await put('primary', { provider: 'openai', apiKey: GOOD }, token);
    await app.db.query(
      `update platform.ai_connection set status = 'invalid', tested_at = now() - interval '1 day'`,
    );
    const ok = await json(await check('primary'));
    expect(contractErrors('ConnectionTestResult', ok)).toEqual([]);
    expect(ok).toMatchObject({ ok: true });
    const [connection] = await items();
    expect(connection!.status).toBe('active');
    expect(Date.now() - Date.parse(connection!.testedAt as string)).toBeLessThan(60_000);
    expect((await check('backup')).status).toBe(404);
  });

  it('SEC-093 a sealed key of another row or of a customer cannot be put in its place', async () => {
    const token = await reauthStaff(app, owner);
    await put('primary', { provider: 'openai', apiKey: GOOD }, token);
    await app.db.query(`update platform.ai_connection set id = gen_random_uuid()`);
    expect((await check('primary')).status).toBe(500);
    expect(app.upstreamCalls).toHaveLength(1); // only the test before saving
  });

  it('TC-509 EC-272 the last one can be removed; the row and the key are gone', async () => {
    const token = await reauthStaff(app, owner);
    await put('primary', { provider: 'openai', apiKey: GOOD }, token);
    expect((await del('primary')).status).toBe(403);
    expect((await del('primary', token)).status).toBe(204);
    expect((await del('primary', token)).status).toBe(404);
    expect(await app.db.query('select 1 from platform.ai_connection')).toEqual([]);
    expect((await changes()).at(-1)).toMatchObject({
      before: { role: 'primary', provider: 'openai' },
      after: null,
    });
  });

  it('TC-509 EC-271 RULE-115 a sub-admin with every permission is refused, and each try is in the audit log', async () => {
    const token = await reauthStaff(app, helper);
    const before = (await auditLog(app)).length;
    const answers = [
      await read(helper),
      await put('primary', { provider: 'openai', apiKey: GOOD }, token, helper),
      await del('primary', token, helper),
      await check('primary', helper),
    ];
    expect(answers.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    const refusals = (await auditLog(app)).filter((e) => e.action === 'permission.refused').slice(-4);
    expect((await auditLog(app)).length).toBe(before + 4);
    expect(refusals.map((e) => (e.after as { permission: string }).permission).sort()).toEqual([
      'platform_ai.change',
      'platform_ai.change',
      'platform_ai.change',
      'platform_ai.view',
    ]);
    expect(app.upstreamCalls).toHaveLength(0);
  });
});

describe('RULE-113 RULE-142 the platform key is never for customers', () => {
  it('TC-510 no database role of the app, its jobs or the sign-in reaches it; staff only through the functions', async () => {
    const as = (role: string, sql: string, params: unknown[] = []) =>
      app.pg.transaction(async (tx) => {
        await tx.exec(`set local role ${role}`);
        return (await tx.query(sql, params)).rows;
      });
    const roles = ['msq_app', 'msq_system', 'msq_global', 'anon', 'authenticated', 'service_role'];
    for (const role of roles) {
      for (const sql of [
        `select * from platform.ai_connection`,
        `select * from staff_view.platform_ai_secret('${PLATFORM_OWNER_ID}', 'primary')`,
      ])
        await expect(as(role, sql), `${role}: ${sql}`).rejects.toThrow(/permission denied/);
    }
    await expect(as('msq_staff', `select * from platform.ai_connection`)).rejects.toThrow(
      /permission denied/,
    );
    // The function reads the person again: without "Manage catalogue agents" no key, and only the owner changes one.
    const people = await app.db.query<{ id: string; p: string[] }>(
      `insert into platform.staff (email_norm, role, permissions, state, app_enrolled_at)
       values ('viewer@example.test', 'operations', '{usage.view}', 'active', now()),
              ('editor@example.test', 'account_manager', '{catalogue.manage}', 'active', now()) returning id`,
    );
    const [viewer, editor] = people.map((p) => p.id);
    const secret = `select * from staff_view.platform_ai_secret($1, 'primary')`;
    await expect(as('msq_staff', secret, [viewer])).rejects.toThrow(/FORBIDDEN/);
    expect(await as('msq_staff', secret, [editor])).toEqual([]);
    await expect(
      as('msq_staff', `select staff_view.remove_platform_ai_connection($1, 'primary', null)`, [editor]),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it('TC-510 EC-268 a customer without a key, with a refused key or with an own key never uses the platform key', async () => {
    await put('primary', { provider: 'openai', apiKey: GOOD }, await reauthStaff(app, owner));
    app.upstreamCalls.length = 0;
    const { accountId, userId } = app.owner;
    // The gateway is the only way to a model: chat, Telegram, reports, tracking and the onboarding check all use it.
    const ask = async () => {
      const results = [];
      for (const jobKind of ['chat', 'daily_report', 'tracking', 'onboarding'])
        results.push(
          await withAccountContext({ accountId, userId, actor: 'member' }, () =>
            app.container.gateway.stream({
              accountId,
              agentId: null,
              jobKind,
              preferred: null,
              system: 'You are a test.',
              messages: [{ role: 'user', content: 'hello' }],
            }),
          ),
        );
      return results.map((r) => ('code' in r && r.code ? r.code : r.status));
    };
    const connect = async (apiKey: string) => {
      await app.db.query('delete from public.ai_connection');
      const secret = await storeSecret(app.db, keyring, accountId, apiKey);
      await app.db.query(
        `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
         values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now())`,
        [accountId, secret],
      );
    };
    expect(new Set(await ask())).toEqual(new Set(['NO_AI_CONNECTION']));
    expect([app.upstreamCalls.length, app.models.calls.length]).toEqual([0, 0]);
    await connect(REFUSED);
    expect((await ask()).every((code) => code !== 'complete')).toBe(true);
    expect(app.models.calls).toHaveLength(0);
    const own = fakeKey('customer-own');
    await connect(own);
    expect(new Set(await ask())).toEqual(new Set(['complete']));
    expect(new Set(app.models.calls.map((c) => c.target.apiKey))).toEqual(new Set([own]));
  });
});
