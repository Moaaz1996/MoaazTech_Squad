import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listAgents, POST as createAgent } from '@/app/api/v1/admin/catalogue/agents/route';
import {
  DELETE as deleteAgent,
  GET as getAgent,
  PATCH as patchAgent,
} from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/route';
import { PUT as putAccounts } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/accounts/route';
import { POST as saveVersion } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/versions/route';
import { POST as publishVersion } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/versions/[version]/publish/route';
import { POST as rejectVersion } from '@/app/api/v1/admin/catalogue/agents/[catalogueAgentId]/versions/[version]/reject/route';
import type { CatalogueAgent, CatalogueAgentDetail } from '@/modules/catalogue';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { call, createTestApp, type TestApp } from './support/app';
import { seedAccount } from './support/db';
import {
  auditLog,
  invitationLink,
  PLATFORM_OWNER_EMAIL,
  reauthStaff,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** US-113, US-128; RULE-114, RULE-117, RULE-145; ADR-029, ADR-044: the agents of the platform in the portal. */

const EDITOR_EMAIL = 'editor@example.test';
let app: TestApp;
let owner: StaffPerson;
let editor: StaffPerson;
let viewer: StaffPerson;
let reauthToken: string;

const PATH = '/admin/catalogue/agents';
const TEXT = {
  nameEn: 'Procurement',
  nameAr: 'المشتريات',
  roleEn: 'Procurement lead: suppliers and offers.',
  roleAr: 'قائد المشتريات: الموردون والعروض.',
  aliases: ['Procurement', '@Buyer', 'مشتريات'],
  disclaimer: null as null | string,
  instructions: 'Compare suppliers by price and quality.',
  reason: 'New agent',
};

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
  editor = await setUpStaff(app, EDITOR_EMAIL, await invitationLink(app, EDITOR_EMAIL, ['catalogue.manage']));
  viewer = await setUpStaff(
    app,
    'viewer@example.test',
    await invitationLink(app, 'viewer@example.test', ['accounts.view', 'accounts.agents']),
  );
  reauthToken = await reauthStaff(app, owner);
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  app.codeMailer.service.length = 0;
});

interface Sent {
  method: string;
  path: string;
  who?: StaffPerson;
  body?: unknown;
  params?: Record<string, string>;
  reauth?: string | null;
}
const send = (
  handler: Parameters<typeof call>[0],
  { method, path, who = owner, body, params, reauth }: Sent,
) =>
  call(
    handler,
    staffRequest(method, path, {
      cookie: who.cookie,
      body,
      headers: reauth ? { 'x-reauth-token': reauth } : {},
    }),
    params,
  );
const json = async <T>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const refused = async (res: Response, status: number, code: string) =>
  expect((await json<{ code: string }>(res, status)).code).toBe(code);

const create = (body: Record<string, unknown> = {}, who = owner) =>
  send(createAgent, { method: 'POST', path: PATH, who, body: { ...TEXT, ...body } });
const save = (id: string, body: Record<string, unknown> = {}, who = owner) =>
  send(saveVersion, {
    method: 'POST',
    path: `${PATH}/${id}/versions`,
    who,
    body: { ...TEXT, ...body },
    params: { catalogueAgentId: id },
  });
const decide = (
  what: 'publish' | 'reject',
  id: string,
  version: number,
  body: unknown,
  { who = owner, reauth = reauthToken }: { who?: StaffPerson; reauth?: string | null } = {},
) =>
  send(what === 'publish' ? publishVersion : rejectVersion, {
    method: 'POST',
    path: `${PATH}/${id}/versions/${version}/${what}`,
    who,
    body,
    params: { catalogueAgentId: id, version: String(version) },
    reauth,
  });
const change = (id: string, body: unknown, who = owner) =>
  send(patchAgent, { method: 'PATCH', path: `${PATH}/${id}`, who, body, params: { catalogueAgentId: id } });
