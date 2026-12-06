import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listAgents, POST as createAgent } from '@/app/api/v1/agents/route';
import { GET as getAgent, PATCH as patchAgent } from '@/app/api/v1/agents/[agentId]/route';
import { PUT as putColour } from '@/app/api/v1/agents/[agentId]/colour/route';
import { GET as listVersions } from '@/app/api/v1/agents/[agentId]/instruction-versions/route';
import { GET as getMe, PATCH as patchMe } from '@/app/api/v1/me/route';
import { setContainerForTests } from '@/app/_server/container';
import type { Agent } from '@/modules/agents';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * CR-012 build PR 1: the owner's display name (API-008, API-113; US-065, FR-102, RULE-081, EC-086) and agent
 * colours (API-114, API-026..API-029; US-066, FR-103). TC-250..TC-254. Real services and SQL on PGlite.
 */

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
  await app.db.query(`update public.app_user set display_name = null`);
  await app.db.query(`update public.agent set colour = null`);
  await app.db.query(`delete from public.agent where not is_builtin`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
});

type Me = { id: string; email: string; displayName: string | null };

async function me(): Promise<Me> {
  const res = await call(getMe, apiRequest('GET', '/me', { cookie }));
  expect(res.status).toBe(200);
  const body = (await res.json()) as Me;
  expect(contractErrors('Me', body)).toEqual([]);
  return body;
}

const saveName = (displayName: unknown, options: { csrf?: boolean } = {}) =>
  call(patchMe, apiRequest('PATCH', '/me', { cookie, body: { displayName }, ...options }));

async function storedName(): Promise<string | null> {
  const [row] = await app.db.query<{ display_name: string | null }>(
    `select display_name from public.app_user where account_id = $1`,
    [app.owner.accountId],
  );
  return row!.display_name;
}

describe('US-065 display name (API-008, API-113)', () => {
  it('US-065 TC-250 RULE-081 "  Moaaz  " is saved as "Moaaz", returned by GET /me and logged by field name', async () => {
    expect((await me()).displayName).toBeNull();
    const res = await saveName('  Moaaz  ');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Me;
    expect(contractErrors('Me', body)).toEqual([]);
    expect(body.displayName).toBe('Moaaz');
    expect((await me()).displayName).toBe('Moaaz');
    expect(await storedName()).toBe('Moaaz');
    const [log] = await app.db.query<{ metadata: Record<string, unknown> }>(
      `select metadata from public.activity_log where event = 'settings_changed' order by created_at desc limit 1`,
    );
    expect(log!.metadata).toEqual({ fields: 'displayName' }); // the field name only, never the name (NFR-008)
    // Idempotent: the same value twice gives the same result.
    expect(((await (await saveName('Moaaz')).json()) as Me).displayName).toBe('Moaaz');
  });

  it('US-065 TC-251 RULE-081 60 characters are saved; 61, a line break and a direction override are refused', async () => {
    const sixty = 'م'.repeat(60);
    expect(((await (await saveName(sixty)).json()) as Me).displayName).toBe(sixty);
    const refused = [
      'a'.repeat(61),
      `Mo${String.fromCodePoint(0x0a)}az`,
      `Mo${String.fromCodePoint(0x202e)}az`,
      `${String.fromCodePoint(0x2066)}Moaaz`,
      `Mo${String.fromCodePoint(0x00)}az`,
      'x'.repeat(201),
    ];
    for (const bad of refused) {
      const res = await saveName(bad);
      expect(res.status, JSON.stringify(bad)).toBe(400);
      const problem = (await res.json()) as { code: string; errors: { field: string }[] };
      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(problem.errors.map((e) => e.field)).toEqual(['displayName']);
      expect(await storedName()).toBe(sixty); // nothing changed
    }
  });

  it('US-065 TC-251 EC-086 only spaces, "" and null clear the name; mixed scripts and emoji are kept as typed', async () => {
    for (const clear of ['   ', '', null, `${String.fromCodePoint(0x3000)}${String.fromCodePoint(0xa0)}`]) {
      await saveName('Moaaz');
      const res = await saveName(clear);
      expect(res.status).toBe(200);
      expect(((await res.json()) as Me).displayName).toBeNull();
      expect(await storedName()).toBeNull();
    }
    for (const name of ['محمد Moaaz', '🙂 Moaaz']) {
      expect(((await (await saveName(name)).json()) as Me).displayName).toBe(name);
    }
  });

  it('US-065 RULE-081 the name is normalised to NFC (a decomposed "é" is stored composed)', async () => {
    const decomposed = `Re${String.fromCodePoint(0x301)}mi`;
    expect(((await (await saveName(decomposed)).json()) as Me).displayName).toBe('Rémi'.normalize('NFC'));
  });

  it('API-113 a missing or extra member, a wrong type, no CSRF header or no session are refused', async () => {
    for (const body of [{}, { displayName: 5 }, { displayName: 'A', email: 'x@example.test' }]) {
      const res = await call(patchMe, apiRequest('PATCH', '/me', { cookie, body }));
      expect(res.status).toBe(400);
    }
    expect((await saveName('Moaaz', { csrf: false })).status).toBe(403);
    expect((await call(patchMe, apiRequest('PATCH', '/me', { body: { displayName: 'A' } }))).status).toBe(
      401,
    );
    expect(await storedName()).toBeNull();
  });
});

async function agents(): Promise<Agent[]> {
  const res = await call(listAgents, apiRequest('GET', '/agents', { cookie }));
  expect(res.status).toBe(200);
  const body = (await res.json()) as Agent[];
  expect(contractErrorsForArray('Agent', body)).toEqual([]);
  return body;
}

