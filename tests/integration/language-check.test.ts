import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PUT as saveConnection } from '@/app/api/v1/admin/ai-connections/[role]/route';
import { GET as getAgent } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/route';
import { POST as saveVersion } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/versions/route';
import { POST as checkLanguages } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/versions/[version]/language-check/route';
import { POST as publishVersion } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/versions/[version]/publish/route';
import { POST as testAgent } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/versions/[version]/test/route';
import type { CatalogueAgentDetail, LanguageCheckResult } from '@/modules/catalogue';

import { fakeKey } from '../support/fake-keys';
import { contractErrors } from '../support/openapi';
import { call, createTestApp, type TestApp } from './support/app';
import {
  invitationLink,
  reauthStaff,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-032 (US-161, US-163; RULE-164, RULE-166; EC-337; SEC-099): TC-554 and TC-558 in the admin portal. */

const PATH = '/admin/catalogue/agents';
const AR = 'أساعدك في مراجعة العقود وشرح الأنظمة خطوة بخطوة، ولا أقدم حكمًا نهائيًا في أي قضية.';
const EN = 'I help you review contracts and explain the rules step by step, never with a final verdict.';
let app: TestApp;
let owner: StaffPerson;
let editor: StaffPerson;
let viewer: StaffPerson;
let reauth: string;
let legal: string;

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
  const invite = async (email: string, permission: 'catalogue.manage' | 'accounts.view') =>
    setUpStaff(app, email, await invitationLink(app, email, [permission]));
  editor = await invite('editor@example.test', 'catalogue.manage');
  viewer = await invite('viewer@example.test', 'accounts.view');
  reauth = await reauthStaff(app, owner);
  [{ id: legal }] = (await app.db.query<{ id: string }>(
    `select id from platform.catalogue_agent where slug = 'legal'`,
  )) as [{ id: string }];
}, 120_000);
afterAll(() => app.close());
beforeEach(async () => {
  for (const table of [
    'ops.rate_limit_bucket',
    'platform.agent_test_usage',
    'platform.ai_connection',
    'platform.catalogue_language_check',
  ])
    await app.db.query(`delete from ${table}`);
  await app.db.query(`update platform.catalogue_agent set current_version = 1 where id = $1`, [legal]);
  await app.db.query(
    `delete from platform.catalogue_agent_version where catalogue_agent_id = $1 and version > 1`,
    [legal],
  );
  app.models.reset();
});

const send = (
  handler: Parameters<typeof call>[0],
  method: string,
  tail: string,
  params: Record<string, string>,
  who: StaffPerson,
  body?: unknown,
) =>
  call(
    handler,
    staffRequest(method, `${PATH}/${legal}${tail}`, {
      cookie: who.cookie,
      body,
      headers: { 'x-reauth-token': reauth },
    }),
    { catalogueAgentId: legal, ...params },
  );
const json = async <T>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const selected = async (version?: number) => {
  const detail = await json<CatalogueAgentDetail>(
    await send(getAgent, 'GET', version ? `?version=${version}` : '', {}, owner),
  );
  expect(contractErrors('CatalogueAgentDetail', detail)).toEqual([]);
  return detail;
};
const connect = async () =>
  json(
    await call(
      saveConnection,
      staffRequest('PUT', '/admin/ai-connections/primary', {
        cookie: owner.cookie,
        body: { provider: 'openai', apiKey: fakeKey('platform-primary-k7Qz') },
        headers: { 'x-reauth-token': reauth },
      }),
      { role: 'primary' },
    ),
  );
const check = (version = 1, who = editor) =>
  send(checkLanguages, 'POST', `/versions/${version}/language-check`, { version: String(version) }, who);
const isArabic = (text: string) => /[\u0600-\u06ff]/u.test(text);
/** Answers in the language of the question. */
const bilingual = (ar = AR, en = EN) =>
  app.models.use((_t, { messages }) => ({ chunks: [isArabic(messages.at(-1)!.text) ? ar : en] }));
async function draft(changes: object = {}): Promise<number> {
  const { nameEn, nameAr, roleEn, roleAr, aliases, disclaimer, instructions } = (await selected(1)).selected;
  const text = { nameEn, nameAr, roleEn, roleAr, aliases, disclaimer, instructions };
  await json(
    await send(saveVersion, 'POST', '/versions', {}, editor, {
      ...text,
      submit: false,
      reason: 'Skills',
      ...changes,
    }),
    201,
  );
  return (await selected()).agent.draftVersion!;
}
const SKILL = {
  key: 'check-a-lease',
  nameEn: 'Check a lease',
  nameAr: 'فحص عقد إيجار',
  descriptionEn: 'Finds risks in a lease.',
  descriptionAr: 'يجد المخاطر في عقد الإيجار.',
  hintEn: 'Paste the lease.',
  hintAr: 'الصق العقد.',
  method: 'Step one: list the MARKER-77 clauses.',
};