const remove = (id: string, reason = 'Not needed', who = owner) =>
  send(deleteAgent, {
    method: 'DELETE',
    path: `${PATH}/${id}?reason=${encodeURIComponent(reason)}`,
    who,
    params: { catalogueAgentId: id },
    reauth: reauthToken,
  });
const accounts = (id: string, accountIds: string[], who = owner) =>
  send(putAccounts, {
    method: 'PUT',
    path: `${PATH}/${id}/accounts`,
    who,
    body: { accountIds, reason: 'Pilot customers' },
    params: { catalogueAgentId: id },
  });
const detail = async (id: string, who = owner, query = '') =>
  json<CatalogueAgentDetail>(
    await send(getAgent, {
      method: 'GET',
      path: `${PATH}/${id}${query}`,
      who,
      params: { catalogueAgentId: id },
    }),
  );
const list = async (who = owner) =>
  (await json<{ items: CatalogueAgent[] }>(await send(listAgents, { method: 'GET', path: PATH, who }))).items;
const bySlug = async (slug: string) => (await list()).find((a) => a.slug === slug)!;

/** The agent of an account as its customer has it now. */
const inAccount = async (slug: string, accountId = app.owner.accountId) => {
  const agents = await app.db.query<{
    id: string;
    enabled: boolean;
    chosen: boolean;
    name_en: string;
    current_version: number;
  }>(
    `select id, enabled, chosen_at is not null as chosen, name_en, current_version from public.agent
     where account_id = $1 and slug = $2`,
    [accountId, slug],
  );
  return agents[0];
};
const instructionsNow = async (slug: string) =>
  app.container.agents.systemPrompt(app.owner.accountId, (await inAccount(slug))!.id, 'en');

describe('US-113 API-187 API-240 reading the catalogue', () => {
  it('US-113 the built-in agents are published in version 1; answers match the contract', async () => {
    const agents = await list();
    expect(contractErrorsForArray('CatalogueAgent', agents)).toEqual([]);
    expect(agents).toHaveLength(8);
    for (const a of agents) expect(a).toMatchObject({ version: 1, enabled: true, draftVersion: null });
    expect(agents.filter((a) => a.builtin).map((a) => a.slug)).toEqual(['coordinator']);
    const legal = await detail(agents.find((a) => a.slug === 'legal')!.id);
    expect(contractErrors('CatalogueAgentDetail', legal)).toEqual([]);
    expect(legal.selected).toMatchObject({ version: 1, state: 'published', disclaimer: 'legal' });
    expect(legal.plans.length).toBeGreaterThan(0);
  });

  it('RULE-115 only with the permission; the list of accounts is for the platform owner alone', async () => {
    await refused(await send(listAgents, { method: 'GET', path: PATH, who: viewer }), 403, 'FORBIDDEN');
    const { id } = await bySlug('ux');
    expect(await detail(id)).toHaveProperty('accounts');
    expect(await detail(id, editor)).not.toHaveProperty('accounts');
    const unknown = randomUUID();
    for (const [target, query] of [
      [unknown, ''],
      [id, '?version=99'],
    ] as const) {
      const res = await send(getAgent, {
        method: 'GET',
        path: `${PATH}/${target}${query}`,
        params: { catalogueAgentId: target },
      });
      await refused(res, 404, 'NOT_FOUND');
    }
  });
});

