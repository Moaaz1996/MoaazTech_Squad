import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listAgents, POST as createAgent } from '@/app/api/v1/agents/route';
import {
  DELETE as deleteAgent,
  GET as getAgent,
  PATCH as patchAgent,
} from '@/app/api/v1/agents/[agentId]/route';
import {
  GET as listVersions,
  POST as saveVersion,
} from '@/app/api/v1/agents/[agentId]/instruction-versions/route';
import { POST as restoreVersion } from '@/app/api/v1/agents/[agentId]/instruction-versions/[versionId]/restore/route';
import { PATCH as patchSettings } from '@/app/api/v1/settings/route';
import { setContainerForTests } from '@/app/_server/container';
import { GET as listModels } from '@/app/api/v1/ai/models/route';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { BASELINE_TEXT, BUILTIN_AGENTS, DISCLAIMERS, withDisclaimer, type Agent } from '@/modules/agents';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { setPlanLimits } from './support/db';

/** US-007, US-008, US-009, US-010, US-047 — TC-023, TC-025…TC-032, TC-149…TC-151. */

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
  await app.db.query(`delete from public.kb_item`);
  await app.db.query(`delete from public.agent where not is_builtin`);
  await app.db.query(`update public.agent set enabled = true, model_connection_id = null, model_id = null`);
  await app.db.query(`delete from public.scheduled_task`);
  await app.db.query(`delete from ops.job`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(
    `update public.owner_settings set light_model_connection_id = null, light_model_id = null`,
  );
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from secure.secret`);
});

async function list(query = ''): Promise<Agent[]> {
  const res = await call(listAgents, apiRequest('GET', `/agents${query}`, { cookie }));
  expect(res.status).toBe(200);
  return (await res.json()) as Agent[];
}

async function bySlug(slug: string): Promise<Agent> {
  const agent = (await list()).find((a) => a.slug === slug);
  if (!agent) throw new Error(`no agent ${slug}`);
  return agent;
}

function newAgent(overrides: Record<string, unknown> = {}) {
  return {
    nameEn: 'Marketing',
    nameAr: 'التسويق',
    aliases: ['Marketing', 'Mkt'],
    roleEn: 'Marketing lead: campaigns and positioning.',
    roleAr: 'قائد التسويق: الحملات والتموضع.',
    instructions: 'Plan campaigns and measure them.',
    ...overrides,
  };
}

async function create(body: Record<string, unknown>, idem = randomUUID()): Promise<Response> {
  return call(
    createAgent,
    apiRequest('POST', '/agents', { cookie, body, headers: { 'idempotency-key': idem } }),
  );
}

async function patch(id: string, body: Record<string, unknown>): Promise<Response> {
  return call(patchAgent, apiRequest('PATCH', `/agents/${id}`, { cookie, body }), { agentId: id });
}

async function save(id: string, text: string, idem = randomUUID()): Promise<Response> {
  return call(
    saveVersion,
    apiRequest('POST', `/agents/${id}/instruction-versions`, {
      cookie,
      body: { text },
      headers: { 'idempotency-key': idem },
    }),
    { agentId: id },
  );
}

async function versions(id: string, query = '') {
  const res = await call(
    listVersions,
    apiRequest('GET', `/agents/${id}/instruction-versions${query}`, { cookie }),
    {
      agentId: id,
    },
  );
  expect(res.status).toBe(200);
  return (await res.json()) as {
    items: { id: string; versionNo: number; text: string; restoredFromVersion: number | null }[];
    nextCursor: string | null;
  };
}

async function addTask(agentId: string): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time)
     values ($1, $2, 'Weekly UX news', 'daily', '09:00') returning id`,
    [app.owner.accountId, agentId],
  );
  await app.db.query(
    `insert into ops.job (account_id, kind, payload) values ($1, 'scheduled_task.run', $2::jsonb)`,
    [app.owner.accountId, { taskId: row!.id }],
  );
  return row!.id;
}

/** A saved chat connection with a real encrypted key (same keyring as the test app). */
async function addChatConnection(apiKey = 'sk-valid-models-a9F2', provider = 'anthropic'): Promise<string> {
  const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, apiKey);
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', 'primary', $2, 'a9F2', $3, 'active', now()) returning id`,
    [app.owner.accountId, provider, secretId],
  );
  return row!.id;
}

