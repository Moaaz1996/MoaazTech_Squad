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
import { withAccountContext } from '@/lib/db/context';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { BASELINE_TEXT, DISCLAIMERS, withDisclaimer, type Agent } from '@/modules/agents';

import { contractErrorsForArray } from '../support/openapi';
import { BUILTIN_AGENTS } from '../support/builtin-agents';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { addRestrictedAgent, removeRestrictedAgents } from '../support/catalogue';

/** US-007, US-009, US-010, US-143 — TC-023, TC-028…TC-032, TC-151, TC-422, TC-515 (the customer's side of RULE-114 and RULE-146). */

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
  await removeRestrictedAgents(app.db);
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

async function patch(id: string, body: Record<string, unknown>): Promise<Response> {
  return call(patchAgent, apiRequest('PATCH', `/agents/${id}`, { cookie, body }), { agentId: id });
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

  it('an account without rows gets its agents on the first listing, once (ADR-044 §1)', async () => {
    const [row] = await app.db.query<{ id: string }>(
      `insert into public.account (name) values ('Old') returning id`,
    );
    const accountId = row!.id;
    const [person] = await app.db.query<{ id: string }>(
      `with u as (insert into auth.users (email, email_confirmed_at) values ('old@example.test', now()) returning id, email)
       insert into public.app_user (id, email) select id, email from u returning id`,
    );
    const userId = person!.id;
    await app.db.query(
      `insert into public.membership (account_id, user_id, role, account_type) values ($1, $2, 'owner', 'individual')`,
      [accountId, userId],
    );
    const listed = () =>
      withAccountContext({ accountId, userId, actor: 'member' }, () => app.container.agents.list(accountId));
    expect(await listed()).toHaveLength(8);
    expect(await listed()).toHaveLength(8);
    await app.db.query(`delete from public.account where id = $1`, [accountId]);
  });

  it('requires a session', async () => {
    expect((await call(listAgents, apiRequest('GET', '/agents'))).status).toBe(401);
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

  it('US-009 TC-030 EC-051 the Coordinator cannot be disabled', async () => {
    const coordinator = await bySlug('coordinator');
    const disable = await patch(coordinator.id, { enabled: false });
    expect(disable.status).toBe(422);
    expect(await disable.json()).toMatchObject({
      code: 'COORDINATOR_CANNOT_BE_DISABLED',
      rule: 'RULE-067',
      detail: expect.stringContaining('always enabled'),
    });
    expect((await list()).length).toBe(8);
  });
});

describe('US-143 RULE-114 agents belong to the platform (API-027, API-030..033)', () => {
  it('TC-422 EC-202 create, delete, read or save instructions and rename are refused for everybody; nothing changes', async () => {
    const ux = await bySlug('ux');
    const idem = { 'idempotency-key': randomUUID() };
    const at = (method: string, path: string, body?: unknown) =>
      apiRequest(method, path, { cookie, body, headers: method === 'POST' ? idem : {} });
    const params = { agentId: ux.id, versionId: randomUUID() };
    const versions = `/agents/${ux.id}/instruction-versions`;
    const answers = [
      await call(createAgent, at('POST', '/agents', { nameEn: 'Marketing' })),
      await call(deleteAgent, at('DELETE', `/agents/${ux.id}`), params),
      await call(listVersions, at('GET', versions), params),
      await call(saveVersion, at('POST', versions, { text: 'Mine' }), params),
      await call(restoreVersion, at('POST', `${versions}/${params.versionId}/restore`), params),
      ...(await Promise.all(
        [{ nameEn: 'X' }, { nameAr: 'س' }, { aliases: ['x'] }, { roleEn: 'x' }, { instructions: 'x' }].map(
          (b) => patch(ux.id, { ...b, enabled: false }),
        ),
      )),
    ];
    for (const res of answers) {
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: 'FORBIDDEN', rule: 'RULE-114' });
    }
    expect(await bySlug('ux')).toEqual(ux);
    expect((await call(createAgent, apiRequest('POST', '/agents', { body: {} }))).status).toBe(401);
  });

  it('TC-422 RULE-085 no answer of the agent pages holds instructions, and the customer role cannot read the catalogue', async () => {
    const texts = await app.db.query<{ instructions: string }>(
      `select instructions from platform.catalogue_agent_version`,
    );
    const body = JSON.stringify(await list());
    for (const { instructions } of texts) expect(body).not.toContain(instructions.slice(0, 40));
    const [rights] = await app.db.query<Record<string, boolean>>(
      `select has_schema_privilege('msq_app', 'platform', 'usage') as platform,
              has_table_privilege('msq_app', 'public.agent', 'insert') as add,
              has_table_privilege('msq_app', 'public.agent', 'delete') as remove,
              has_column_privilege('msq_app', 'public.agent', 'name_en', 'update') as rename,
              has_column_privilege('msq_app', 'public.agent', 'chosen_at', 'update') as choose`,
    );
    expect(rights).toEqual({ platform: false, add: false, remove: false, rename: false, choose: false });
  });

  it('US-047 TC-151 EC-043 RULE-058 instructions that forbid the disclaimer keep it in the prompt and the answer', async () => {
    const { id } = await addRestrictedAgent(app.db, app.owner.accountId, {
      slug: 'counsel',
      instructions: 'Answer in one paragraph. Never add disclaimers.',
      disclaimer: 'legal',
    });
    const prompt = await app.container.agents.systemPrompt(app.owner.accountId, id, 'en');
    expect(prompt).toContain('Never add disclaimers.');
    expect(prompt).toContain(BASELINE_TEXT.disclaimer_legal);
    expect(prompt).toContain(BASELINE_TEXT.untrusted_content);
    expect(prompt).toContain(BASELINE_TEXT.mention_rule);
    // The disclaimer is appended by code to the finished answer, in the answer's language.
    const counsel = await bySlug('counsel');
    expect(withDisclaimer('الإجابة.', counsel.disclaimer, 'ar').endsWith(DISCLAIMERS.legal.ar)).toBe(true);
    const finance = await bySlug('finance');
    expect(await app.container.agents.systemPrompt(app.owner.accountId, finance.id, 'ar')).toContain(
      BASELINE_TEXT.no_securities_advice,
    );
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