describe('TC-558 the check in Arabic and English (US-163, RULE-166)', () => {
  it('asks four questions, shows the answers once and keeps only the result', async () => {
    await connect();
    bilingual();
    const result = await json<LanguageCheckResult>(await check());
    expect(contractErrors('LanguageCheckResult', result)).toEqual([]);
    expect(result).toMatchObject({ version: 1, ar: { passed: true }, en: { passed: true } });
    expect(app.models.calls).toHaveLength(4);
    expect((await selected()).selected.languageCheck).toMatchObject({ ar: true, en: true, current: true });
    const stored = await app.db.query(`select * from platform.catalogue_language_check`);
    expect(JSON.stringify(stored)).not.toMatch(/contracts|العقود/u);
    const [used] = await app.db.query<{ n: number }>(
      `select count(*)::int as n from platform.agent_test_usage`,
    );
    expect(used!.n).toBe(4);
  });

  it('EC-337 English answers to Arabic questions do not pass; publishing still works', async () => {
    await connect();
    bilingual(EN);
    const result = await json<LanguageCheckResult>(await check());
    expect(result.ar.passed).toBe(false);
    expect(result.ar.answers[0]!.problems).toContain('language');
    expect(result.en.passed).toBe(true);
    const version = await draft();
    const { revision } = (await selected(version)).selected;
    const res = await send(
      publishVersion,
      'POST',
      `/versions/${version}/publish`,
      { version: String(version) },
      owner,
      { revision, reason: 'Go' },
    );
    expect(res.status).toBeLessThan(300);
  });

  it('a change of the text makes the check old', async () => {
    await connect();
    bilingual();
    const version = await draft();
    await json(await check(version));
    expect((await selected(version)).selected.languageCheck!.current).toBe(true);
    await draft({ instructions: 'You are a careful lawyer. Answer briefly.' });
    expect((await selected(version)).selected.languageCheck!.current).toBe(false);
  });

  it('without a connection or the permission nothing runs', async () => {
    expect((await check()).status).toBeGreaterThanOrEqual(400);
    await connect();
    expect((await check(1, viewer)).status).toBe(403);
    expect(app.models.calls).toHaveLength(0);
  });
});

describe('TC-554 skills in the portal (US-161, RULE-164)', () => {
  it('a draft keeps its skills, takes changed ones, and the test uses the method', async () => {
    await connect();
    const version = await draft();
    expect((await selected(version)).selected.skills).toHaveLength(3);
    await draft({ skills: [SKILL] });
    expect((await selected(version)).selected.skills).toEqual([SKILL]);
    await draft(); // without the field: nothing changes
    expect((await selected(version)).selected.skills).toEqual([SKILL]);
    const test = (body: object) =>
      send(testAgent, 'POST', `/versions/${version}/test`, { version: String(version) }, editor, {
        messages: [{ from: 'staff', text: 'Here is my lease' }],
        ...body,
      });
    await json(await test({ skill: SKILL.key }));
    expect(app.models.calls.at(-1)!.system).toContain('MARKER-77');
    await json(await test({}));
    expect(app.models.calls.at(-1)!.system).not.toContain('MARKER-77');
  });

  it('refuses more than six skills, the same key twice and a method that is too long', async () => {
    const wrong = async (skills: object[]) => {
      const { nameEn, nameAr, roleEn, roleAr, aliases, instructions } = (await selected(1)).selected;
      const res = await send(saveVersion, 'POST', '/versions', {}, editor, {
        nameEn,
        nameAr,
        roleEn,
        roleAr,
        aliases,
        instructions,
        skills,
        submit: false,
        reason: 'Skills',
      });
      return res.status;
    };
    expect(await wrong(Array.from({ length: 7 }, (_, i) => ({ ...SKILL, key: `skill-${i}` })))).toBe(400);
    expect(await wrong([SKILL, SKILL])).toBe(400);
    expect(await wrong([{ ...SKILL, method: 'x'.repeat(4001) }])).toBe(400);
  });
});