describe('US-007 built-in agents (API-026, API-028)', () => {
  it('US-007 TC-023 FR-001 the 8 built-ins are listed with English and Arabic names, aliases and roles', async () => {
    const agents = await list();
    expect(contractErrorsForArray('Agent', agents)).toEqual([]);
    expect(agents.map((a) => a.nameEn)).toEqual([
      'Business Analyst',
      'Product Manager',
      'Legal & Compliance',
      'UX',
      'Finance',
      'HR',
      'Technical Lead',
      'Coordinator',
    ]);
    for (const a of agents) {
      expect(a).toMatchObject({ isBuiltin: true, enabled: true, currentInstructionVersion: 1 });
      expect(a.nameAr.length).toBeGreaterThan(0);
      expect(a.roleEn.length).toBeGreaterThan(0);
      expect(a.roleAr.length).toBeGreaterThan(0);
      expect(a.aliases.length).toBeGreaterThan(0);
    }
    expect(agents.filter((a) => a.isCoordinator).map((a) => a.slug)).toEqual(['coordinator']);
    expect(agents.find((a) => a.slug === 'finance')?.disclaimer).toBe('finance');
  });

  it('US-007 RULE-006 names and aliases are unique after normalisation (one row per name/alias)', async () => {
    const rows = await app.db.query<{ n: number }>(
      `select count(*)::int as n from public.agent_alias where account_id = $1`,
      [app.owner.accountId],
    );
    const expected = BUILTIN_AGENTS.reduce((sum, a) => sum + 2 + a.aliases.length, 0);
    expect(rows[0]!.n).toBe(expected);
    const ba = await app.db.query<{ slug: string }>(
      `select a.slug from public.agent_alias al join public.agent a on a.id = al.agent_id
       where al.account_id = $1 and al.alias_norm = app.normalize_alias('محلل_الاعمال')`,
      [app.owner.accountId],
    );
    expect(ba.map((r) => r.slug)).toEqual(['business-analyst']);
  });

  it('GET /agents/{id} returns one agent; unknown ids are 404 and malformed ids 400', async () => {
    const ux = await bySlug('ux');
    const res = await call(getAgent, apiRequest('GET', `/agents/${ux.id}`, { cookie }), { agentId: ux.id });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(ux);
    const missing = randomUUID();
    expect(
      (await call(getAgent, apiRequest('GET', `/agents/${missing}`, { cookie }), { agentId: missing }))
        .status,
    ).toBe(404);
    expect((await call(getAgent, apiRequest('GET', '/agents/x', { cookie }), { agentId: 'x' })).status).toBe(
      400,
    );
  });

  it('accounts created before agents existed get the built-ins on first listing, once', async () => {
    const { AgentService } = await import('@/modules/agents');
    const accountId = (
      await app.db.query<{ id: string }>(`insert into public.account (name) values ('Old') returning id`)
    )[0]!.id;
    const service = new AgentService({ db: app.db, clock: app.clock });
    expect(await service.list(accountId)).toHaveLength(8);
    expect(await AgentService.seedBuiltins(app.db, accountId)).toBe(0);
    expect(await service.list(accountId)).toHaveLength(8);
    await app.db.query(`delete from public.account where id = $1`, [accountId]);
  });

  it('requires a session', async () => {
    expect((await call(listAgents, apiRequest('GET', '/agents'))).status).toBe(401);
  });
});