const setColour = (agentId: string, colour: unknown) =>
  call(putColour, apiRequest('PUT', `/agents/${agentId}/colour`, { cookie, body: { colour } }), { agentId });

describe('US-066 agent colours (API-114, API-026..API-029)', () => {
  it('US-066 TC-253 FR-103 every agent starts automatic (colour null) in the list and on its own', async () => {
    const list = await agents();
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((a) => a.colour === null)).toBe(true);
    const res = await call(getAgent, apiRequest('GET', `/agents/${list[0]!.id}`, { cookie }), {
      agentId: list[0]!.id,
    });
    const one = (await res.json()) as Agent;
    expect(contractErrors('Agent', one)).toEqual([]);
    expect(one.colour).toBeNull();
  });

  it('US-066 TC-253 FR-103 Finance set to lime is saved at once and shown by API-026 and API-028', async () => {
    const finance = (await agents()).find((a) => a.slug === 'finance')!;
    const versionBefore = finance.currentInstructionVersion;
    const res = await setColour(finance.id, 'lime');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Agent;
    expect(contractErrors('Agent', body)).toEqual([]);
    expect(body).toMatchObject({ id: finance.id, colour: 'lime', currentInstructionVersion: versionBefore });
    expect((await agents()).find((a) => a.id === finance.id)!.colour).toBe('lime');
    // A display preference only: no instruction version and no activity-log entry.
    const versions = await call(
      listVersions,
      apiRequest('GET', `/agents/${finance.id}/instruction-versions`, { cookie }),
      { agentId: finance.id },
    );
    expect(((await versions.json()) as { items: unknown[] }).items).toHaveLength(versionBefore);
    const logged = await app.db.query(
      `select 1 from public.activity_log where metadata::text like '%colour%'`,
    );
    expect(logged).toEqual([]);
  });

  it('US-066 TC-254 back to Automatic; two agents may share a colour; every key works for built-in and custom', async () => {
    const list = await agents();
    const finance = list.find((a) => a.slug === 'finance')!;
    const hr = list.find((a) => a.slug === 'hr')!;
    await setColour(finance.id, 'lime');
    await setColour(hr.id, 'lime');
    const now = await agents();
    expect(
      now
        .filter((a) => a.colour === 'lime')
        .map((a) => a.slug)
        .sort(),
    ).toEqual(['finance', 'hr']);
    const back = await setColour(finance.id, null);
    expect(((await back.json()) as Agent).colour).toBeNull();

    const created = await call(
      createAgent,
      apiRequest('POST', '/agents', {
        cookie,
        body: {
          nameEn: 'Tax',
          nameAr: 'ضرائب',
          aliases: ['tax'],
          roleEn: 'Tax questions',
          roleAr: 'أسئلة الضرائب',
          instructions: 'Answer tax questions.',
          enabled: false,
        },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(created.status).toBe(201);
    const tax = (await created.json()) as Agent;
    expect(tax.colour).toBeNull();
    for (const colour of ['violet', 'amber', 'pink', 'rose', 'cyan', 'teal', 'lime', 'blue']) {
      const res = await setColour(tax.id, colour);
      expect(res.status).toBe(200);
      expect(((await res.json()) as Agent).colour).toBe(colour);
    }
    // API-029 (another change) keeps the colour and its response carries it.
    const patched = await call(
      patchAgent,
      apiRequest('PATCH', `/agents/${tax.id}`, { cookie, body: { roleEn: 'Tax and zakat questions' } }),
      { agentId: tax.id },
    );
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as Agent).colour).toBe('blue');
  });

  it('US-066 TC-254 "orange", a wrong case, a missing member, another account and a bad id are refused', async () => {
    const finance = (await agents()).find((a) => a.slug === 'finance')!;
    for (const colour of ['orange', 'Lime', '', '#84cc16', 3]) {
      const res = await setColour(finance.id, colour);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('VALIDATION_FAILED');
    }
    const missing = await call(
      putColour,
      apiRequest('PUT', `/agents/${finance.id}/colour`, { cookie, body: {} }),
      { agentId: finance.id },
    );
    expect(missing.status).toBe(400);
    expect((await setColour(randomUUID(), 'lime')).status).toBe(404); // unknown id
    const otherAccount = randomUUID();
    await app.db.query(`insert into public.account (id, name) values ($1, 'Other')`, [otherAccount]);
    const [other] = await app.db.query<{ id: string }>(
      `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar)
       values ($1, 'finance', 'Finance', 'المالية', 'R', 'د') returning id`,
      [otherAccount],
    );
    expect((await setColour(other!.id, 'lime')).status).toBe(404); // another account's agent
    const [untouched] = await app.db.query<{ colour: string | null }>(
      `select colour from public.agent where id = $1`,
      [other!.id],
    );
    expect(untouched!.colour).toBeNull();
    await app.db.query(`delete from public.agent where account_id = $1`, [otherAccount]);
    await app.db.query(`delete from public.account where id = $1`, [otherAccount]);
    expect((await setColour('not-a-uuid', 'lime')).status).toBe(400);
    const noCsrf = await call(
      putColour,
      apiRequest('PUT', `/agents/${finance.id}/colour`, { cookie, body: { colour: 'lime' }, csrf: false }),
      { agentId: finance.id },
    );
    expect(noCsrf.status).toBe(403);
    expect((await agents()).find((a) => a.id === finance.id)!.colour).toBeNull();
  });
});