describe('US-113 US-128 a change is a draft until the platform owner publishes it', () => {
  it('TC-421 a new agent: nothing for customers until published and on; then every "all agents" plan has it', async () => {
    const made = await json<CatalogueAgent>(await create({ submit: false }), 201);
    expect(contractErrors('CatalogueAgent', made)).toEqual([]);
    expect(made).toMatchObject({
      slug: 'procurement',
      version: null,
      enabled: false,
      draftVersion: 1,
      pendingVersion: null,
      aliases: ['Procurement', 'Buyer', 'مشتريات'],
    });
    await refused(await change(made.id, { enabled: true, reason: 'Go' }), 409, 'CONFLICT');
    const { revision } = (await detail(made.id)).selected;
    const published = await json<CatalogueAgent>(
      await decide('publish', made.id, 1, { revision, reason: 'Checked' }),
    );
    expect(published).toMatchObject({ version: 1, draftVersion: null });
    expect(await inAccount('procurement')).toBeUndefined();
    await json(await change(made.id, { enabled: true, reason: 'Go' }));

    const { accountId, userId } = await seedAccount(app.pg, 'Customer', 'customer@example.test');
    const slugs = await app.db.query<{ slug: string }>(
      `select slug from public.agent where account_id = $1`,
      [accountId],
    );
    expect(userId).toBeTruthy();
    expect(slugs.map((s) => s.slug)).toContain('procurement');
    const actions = (await auditLog(app)).filter((a) => a.action.startsWith('catalogue.'));
    expect(actions.map((a) => [a.action, a.reason])).toEqual([
      ['catalogue.create', 'New agent'],
      ['catalogue.publish', 'Checked'],
      ['catalogue.change', 'Go'],
    ]);
    expect(JSON.stringify(actions)).not.toContain(TEXT.instructions);
  });

  it('TC-475 EC-238 sub-admin draft, one waiting draft, e-mails without the text, publish from the next reply', async () => {
    const legal = await bySlug('legal');
    const { selected } = await detail(legal.id);
    const draft = {
      nameEn: selected.nameEn,
      nameAr: selected.nameAr,
      roleEn: selected.roleEn,
      roleAr: selected.roleAr,
      aliases: selected.aliases,
      disclaimer: 'legal',
      reason: 'Shorter answers',
    };
    const first = await json<CatalogueAgent>(
      await save(legal.id, { ...draft, instructions: 'First text.', submit: false }, editor),
      201,
    );
    expect(first).toMatchObject({ version: 1, draftVersion: 2 });
    expect(app.codeMailer.service).toEqual([]);
    // Saving again replaces the open draft and raises its revision.
    await json(await save(legal.id, { ...draft, instructions: 'Answer in 3 lines.' }, editor), 201);
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.to)).toEqual([PLATFORM_OWNER_EMAIL]);
    expect(app.codeMailer.service[0]!.subject).toContain('Legal & Compliance');
    expect(JSON.stringify(app.codeMailer.service)).not.toContain('Answer in 3 lines');
    await refused(await save(legal.id, draft, editor), 409, 'CONFLICT');
    expect(await instructionsNow('legal')).toContain(selected.instructions);

    // Only the platform owner, only after password and code, and only the text that was read (SEC-065).
    const body = { revision: 2, reason: 'Good' };
    await refused(await decide('publish', legal.id, 2, body, { who: editor }), 403, 'FORBIDDEN');
    await refused(await decide('publish', legal.id, 2, body, { reauth: null }), 403, 'REAUTH_REQUIRED');
    await refused(await decide('publish', legal.id, 2, { ...body, revision: 1 }), 409, 'CONFLICT');
    await refused(await decide('publish', legal.id, 2, { revision: 2, reason: ' ' }), 422, 'REASON_REQUIRED');
    expect(await inAccount('legal')).toMatchObject({ current_version: 1 });

    app.codeMailer.service.length = 0;
    expect(await json(await decide('publish', legal.id, 2, body))).toMatchObject({ version: 2 });
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.to)).toEqual([EDITOR_EMAIL]);
    expect(await inAccount('legal')).toMatchObject({ current_version: 2 });
    const prompt = await instructionsNow('legal');
    expect(prompt).toContain('Answer in 3 lines.');
    expect(prompt).not.toContain(selected.instructions);
    const refusal = (await auditLog(app)).filter(
      (a) => a.outcome !== 'success' && a.action === 'permission.refused',
    );
    expect(refusal.length).toBeGreaterThan(0);

    // An older published version can be published again; the published one cannot.
    await refused(await decide('publish', legal.id, 2, body), 409, 'CONFLICT');
    await json(await decide('publish', legal.id, 1, { revision: 1, reason: 'Back' }));
    expect(await instructionsNow('legal')).toContain(selected.instructions);
  });

  it('API-213 a rejected version changes nothing; the author gets an e-mail and reads the reason in the portal', async () => {
    const ux = await bySlug('ux');
    const before = await inAccount('ux');
    const { selected } = await detail(ux.id);
    const next = { ...TEXT, nameEn: 'UX', nameAr: selected.nameAr, aliases: ['Design'] };
    await json(await save(ux.id, next, editor), 201);
    app.codeMailer.service.length = 0;
    await refused(await decide('reject', ux.id, 2, { reason: 'x' }, { who: editor }), 403, 'FORBIDDEN');
    await json(await decide('reject', ux.id, 2, { reason: 'Too short' }));
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.to)).toEqual([EDITOR_EMAIL]);
    expect(JSON.stringify(app.codeMailer.service)).not.toContain('Too short');
    const seen = await detail(ux.id, editor);
    expect(seen.versions[0]).toMatchObject({ version: 2, state: 'rejected', decisionReason: 'Too short' });
    expect(await inAccount('ux')).toEqual(before);
    await refused(await decide('publish', ux.id, 2, { revision: 1, reason: 'x' }), 409, 'CONFLICT');
  });

  it('RULE-006 RULE-047 names are unique over all agents; the text limit and the fields are checked', async () => {
    await refused(await create({ nameEn: 'FINANCE' }), 409, 'AGENT_NAME_TAKEN');
    await refused(
      await create({ nameEn: 'Buying', nameAr: 'المنـسق', aliases: ['b1'] }),
      409,
      'AGENT_NAME_TAKEN',
    );
    const free = { nameEn: 'Buying', nameAr: 'شراء', aliases: ['b1'] };
    await refused(await create({ ...free, instructions: 'x'.repeat(8001) }), 422, 'INSTRUCTIONS_TOO_LONG');
    for (const wrong of [
      { aliases: ['two words'] },
      { aliases: [] },
      { instructions: ' ' },
      { nameEn: '' },
      { x: 1 },
    ]) {
      await refused(await create({ ...free, ...wrong }), 400, 'VALIDATION_FAILED');
    }
    await refused(await create({ ...free, reason: '' }), 422, 'REASON_REQUIRED');
    expect((await list()).some((a) => a.nameEn === 'Buying')).toBe(false);
  });
});