describe('US-008 add a new agent by configuration (API-027)', () => {
  it('US-008 TC-025 FR-002 a new agent is created with version 1 and is immediately mentionable', async () => {
    const res = await create(newAgent({ aliases: ['@Marketing', 'تسويق'] }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as Agent;
    expect(contractErrors('Agent', body)).toEqual([]);
    expect(body).toMatchObject({
      slug: 'marketing',
      nameEn: 'Marketing',
      aliases: ['تسويق'], // "@Marketing" equals the English name, so it is stored once
      isBuiltin: false,
      isCoordinator: false,
      enabled: true,
      model: null,
      currentInstructionVersion: 1,
      disclaimer: null,
    });
    // Mention autocomplete reads the enabled list (API-026 ?enabled=true).
    expect((await list('?enabled=true')).map((a) => a.slug)).toContain('marketing');
    const v = await versions(body.id);
    expect(v.items).toEqual([
      expect.objectContaining({ versionNo: 1, text: 'Plan campaigns and measure them.' }),
    ]);
    // Mention lookup works on the normalised name and aliases (RULE-006).
    const hits = await app.db.query<{ agent_id: string }>(
      `select agent_id from public.agent_alias where account_id = $1 and alias_norm = app.normalize_alias('MARKETING')`,
      [app.owner.accountId],
    );
    expect(hits.map((h) => h.agent_id)).toEqual([body.id]);
  });

  it('US-008 TC-026 EC-050 a duplicate alias is refused (case-insensitive) and the conflicting agent is named', async () => {
    const ba = await bySlug('business-analyst');
    const res = await create(newAgent({ aliases: ['ba'] }));
    expect(res.status).toBe(409);
    const problem = (await res.json()) as Record<string, unknown>;
    expect(problem).toMatchObject({
      code: 'AGENT_NAME_TAKEN',
      rule: 'RULE-006',
      agents: [{ agentId: ba.id, name: 'Business Analyst' }],
      errors: [{ field: 'aliases.0', message: 'Already used by another agent.' }],
    });
    expect(problem.detail).toContain('Business Analyst');
    expect(contractErrors('Problem', problem)).toEqual([]);
    expect((await list()).some((a) => a.slug === 'marketing')).toBe(false);
  });

  it('EC-050 RULE-006 names clash with other agents’ names and aliases after Arabic normalisation too', async () => {
    expect((await create(newAgent({ nameEn: 'FINANCE' }))).status).toBe(409);
    // "المنسق" with a different alef/tatweel form is the Coordinator's Arabic name.
    const res = await create(newAgent({ nameAr: 'المنـسق' }));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { errors: unknown[] }).errors).toEqual([
      { field: 'nameAr', message: 'Already used by another agent.' },
    ]);
  });

  it('US-008 TC-027 RULE-067 the 20th enabled agent is allowed and the 21st is refused', async () => {
    await setPlanLimits(app.pg, app.owner.accountId, { agents: 20 });
    for (let i = 1; i <= 11; i++) {
      const res = await create(newAgent({ nameEn: `Dept ${i}`, nameAr: `قسم ${i}`, aliases: [`dept${i}`] }));
      expect(res.status).toBe(201);
    }
    expect((await list('?enabled=true')).length).toBe(19);
    const twentieth = await create(newAgent());
    expect(twentieth.status).toBe(201);
    const refused = await create(newAgent({ nameEn: 'Sales', nameAr: 'المبيعات', aliases: ['Sales'] }));
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ code: 'AGENT_LIMIT_REACHED', rule: 'RULE-067' });
    // A disabled agent can still be created; enabling it is then refused.
    const disabled = await create(
      newAgent({ nameEn: 'Sales', nameAr: 'المبيعات', aliases: ['Sales'], enabled: false }),
    );
    expect(disabled.status).toBe(201);
    const sales = (await disabled.json()) as Agent;
    const enable = await patch(sales.id, { enabled: true });
    expect(enable.status).toBe(422);
    expect(await enable.json()).toMatchObject({ code: 'AGENT_LIMIT_REACHED' });
    // Disabling one makes room again.
    const ux = await bySlug('ux');
    expect((await patch(ux.id, { enabled: false })).status).toBe(200);
    expect((await patch(sales.id, { enabled: true })).status).toBe(200);
  });

  it('RULE-067 the database also refuses a 21st enabled agent (deferred trigger)', async () => {
    await setPlanLimits(app.pg, app.owner.accountId, { agents: 20 });
    await expect(
      app.db.transaction(async (tx) => {
        for (let i = 0; i < 13; i++) {
          await tx.query(
            `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar) values ($1, $2, $2, $2, 'r', 'r')`,
            [app.owner.accountId, `bulk-${i}`],
          );
        }
      }),
    ).rejects.toThrow(/AGENT_LIMIT_REACHED/);
  });

  it('US-047 TC-150 instructions over 8,000 characters are refused with 422; blank ones with 400', async () => {
    const long = await create(newAgent({ instructions: 'x'.repeat(8001) }));
    expect(long.status).toBe(422);
    expect(await long.json()).toMatchObject({ code: 'INSTRUCTIONS_TOO_LONG', rule: 'RULE-047' });
    expect((await create(newAgent({ instructions: '  ' }))).status).toBe(400);
    expect((await create(newAgent({ instructions: 'x'.repeat(8000) }))).status).toBe(201);
  });

  it('validates the body and the model connection; the Idempotency-Key replays the same agent', async () => {
    expect((await create({ ...newAgent(), aliases: ['two words'] })).status).toBe(400);
    const missingKey = await call(createAgent, apiRequest('POST', '/agents', { cookie, body: newAgent() }));
    expect(missingKey.status).toBe(400);
    const badModel = await create(newAgent({ model: { connectionId: randomUUID(), modelId: 'm' } }));
    expect(badModel.status).toBe(400);
    expect(((await badModel.json()) as { errors: { field: string }[] }).errors[0]!.field).toBe(
      'model.connectionId',
    );

    const idem = randomUUID();
    const first = (await (await create(newAgent(), idem)).json()) as Agent;
    const again = await create(newAgent(), idem);
    expect(again.status).toBe(201);
    expect(((await again.json()) as Agent).id).toBe(first.id);
    expect((await create(newAgent({ nameEn: 'Other' }), idem)).status).toBe(409);
  });

  it('CSRF: a cross-site create is refused', async () => {
    const res = await call(
      createAgent,
      apiRequest('POST', '/agents', {
        cookie,
        body: newAgent(),
        csrf: false,
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(res.status).toBe(403);
  });

  it('custom slugs are unique and never take a built-in slug', async () => {
    const a = (await (
      await create(newAgent({ nameEn: 'Growth', nameAr: 'النمو', aliases: ['growth'] }))
    ).json()) as Agent;
    const b = (await (
      await create(newAgent({ nameEn: 'Growth!', nameAr: 'نمو٢', aliases: ['growth2'] }))
    ).json()) as Agent;
    expect([a.slug, b.slug]).toEqual(['growth', 'growth-2']);
    const legalish = (await (
      await create(newAgent({ nameEn: 'Legal', nameAr: 'قانون', aliases: ['law'] }))
    ).json()) as Record<string, unknown>;
    // "Legal" is already the Legal agent's alias, so it is refused before a slug is chosen.
    expect(legalish.code).toBe('AGENT_NAME_TAKEN');
  });
});

describe('US-009 edit and disable agents (API-029, API-030)', () => {
  it('US-009 TC-028 RULE-068 EC-058 disabling UX pauses its task, cancels queued runs and hides it from mentions', async () => {
    const ux = await bySlug('ux');
    const taskId = await addTask(ux.id);
    const res = await patch(ux.id, { enabled: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ enabled: false });
    const [task] = await app.db.query<{ status: string; paused_reason: string }>(
      `select status, paused_reason from public.scheduled_task where id = $1`,
      [taskId],
    );
    expect(task).toEqual({ status: 'paused', paused_reason: 'agent_disabled' });
    const jobs = await app.db.query<{ status: string }>(`select status from ops.job where account_id = $1`, [
      app.owner.accountId,
    ]);
    expect(jobs.map((j) => j.status)).toEqual(['cancelled']);
    expect((await list('?enabled=true')).map((a) => a.slug)).not.toContain('ux');
    expect((await list('?enabled=false')).map((a) => a.slug)).toEqual(['ux']);
    // Names and history are kept: the aliases still exist for the "Agent disabled" notice (EC-003).
    expect((await bySlug('ux')).aliases.length).toBeGreaterThan(0);
  });

  it('US-009 TC-029 RULE-068 re-enabling UX makes it mentionable but its task stays paused', async () => {
    const ux = await bySlug('ux');
    const taskId = await addTask(ux.id);
    await patch(ux.id, { enabled: false });
    expect((await patch(ux.id, { enabled: true })).status).toBe(200);
    expect((await list('?enabled=true')).map((a) => a.slug)).toContain('ux');
    const [task] = await app.db.query<{ status: string }>(
      `select status from public.scheduled_task where id = $1`,
      [taskId],
    );
    expect(task!.status).toBe('paused');
  });

  it('US-009 TC-030 EC-051 the Coordinator cannot be disabled and built-ins cannot be deleted', async () => {
    const coordinator = await bySlug('coordinator');
    const disable = await patch(coordinator.id, { enabled: false });
    expect(disable.status).toBe(422);
    expect(await disable.json()).toMatchObject({
      code: 'COORDINATOR_CANNOT_BE_DISABLED',
      rule: 'RULE-067',
      detail: expect.stringContaining('always enabled'),
    });
    const legal = await bySlug('legal');
    const del = await call(deleteAgent, apiRequest('DELETE', `/agents/${legal.id}`, { cookie }), {
      agentId: legal.id,
    });
    expect(del.status).toBe(422);
    expect(await del.json()).toMatchObject({ code: 'BUILTIN_AGENT_NOT_DELETABLE', rule: 'RULE-067' });
    expect((await list()).length).toBe(8);
  });

  it('edits names, aliases and roles with the same uniqueness rules; renaming to its own name is fine', async () => {
    const pm = await bySlug('product-manager');
    const res = await patch(pm.id, { aliases: ['PM', 'Prod', 'Roadmap'], roleEn: 'Product lead.' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ aliases: ['PM', 'Prod', 'Roadmap'], roleEn: 'Product lead.' });
    expect((await patch(pm.id, { nameEn: 'Product Manager' })).status).toBe(200);
    const clash = await patch(pm.id, { aliases: ['UX'] });
    expect(clash.status).toBe(409);
    expect(await clash.json()).toMatchObject({ code: 'AGENT_NAME_TAKEN', agents: [{ name: 'UX' }] });
    expect((await patch(pm.id, {})).status).toBe(400);
    const missing = randomUUID();
    expect((await patch(missing, { roleEn: 'x' })).status).toBe(404);
  });

  it('API-030 OQ-5 deleting a custom agent: tasks go, messages stay, KB items only it could see go to the Trash', async () => {
    const agent = (await (await create(newAgent())).json()) as Agent;
    const ux = await bySlug('ux');
    await addTask(agent.id);
    const [thread] = await app.db.query<{ id: string }>(
      `insert into public.thread (account_id, title) values ($1, 't') returning id`,
      [app.owner.accountId],
    );
    await app.db.query(
      `insert into public.message (account_id, thread_id, author_type, agent_id, content, status)
       values ($1, $2, 'agent', $3, 'An earlier answer', 'complete')`,
      [app.owner.accountId, thread!.id, agent.id],
    );
    const addKb = (body: string, agentIds: string[]) =>
      app.db.transaction(async (tx) => {
        await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`); // RULE-016 owner action (migration 20261125000000)
        const [item] = await tx.query<{ id: string }>(
          `insert into public.kb_item (account_id, body, scope, source_type, content_hash)
           values ($1, $2, 'agents', 'manual', $2) returning id`,
          [app.owner.accountId, body],
        );
        for (const agentId of agentIds) {
          await tx.query(
            `insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values ($1, $2, $3)`,
            [app.owner.accountId, item!.id, agentId],
          );
        }
        return item!.id;
      });
    const onlyMine = await addKb('Campaign rules', [agent.id]);
    const sharedWithUx = await addKb('Brand voice', [agent.id, ux.id]);

    const res = await call(deleteAgent, apiRequest('DELETE', `/agents/${agent.id}`, { cookie }), {
      agentId: agent.id,
    });
    expect(res.status).toBe(204);
    expect((await list()).some((a) => a.id === agent.id)).toBe(false);
    expect(
      await app.db.query(`select 1 from public.scheduled_task where agent_id = $1`, [agent.id]),
    ).toHaveLength(0);
    const [message] = await app.db.query<{ content: string; agent_id: string | null }>(
      `select content, agent_id from public.message where thread_id = $1`,
      [thread!.id],
    );
    expect(message).toEqual({ content: 'An earlier answer', agent_id: null });

    type KbRow = { scope: string; trashed_at: Date | null; purge_at: Date | null; agents: string[] };
    const kbRow = async (id: string) =>
      (
        await app.db.query<KbRow>(
          `select k.scope, k.trashed_at, k.purge_at,
             coalesce((select array_agg(ka.agent_id::text) from public.kb_item_agent ka where ka.kb_item_id = k.id), '{}') as agents
           from public.kb_item k where k.id = $1`,
          [id],
        )
      )[0]!;
    // RULE-064: in the Trash for 30 days, not shared with other agents.
    const trashed = await kbRow(onlyMine);
    expect(trashed.scope).toBe('agents');
    expect(trashed.agents).toEqual([]);
    expect(new Date(trashed.trashed_at!).toISOString()).toBe(app.clock.now().toISOString());
    expect(new Date(trashed.purge_at!).getTime() - new Date(trashed.trashed_at!).getTime()).toBe(
      30 * 86_400_000,
    );
    // An item also assigned to another agent stays live for that agent.
    expect(await kbRow(sharedWithUx)).toMatchObject({ scope: 'agents', trashed_at: null, agents: [ux.id] });

    // Restoring: no agent is left, so under RULE-017 it comes back shared (the owner can assign it again).
    await app.db.query(`update public.kb_item set trashed_at = null where id = $1`, [onlyMine]);
    expect(await kbRow(onlyMine)).toMatchObject({ scope: 'shared', trashed_at: null, purge_at: null });
    // RULE-017 still applies to live items.
    await expect(
      app.db.transaction(async (tx) => {
        await tx.query(`delete from public.kb_item_agent where kb_item_id = $1`, [sharedWithUx]);
      }),
    ).rejects.toThrow(/KB_SCOPE_REQUIRES_AGENTS/);

    // Second delete: 404.
    expect(
      (
        await call(deleteAgent, apiRequest('DELETE', `/agents/${agent.id}`, { cookie }), {
          agentId: agent.id,
        })
      ).status,
    ).toBe(404);
    await app.db.query(`delete from public.message`);
    await app.db.query(`delete from public.thread`);
    await app.db.query(`delete from public.kb_item`);
  });
});

describe('API-030 OQ-5 private KB items when deleting a custom agent', () => {
  async function addKb(body: string, agentIds: string[]): Promise<string> {
    return app.db.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`); // RULE-016 owner action (migration 20261125000000)
      const [item] = await tx.query<{ id: string }>(
        `insert into public.kb_item (account_id, body, scope, source_type, content_hash)
         values ($1, $2, 'agents', 'manual', $2) returning id`,
        [app.owner.accountId, body],
      );
      for (const agentId of agentIds) {
        await tx.query(
          `insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values ($1, $2, $3)`,
          [app.owner.accountId, item!.id, agentId],
        );
      }
      return item!.id;
    });
  }
  const linksOf = async (itemId: string) =>
    (
      await app.db.query<{ agent_id: string }>(
        `select agent_id from public.kb_item_agent where kb_item_id = $1 order by agent_id`,
        [itemId],
      )
    ).map((r) => r.agent_id);
  const trashedAt = async (itemId: string) =>
    (
      await app.db.query<{ trashed_at: Date | null }>(`select trashed_at from public.kb_item where id = $1`, [
        itemId,
      ])
    )[0]!.trashed_at;
  const activity = async () =>
    app.db.query<{ metadata: Record<string, unknown> }>(
      `select metadata from public.activity_log where account_id = $1 and event = 'agent_deleted' order by created_at`,
      [app.owner.accountId],
    );
  const del = (id: string, body?: unknown) =>
    call(deleteAgent, apiRequest('DELETE', `/agents/${id}`, { cookie, body }), { agentId: id });

  beforeEach(async () => {
    await app.db.query(`delete from public.kb_item`);
    await app.db.query(`delete from public.activity_log where event = 'agent_deleted'`);
  });

  it('counts only live items no other agent can see', async () => {
    const agent = (await (await create(newAgent())).json()) as Agent;
    const ux = await bySlug('ux');
    await addKb('mine 1', [agent.id]);
    await addKb('mine 2', [agent.id]);
    await addKb('shared with UX', [agent.id, ux.id]);
    const trashed = await addKb('already trashed', [agent.id]);
    await app.db.query(`update public.kb_item set trashed_at = now() where id = $1`, [trashed]);
    expect(await app.container.agents.privateKbItemCount(app.owner.accountId, agent.id)).toBe(2);
  });

  it('TC-192 OQ-5 "trash" (the default) moves private items to the Trash and logs the count and choice', async () => {
    const agent = (await (await create(newAgent())).json()) as Agent;
    const item = await addKb('Campaign rules', [agent.id]);
    expect((await del(agent.id, { kbItems: 'trash' })).status).toBe(204);
    expect(await trashedAt(item)).not.toBeNull();
    expect((await activity()).map((a) => a.metadata)).toEqual([{ kbItems: 1, choice: 'trash' }]);
  });

  it('TC-192 OQ-5 "transfer" makes private items private to another agent, even a disabled one; nothing goes to the Trash', async () => {
    const agent = (await (await create(newAgent())).json()) as Agent;
    const ux = await bySlug('ux');
    await patch(ux.id, { enabled: false });
    const item = await addKb('Campaign rules', [agent.id]);
    const res = await del(agent.id, { kbItems: { transferTo: ux.id } });
    expect(res.status).toBe(204);
    expect(await linksOf(item)).toEqual([ux.id]);
    expect(await trashedAt(item)).toBeNull();
    const [row] = await app.db.query<{ scope: string }>(`select scope from public.kb_item where id = $1`, [
      item,
    ]);
    expect(row!.scope).toBe('agents'); // still private, not shared
    expect((await activity()).map((a) => a.metadata)).toEqual([{ kbItems: 1, choice: 'transfer' }]);
    // Transfer to another custom agent works too.
    const a2 = (await (await create(newAgent())).json()) as Agent;
    const b2 = (await (
      await create(newAgent({ nameEn: 'Sales', nameAr: 'المبيعات', aliases: ['Sales'] }))
    ).json()) as Agent;
    const item2 = await addKb('Pipeline', [a2.id]);
    expect((await del(a2.id, { kbItems: { transferTo: b2.id } })).status).toBe(204);
    expect(await linksOf(item2)).toEqual([b2.id]);
  });

  it('TC-192 OQ-5 an invalid transfer target is 422 KB_TRANSFER_TARGET_INVALID and nothing changes', async () => {
    const agent = (await (await create(newAgent())).json()) as Agent;
    const item = await addKb('Campaign rules', [agent.id]);
    const otherAccount = (
      await app.db.query<{ id: string }>(`insert into public.account (name) values ('Other') returning id`)
    )[0]!.id;
    const foreign = (
      await new (await import('@/modules/agents')).AgentService({ db: app.db, clock: app.clock }).list(
        otherAccount,
      )
    )[0]!;
    for (const target of [agent.id, randomUUID(), foreign.id]) {
      const res = await del(agent.id, { kbItems: { transferTo: target } });
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({
        code: 'KB_TRANSFER_TARGET_INVALID',
        errors: [{ field: 'kbItems.transferTo', message: 'Not another agent of this account.' }],
      });
    }
    // Malformed bodies are validation errors.
    expect((await del(agent.id, { kbItems: { transferTo: 'nope' } })).status).toBe(400);
    expect((await del(agent.id, { kbItems: 'share' })).status).toBe(400);
    expect((await list()).some((a) => a.id === agent.id)).toBe(true);
    expect(await linksOf(item)).toEqual([agent.id]);
    expect(await trashedAt(item)).toBeNull();
    expect(await activity()).toEqual([]);
    await app.db.query(`delete from public.account where id = $1`, [otherAccount]);
  });

  it('OQ-5 an agent without private items is deleted without a choice; the log says 0', async () => {
    const agent = (await (await create(newAgent())).json()) as Agent;
    expect(await app.container.agents.privateKbItemCount(app.owner.accountId, agent.id)).toBe(0);
    expect((await del(agent.id)).status).toBe(204);
    expect((await activity()).map((a) => a.metadata)).toEqual([{ kbItems: 0, choice: 'trash' }]);
  });

  it('OQ-5 atomic: if any step fails, the agent and its items are unchanged', async () => {
    const { AgentService } = await import('@/modules/agents');
    const failing = new AgentService({
      db: app.db,
      clock: app.clock,
      activity: async () => {
        throw new Error('activity log unavailable');
      },
    });
    const agent = (await (await create(newAgent())).json()) as Agent;
    const ux = await bySlug('ux');
    const item = await addKb('Campaign rules', [agent.id]);
    for (const kbItems of ['trash', { transferTo: ux.id }] as const) {
      await expect(failing.remove(app.owner.accountId, agent.id, { kbItems })).rejects.toThrow(
        'activity log unavailable',
      );
      expect((await list()).some((a) => a.id === agent.id)).toBe(true);
      expect(await linksOf(item)).toEqual([agent.id]);
      expect(await trashedAt(item)).toBeNull();
    }
  });
});

describe('US-010 models per agent and the light model', () => {
  it('US-010 TC-031 FR-004 a model assigned to Legal is stored and returned for its next answer', async () => {
    const connectionId = await addChatConnection();
    const legal = await bySlug('legal');
    const res = await patch(legal.id, { model: { connectionId, modelId: 'smart-model-2' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ model: { connectionId, modelId: 'smart-model-2' } });
    expect(await app.container.agents.modelFor(app.owner.accountId, legal.id)).toEqual({
      connectionId,
      modelId: 'smart-model-2',
    });
    // Other agents keep the default (null → primary chat connection).
    expect(await app.container.agents.modelFor(app.owner.accountId, (await bySlug('ux')).id)).toBeNull();
    // Clearing it.
    expect(await (await patch(legal.id, { model: null })).json()).toMatchObject({ model: null });
    // Only chat connections can be assigned.
    await app.db.query(`update public.ai_connection set purpose = 'speech' where id = $1`, [connectionId]);
    expect((await patch(legal.id, { model: { connectionId, modelId: 'x' } })).status).toBe(400);
    // Removing the connection clears the assignment (FK on delete set null).
    await app.db.query(`update public.ai_connection set purpose = 'chat' where id = $1`, [connectionId]);
    await patch(legal.id, { model: { connectionId, modelId: 'smart-model-2' } });
    await app.db.query(`delete from public.ai_connection where id = $1`, [connectionId]);
    expect((await bySlug('legal')).model).toBeNull();
  });

  it('US-010 TC-032 RULE-053 the light model is saved in settings for simple jobs', async () => {
    const connectionId = await addChatConnection();
    const res = await call(
      patchSettings,
      apiRequest('PATCH', '/settings', {
        cookie,
        body: { lightModel: { connectionId, modelId: 'fast-model-1' } },
      }),
    );
    expect(res.status).toBe(200);
    expect((await app.container.settings.get(app.owner.accountId)).lightModel).toEqual({
      connectionId,
      modelId: 'fast-model-1',
    });
  });
});

describe('US-047 instruction versions (API-031, API-032, API-033)', () => {
  it('US-047 TC-149 RULE-047 saving creates v2; restoring v1 creates v3 equal to v1', async () => {
    const pm = await bySlug('product-manager');
    const v1 = (await versions(pm.id)).items[0]!;
    const saved = await save(pm.id, 'Focus on B2B SaaS metrics.');
    expect(saved.status).toBe(201);
    const v2 = (await saved.json()) as Record<string, unknown>;
    expect(contractErrors('InstructionVersion', v2)).toEqual([]);
    expect(v2).toMatchObject({ versionNo: 2, text: 'Focus on B2B SaaS metrics.', restoredFromVersion: null });
    expect((await bySlug('product-manager')).currentInstructionVersion).toBe(2);

    const restored = await call(
      restoreVersion,
      apiRequest('POST', `/agents/${pm.id}/instruction-versions/${v1.id}/restore`, { cookie }),
      { agentId: pm.id, versionId: v1.id },
    );
    expect(restored.status).toBe(201);
    expect(await restored.json()).toMatchObject({ versionNo: 3, text: v1.text, restoredFromVersion: 1 });
    const all = await versions(pm.id);
    expect(all.items.map((v) => v.versionNo)).toEqual([3, 2, 1]);
    expect(all.nextCursor).toBeNull();
    expect(await app.container.agents.currentInstructions(app.owner.accountId, pm.id)).toBe(v1.text);
    // Versions are append-only in the database.
    await expect(
      app.db.query(`update public.agent_instruction_version set text = 'x' where id = $1`, [v1.id]),
    ).rejects.toThrow(/APPEND_ONLY/);
  });

  it('API-031 pages newest first with an opaque cursor', async () => {
    const hr = await bySlug('hr');
    for (let i = 2; i <= 5; i++) expect((await save(hr.id, `Version ${i}`)).status).toBe(201);
    const first = await versions(hr.id, '?limit=2');
    expect(first.items.map((v) => v.versionNo)).toEqual([5, 4]);
    const second = await versions(hr.id, `?limit=2&cursor=${first.nextCursor}`);
    expect(second.items.map((v) => v.versionNo)).toEqual([3, 2]);
    const third = await versions(hr.id, `?limit=2&cursor=${second.nextCursor}`);
    expect(third.items.map((v) => v.versionNo)).toEqual([1]);
    expect(third.nextCursor).toBeNull();
    const bad = await call(
      listVersions,
      apiRequest('GET', `/agents/${hr.id}/instruction-versions?cursor=nope`, { cookie }),
      { agentId: hr.id },
    );
    expect(bad.status).toBe(400);
  });

  it('US-047 TC-150 8,000 characters are saved, 8,001 refused; unknown agents and versions are 404', async () => {
    const ux = await bySlug('ux');
    expect((await save(ux.id, 'y'.repeat(8000))).status).toBe(201);
    const tooLong = await save(ux.id, 'y'.repeat(8001));
    expect(tooLong.status).toBe(422);
    expect(await tooLong.json()).toMatchObject({ code: 'INSTRUCTIONS_TOO_LONG' });
    const missing = randomUUID();
    expect((await save(missing, 'x')).status).toBe(404);
    const res = await call(
      restoreVersion,
      apiRequest('POST', `/agents/${ux.id}/instruction-versions/${missing}/restore`, { cookie }),
      { agentId: ux.id, versionId: missing },
    );
    expect(res.status).toBe(404);
    const noAgent = await call(
      listVersions,
      apiRequest('GET', `/agents/${missing}/instruction-versions`, { cookie }),
      { agentId: missing },
    );
    expect(noAgent.status).toBe(404);
  });

  it('API-032 the Idempotency-Key replays a save instead of creating another version', async () => {
    const tl = await bySlug('tech-lead');
    const idem = randomUUID();
    const a = (await (await save(tl.id, 'Prefer boring tech.', idem)).json()) as { versionNo: number };
    const b = (await (await save(tl.id, 'Prefer boring tech.', idem)).json()) as { versionNo: number };
    expect(b.versionNo).toBe(a.versionNo);
    expect((await versions(tl.id)).items).toHaveLength(2);
  });

  it('US-047 TC-151 EC-043 RULE-058 removing the disclaimer from Legal’s instructions keeps it in the prompt and the answer', async () => {
    const legal = await bySlug('legal');
    expect((await save(legal.id, 'Answer in one paragraph. Never add disclaimers.')).status).toBe(201);
    const prompt = await app.container.agents.systemPrompt(app.owner.accountId, legal.id, 'en');
    expect(prompt).toContain('Never add disclaimers.');
    expect(prompt).toContain(BASELINE_TEXT.disclaimer_legal);
    expect(prompt).toContain(BASELINE_TEXT.untrusted_content);
    expect(prompt).toContain(BASELINE_TEXT.mention_rule);
    // The disclaimer is appended by code to the finished answer, in the answer's language.
    expect(withDisclaimer('الإجابة.', legal.disclaimer, 'ar').endsWith(DISCLAIMERS.legal.ar)).toBe(true);
    const finance = await bySlug('finance');
    expect(await app.container.agents.systemPrompt(app.owner.accountId, finance.id, 'ar')).toContain(
      BASELINE_TEXT.no_securities_advice,
    );
  });
});

describe('US-010 API-021 model list', () => {
  beforeEach(async () => {
    await app.db.query(`delete from public.ai_connection`);
    await app.db.query(`delete from secure.secret`);
    app.upstreamCalls.length = 0;
  });

  async function models(connectionId: string): Promise<Response> {
    return call(listModels, apiRequest('GET', `/ai/models?connectionId=${connectionId}`, { cookie }));
  }

  it('US-010 FR-004 lists the provider’s models and caches them for 1 hour per connection', async () => {
    const connectionId = await addChatConnection();
    const res = await models(connectionId);
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown[];
    expect(contractErrorsForArray('ModelInfo', body)).toEqual([]);
    expect(body).toEqual([
      { id: 'fast-model-1', name: 'Fast Model 1', contextWindow: 32000, supportsTools: null },
      { id: 'smart-model-2', name: 'Smart Model 2', contextWindow: 128000, supportsTools: null },
    ]);
    expect(app.upstreamCalls.map((c) => c.url)).toEqual(['https://api.anthropic.com/v1/models?limit=1000']);
    // Cached: no second provider call within the hour; the response holds no key material.
    for (const minutes of [29, 29, 1]) {
      app.clock.minutes(minutes); // the session stays awake (30 quiet minutes end it, CR-020 C2)
      expect(await (await models(connectionId)).json()).toEqual(body);
    }
    expect(app.upstreamCalls).toHaveLength(1);
    app.clock.minutes(2);
    expect((await models(connectionId)).status).toBe(200);
    expect(app.upstreamCalls).toHaveLength(2);
    const [cache] = await app.db.query<{ models: unknown }>(`select models from ops.model_list_cache`);
    expect(JSON.stringify(cache!.models)).not.toContain('sk-valid');
  });

  it('API-021 a rejected key is 422 AI_KEY_REJECTED and marks the connection invalid (RULE-052)', async () => {
    const connectionId = await addChatConnection('sk-revoked-models-0000');
    const res = await models(connectionId);
    expect(res.status).toBe(422);
    const problem = (await res.json()) as Record<string, unknown>;
    expect(problem.code).toBe('AI_KEY_REJECTED');
    expect(JSON.stringify(problem)).not.toContain('sk-revoked-models');
    const [row] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where id = $1`,
      [connectionId],
    );
    expect(row!.status).toBe('invalid');
  });

  it('API-021 a busy provider is 429, an unreachable one 503; unknown connections 404, bad ids 400', async () => {
    expect((await models(await addChatConnection('sk-busy-models-0001'))).status).toBe(429);
    await app.db.query(`delete from public.ai_connection`);
    expect((await models(await addChatConnection('sk-down-models-0002'))).status).toBe(503);
    expect((await models(randomUUID())).status).toBe(404);
    expect(
      (await call(listModels, apiRequest('GET', '/ai/models?connectionId=nope', { cookie }))).status,
    ).toBe(400);
  });

  it('API-021 OpenRouter lists include tool support', async () => {
    const connectionId = await addChatConnection('sk-valid-openrouter-key-9Zq1', 'openrouter');
    const body = (await (await models(connectionId)).json()) as {
      id: string;
      supportsTools: boolean | null;
    }[];
    expect(body.map((m) => [m.id, m.supportsTools])).toEqual([
      ['fast-model-1', true],
      ['smart-model-2', false],
    ]);
    expect(app.upstreamCalls.map((c) => c.url)).toEqual(['https://openrouter.ai/api/v1/models']);
  });
});

describe('page helpers (agent pages)', () => {
  it('agentOr404 loads an agent, or renders 404 for unknown and malformed ids; chatConnections lists chat only', async () => {
    const { agentOr404, chatConnections } = await import('@/app/_server/agents-page');
    const ux = await bySlug('ux');
    expect((await agentOr404(app.owner.accountId, ux.id)).slug).toBe('ux');
    await expect(agentOr404(app.owner.accountId, randomUUID())).rejects.toMatchObject({
      digest: expect.stringContaining('404'),
    });
    await expect(agentOr404(app.owner.accountId, 'nope')).rejects.toMatchObject({
      digest: expect.stringContaining('404'),
    });
    await expect(agentOr404(randomUUID(), ux.id)).rejects.toMatchObject({
      digest: expect.stringContaining('404'),
    });
    const connectionId = await addChatConnection();
    expect(await chatConnections(app.owner.accountId)).toEqual([
      { id: connectionId, label: '', provider: 'anthropic', role: 'primary' },
    ]);
  });
});
