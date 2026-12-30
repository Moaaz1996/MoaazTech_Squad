import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  GET as listAcks,
  POST as acknowledge,
} from '@/app/api/v1/privacy/data-transfer-acknowledgements/route';
import { GET as processors } from '@/app/api/v1/settings/processors/route';
import { GET as getSettings, PATCH as patchSettings } from '@/app/api/v1/settings/route';
import { setContainerForTests } from '@/app/_server/container';
import { createOwner } from '@/modules/auth';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';

/** US-050, US-052 (settings), US-005 (notices, processors) — TC-017, TC-019, TC-161, TC-162. */

let app: TestApp;
let cookie: string;

beforeAll(async () => {
  app = await createTestApp({ RESEND_API_KEY: 'test-only-not-a-key', TRANSFER_NOTICE_VERSION: '2' });
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => {
  setContainerForTests(app.container);
});

async function patch(body: unknown) {
  return call(patchSettings, apiRequest('PATCH', '/settings', { cookie, body }));
}

describe('settings (API-009, API-010)', () => {
  it('US-052 TC-161 defaults: Asia/Riyadh, 21:00 report, 365-day retention, Telegram experts off', async () => {
    const res = await call(getSettings, apiRequest('GET', '/settings', { cookie }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(contractErrors('Settings', body)).toEqual([]);
    expect(body).toEqual({
      uiLanguage: 'en',
      reportLanguage: 'en',
      answerLanguage: 'auto',
      timeZone: 'Asia/Riyadh',
      dailyReport: { enabled: true, time: '21:00', channels: ['in_app'] },
      retentionDays: 365,
      telegramExpertAccess: false,
      teamsExpertAccess: true,
      lightModel: null,
      budget: null,
      semanticKbSearch: false,
      uiTheme: 'auto',
    });
  });

  it('US-052 TC-162 changing the time zone to Asia/Dubai is stored and logged', async () => {
    const res = await patch({ timeZone: 'Asia/Dubai' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { timeZone: string }).timeZone).toBe('Asia/Dubai');
    const log = await app.db.query<{ metadata: { fields: string } }>(
      `select metadata from public.activity_log where event = 'settings_changed' order by created_at desc limit 1`,
    );
    expect(log[0]?.metadata.fields).toBe('timeZone');
  });

  it('US-052 an unknown time zone is refused', async () => {
    const res = await patch({ timeZone: 'Mars/Olympus' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { errors: { field: string }[] }).errors[0]?.field).toBe('timeZone');
  });

  it('US-050 the interface language is saved', async () => {
    const res = await patch({ uiLanguage: 'ar' });
    expect(((await res.json()) as { uiLanguage: string }).uiLanguage).toBe('ar');
  });

  it('daily report settings and RULE-018 retention bounds', async () => {
    const ok = await patch({
      dailyReport: { enabled: false, time: '07:30', channels: ['in_app', 'email', 'in_app'] },
      retentionDays: 30,
    });
    expect(await ok.json()).toMatchObject({
      dailyReport: { enabled: false, time: '07:30', channels: ['in_app', 'email'] },
      retentionDays: 30,
    });
    expect((await patch({ retentionDays: 731 })).status).toBe(400);
    expect((await patch({ dailyReport: { enabled: true, time: '24:00', channels: [] } })).status).toBe(400);
  });

  it('RULE-054 budget in USD micro-units or tokens, matching the unit; null clears it', async () => {
    const usd = await patch({ budget: { unit: 'usd', amountMicrosUsd: 20_000_000, hardStop: true } });
    expect(((await usd.json()) as { budget: unknown }).budget).toEqual({
      unit: 'usd',
      amountMicrosUsd: 20_000_000,
      tokens: null,
      hardStop: true,
    });
    const tokens = await patch({ budget: { unit: 'tokens', tokens: 5_000_000, hardStop: false } });
    expect(((await tokens.json()) as { budget: unknown }).budget).toEqual({
      unit: 'tokens',
      amountMicrosUsd: null,
      tokens: 5_000_000,
      hardStop: false,
    });
    expect((await patch({ budget: { unit: 'usd', tokens: 5, hardStop: false } })).status).toBe(400);
    expect(
      (await patch({ budget: { unit: 'tokens', amountMicrosUsd: 5, tokens: 5, hardStop: false } })).status,
    ).toBe(400);
    const cleared = await patch({ budget: null });
    expect(((await cleared.json()) as { budget: unknown }).budget).toBeNull();
  });

  it("the light model must be one of the owner's chat connections", async () => {
    const res = await patch({
      lightModel: { connectionId: '00000000-0000-4000-8000-000000000000', modelId: 'small' },
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { errors: { field: string }[] }).errors[0]?.field).toBe(
      'lightModel.connectionId',
    );

    await call(
      acknowledge,
      apiRequest('POST', '/privacy/data-transfer-acknowledgements', {
        cookie,
        body: { provider: 'anthropic', noticeVersion: 2 },
      }),
    );
    const { POST: create } = await import('@/app/api/v1/ai/connections/route');
    const token = await reauth(app, cookie);
    const created = await call(
      create,
      apiRequest('POST', '/ai/connections', {
        cookie,
        body: { purpose: 'chat', role: 'primary', provider: 'anthropic', apiKey: 'sk-valid-light-0001' },
        headers: { 'x-reauth-token': token, 'idempotency-key': crypto.randomUUID() },
      }),
    );
    const { id } = (await created.json()) as { id: string };
    const ok = await patch({ lightModel: { connectionId: id, modelId: 'claude-small' } });
    expect(((await ok.json()) as { lightModel: unknown }).lightModel).toEqual({
      connectionId: id,
      modelId: 'claude-small',
    });
    expect((await patch({ lightModel: null })).status).toBe(200);
  });

  it('US-063 TC-243 FR-100 the appearance is saved, returned by API-009 and logged by field name; default auto', async () => {
    const res = await patch({ uiTheme: 'dark' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { uiTheme: string };
    expect(contractErrors('Settings', body)).toEqual([]);
    expect(body.uiTheme).toBe('dark');
    const read = await call(getSettings, apiRequest('GET', '/settings', { cookie }));
    expect(((await read.json()) as { uiTheme: string }).uiTheme).toBe('dark');
    // The test clock is fixed, so entries share one time: look for this change by its field name.
    const log = await app.db.query(
      `select 1 from public.activity_log where event = 'settings_changed' and metadata->>'fields' = 'uiTheme'`,
    );
    expect(log).toHaveLength(1);
    for (const uiTheme of ['light', 'auto']) {
      expect(((await (await patch({ uiTheme })).json()) as { uiTheme: string }).uiTheme).toBe(uiTheme);
    }
  });

  it('US-063 TC-243 FR-100 an appearance other than light, dark or auto is refused with 400', async () => {
    for (const uiTheme of ['Dark', 'system', '', null]) {
      const res = await patch({ uiTheme });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { errors: { field: string }[] }).errors[0]?.field).toBe('uiTheme');
    }
    const [row] = await app.db.query<{ ui_theme: string }>(`select ui_theme from public.owner_settings`);
    expect(row!.ui_theme).toBe('auto');
  });

  it('an empty patch and unknown fields are refused', async () => {
    expect((await patch({})).status).toBe(400);
    expect((await patch({ theme: 'dark' })).status).toBe(400);
  });
});

describe('data-transfer notices (API-022, API-023, RULE-012)', () => {
  it('US-005 TC-017 stores the acknowledgement with provider and date; repeating it is harmless', async () => {
    const body = { provider: 'google', noticeVersion: 2 };
    const first = await call(
      acknowledge,
      apiRequest('POST', '/privacy/data-transfer-acknowledgements', { cookie, body }),
    );
    expect(first.status).toBe(201);
    const ack = await first.json();
    expect(contractErrors('TransferAck', ack)).toEqual([]);
    expect(ack).toMatchObject({
      provider: 'google',
      noticeVersion: 2,
      acknowledgedAt: app.clock.now().toISOString(),
    });
    const again = await call(
      acknowledge,
      apiRequest('POST', '/privacy/data-transfer-acknowledgements', { cookie, body }),
    );
    expect(await again.json()).toEqual(ack);

    const list = await (
      await call(listAcks, apiRequest('GET', '/privacy/data-transfer-acknowledgements', { cookie }))
    ).json();
    expect(contractErrorsForArray('TransferAck', list)).toEqual([]);
    expect(list).toEqual(expect.arrayContaining([ack]));
  });

  it('RULE-012 only the current notice version can be acknowledged', async () => {
    const res = await call(
      acknowledge,
      apiRequest('POST', '/privacy/data-transfer-acknowledgements', {
        cookie,
        body: { provider: 'groq', noticeVersion: 1 },
      }),
    );
    expect(res.status).toBe(400);
    const unknown = await call(
      acknowledge,
      apiRequest('POST', '/privacy/data-transfer-acknowledgements', {
        cookie,
        body: { provider: 'acme', noticeVersion: 2 },
      }),
    );
    expect(unknown.status).toBe(400);
  });
});

describe('processors (API-013, NFR-007)', () => {
  it('US-005 TC-019 lists configured processors and each AI provider with its policy link', async () => {
    const res = await call(processors, apiRequest('GET', '/settings/processors', { cookie }));
    expect(res.status).toBe(200);
    const list = (await res.json()) as { name: string; country: string; policyUrl?: string }[];
    expect(contractErrorsForArray('Processor', list)).toEqual([]);
    const names = list.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['Supabase', 'Vercel', 'Resend', 'Anthropic (Claude)']));
    expect(names).not.toContain('Telegram'); // not configured in this environment
    expect(list.find((p) => p.name === 'Supabase')?.country).toBe('EU (Frankfurt, Germany)');
    expect(list.find((p) => p.name === 'Resend')?.country).toBe('unknown');
    expect(list.find((p) => p.name === 'Anthropic (Claude)')?.policyUrl).toMatch(/^https:\/\//);
  });

  it('is localised by Accept-Language', async () => {
    const res = await call(
      processors,
      apiRequest('GET', '/settings/processors', { cookie, headers: { 'accept-language': 'ar' } }),
    );
    const list = (await res.json()) as { purpose: string }[];
    expect(list[0]?.purpose).toMatch(/[؀-ۿ]/);
  });
});

describe('owner setup (scripts/create-owner.ts, data-model.md §8)', () => {
  it('US-001 RULE-065 seeds defaults once and refuses a second owner', async () => {
    const prefs = await app.db.query<{ type: string; channel: string; enabled: boolean }>(
      `select type, channel, enabled from public.notification_preference
       where account_id = $1 and channel = 'in_app' order by type`,
      [app.owner.accountId],
    );
    expect(prefs).toEqual([
      { type: 'daily_report', channel: 'in_app', enabled: true },
      { type: 'reminder', channel: 'in_app', enabled: true },
      { type: 'scheduled_report', channel: 'in_app', enabled: true },
      { type: 'system_alert', channel: 'in_app', enabled: true },
    ]);
    let created = false;
    const admin = {
      createUser: async () => {
        created = true;
        return { userId: crypto.randomUUID() };
      },
    };
    await expect(
      createOwner(app.db, admin, {
        email: 'second@example.test',
        password: 'x',
        accountName: 'X',
        uiLanguage: 'ar',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(created).toBe(false);
  });
});