describe('US-113 API-189 API-191 API-192 on, off, chosen accounts, delete (platform owner)', () => {
  it('TC-421 EC-203 EC-279 off: gone for customers, tasks pause; on again: back where it was on', async () => {
    const { accountId } = app.owner;
    const hr = await bySlug('hr');
    const row = (await inAccount('hr'))!;
    const other = await seedAccount(app.pg, 'Other', 'other@example.test');
    await app.db.query(`update public.agent set enabled = false where account_id = $1 and slug = 'hr'`, [
      other.accountId,
    ]);
    const [task] = await app.db.query<{ id: string }>(
      `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time)
       values ($1, $2, 'Labour law news', 'daily', '09:00') returning id`,
      [accountId, row.id],
    );
    await refused(await change(hr.id, { enabled: false, reason: 'x' }, editor), 403, 'FORBIDDEN');
    await json(await change(hr.id, { enabled: false, reason: 'Wrong answers' }));
    expect((await app.container.agents.list(accountId)).map((a) => a.slug)).not.toContain('hr');
    expect(await inAccount('hr')).toMatchObject({ enabled: false, chosen: true });
    expect(
      await app.db.query(`select status, paused_reason from public.scheduled_task where id = $1`, [task!.id]),
    ).toEqual([{ status: 'paused', paused_reason: 'agent_disabled' }]);
    await json(await change(hr.id, { enabled: true, reason: 'Fixed' }));
    expect(await inAccount('hr')).toMatchObject({ enabled: true });
    expect(await inAccount('hr', other.accountId)).toMatchObject({ enabled: false, chosen: true });
    const coordinator = await bySlug('coordinator');
    await refused(
      await change(coordinator.id, { enabled: false, reason: 'x' }),
      422,
      'COORDINATOR_CANNOT_BE_DISABLED',
    );
  });

  it('TC-516 RULE-145 an agent for chosen accounts is an extra for them and unknown to all others', async () => {
    const free = {
      nameEn: 'Bakery',
      nameAr: 'مخبز',
      aliases: ['Bakery'],
      visibility: 'restricted',
      submit: false,
    };
    const { id } = await json<CatalogueAgent>(await create(free), 201);
    await json(await decide('publish', id, 1, { revision: 1, reason: 'ok' }));
    await json(await change(id, { enabled: true, reason: 'ok' }));
    const has = async () =>
      (await app.container.agents.list(app.owner.accountId)).some((a) => a.slug === 'bakery');
    expect(await has()).toBe(false);
    await refused(await accounts(id, [randomUUID()]), 400, 'VALIDATION_FAILED');
    await refused(await accounts(id, [], editor), 403, 'FORBIDDEN');
    await json(await accounts(id, [app.owner.accountId]));
    expect(await has()).toBe(true);
    expect((await detail(id)).accounts).toEqual([{ id: app.owner.accountId, name: expect.any(String) }]);
    const other = await seedAccount(app.pg, 'Third', 'third@example.test');
    expect(await inAccount('bakery', other.accountId)).toBeUndefined();
    await json(await accounts(id, []));
    expect(await has()).toBe(false); // not chosen yet, so it goes
  });

  it('TC-517 EC-279 US-059 TC-224 delete: place free, chats stay, own knowledge to the Trash, names free again', async () => {
    const { accountId } = app.owner;
    const finance = await bySlug('finance');
    const row = (await inAccount('finance'))!;
    const ux = (await inAccount('ux'))!;
    const [thread] = await app.db.query<{ id: string }>(
      `insert into public.thread (account_id, title) values ($1, 't') returning id`,
      [accountId],
    );
    await app.db.query(
      `insert into public.message (account_id, thread_id, author_type, agent_id, content, status)
       values ($1, $2, 'agent', $3, 'An earlier answer', 'complete')`,
      [accountId, thread!.id, row.id],
    );
    const knowledge = (text: string, agentIds: string[]) =>
      app.db.transaction(async (tx) => {
        await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
        const [item] = await tx.query<{ id: string }>(
          `insert into public.kb_item (account_id, body, scope, source_type, content_hash)
           values ($1, $2, 'agents', 'manual', $2) returning id`,
          [accountId, text],
        );
        for (const agentId of agentIds) {
          await tx.query(
            `insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values ($1, $2, $3)`,
            [accountId, item!.id, agentId],
          );
        }
        return item!.id;
      });
    const own = await knowledge('Invoice rules', [row.id]);
    const shared = await knowledge('Brand voice', [row.id, ux.id]);
    const before = await app.container.agents.places(accountId);

    await refused(await remove(finance.id, 'x', editor), 403, 'FORBIDDEN');
    expect((await remove(finance.id)).status).toBe(204);
    expect((await list()).some((a) => a.slug === 'finance')).toBe(false);
    expect((await app.container.agents.list(accountId)).some((a) => a.slug === 'finance')).toBe(false);
    expect((await app.container.agents.places(accountId)).chosen).toBe(before.chosen - 1);
    expect(
      await app.db.query(`select agent_id from public.message where thread_id = $1`, [thread!.id]),
    ).toEqual([{ agent_id: row.id }]);
    const trash = await app.db.query<{ id: string; trashed: boolean }>(
      `select id, trashed_at is not null as trashed from public.kb_item where id = any ($1::uuid[]) order by trashed desc`,
      [[own, shared]],
    );
    expect(trash).toEqual([
      { id: own, trashed: true },
      { id: shared, trashed: false },
    ]);
    await refused(await remove(finance.id), 404, 'NOT_FOUND');
    await refused(await remove((await bySlug('coordinator')).id), 422, 'BUILTIN_AGENT_NOT_DELETABLE');
    await json(await create({ nameEn: 'Finance', nameAr: 'مالية', aliases: ['Fin2'], submit: false }), 201);
  });
});
