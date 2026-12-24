import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as accountAgents } from '@/app/api/v1/admin/accounts/[accountId]/agents/route';
import { POST as swapAgents } from '@/app/api/v1/admin/accounts/[accountId]/agents/swap/route';
import { GET as listPlans, POST as createPlan } from '@/app/api/v1/admin/plans/route';
import { PATCH as patchPlan } from '@/app/api/v1/admin/plans/[planId]/route';
import { GET as listAgents } from '@/app/api/v1/agents/route';
import { GET as getAgent, PATCH as patchAgent } from '@/app/api/v1/agents/[agentId]/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import type { Agent } from '@/modules/agents';

import { addRestrictedAgent } from '../support/catalogue';
import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedAccount, seedMember } from './support/db';
import {
  auditLog,
  invitationLink,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-023: the agents of a plan (US-142, RULE-145), the customer's final choice (US-143, RULE-146), a swap by staff (US-145). */

let app: TestApp;
let owner: StaffPerson;
let swapper: StaffPerson;
let others: StaffPerson;
/** Catalogue ids by slug. */
let ids: Record<string, string>;

const LIMITS = {
  seatLimit: 1,
  enabledAgentLimit: 3,
  invitationsPerDay: 5,
  storageQuotaBytes: 1_000_000_000,
  activeTaskLimit: 5,
  platformSearchMonthlyLimit: 300,
};
const LIST = ['hr', 'legal', 'ux', 'finance'];

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
  swapper = await setUpStaff(
    app,
    'swapper@example.test',
    await invitationLink(app, 'swapper@example.test', ['accounts.view', 'accounts.agents']),
  );
  others = await setUpStaff(
    app,
    'others@example.test',
    await invitationLink(app, 'others@example.test', [
      'accounts.view',
      'members.view',
      'usage.view',
      'errors.view',
      'accounts.state',
      'accounts.limits',
      'catalogue.manage',
    ]),
  );
  const rows = await app.db.query<{ slug: string; id: string }>(
    `select slug, id from platform.catalogue_agent`,
  );
  ids = Object.fromEntries(rows.map((r) => [r.slug, r.id]));
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
});

interface Plan {
  id: string;
  code: string;
  isDefaultTrial: boolean;
  archivedAt: string | null;
  limits: typeof LIMITS;
  agents: { all: boolean; agentIds: string[] };
}
const json = async <T>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const refused = async (res: Response, status: number, code: string) =>
  expect((await json<{ code: string }>(res, status)).code).toBe(code);

const listOf = (...slugs: string[]) => ({ all: false, agentIds: slugs.map((s) => ids[s]!) });
const newPlan = (body: Record<string, unknown> = {}, who = owner) =>
  call(
    createPlan,
    staffRequest('POST', '/admin/plans', {
      cookie: who.cookie,
      body: {
        code: `p-${randomUUID().slice(0, 12)}`,
        nameEn: 'Starter',
        nameAr: 'البداية',
        kind: 'paid',
        accountType: 'individual',
        limits: LIMITS,
        agents: listOf(...LIST),
        reason: 'New offer',
        ...body,
      },
    }),
  );
const plan = async (slugs = LIST, enabledAgentLimit = 3, body: Record<string, unknown> = {}) =>
  json<Plan>(
    await newPlan({ agents: listOf(...slugs), limits: { ...LIMITS, enabledAgentLimit }, ...body }),
    201,
  );
const changePlan = (id: string, body: Record<string, unknown>, who = owner) =>
  call(
    patchPlan,
    staffRequest('PATCH', `/admin/plans/${id}`, { cookie: who.cookie, body: { reason: 'Change', ...body } }),
    { planId: id },
  );

/** A customer with their own session. */
interface Customer {
  accountId: string;
  cookie: string;
}
async function session(accountId: string, userId: string): Promise<Customer> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [accountId, userId, sha256Hex(token), app.clock.now()],
  );
  return { accountId, cookie: `${SESSION_COOKIE}=${token}` };
}
/** A new customer who starts on this plan. */
async function customerOn(planId: string): Promise<Customer> {
  const { accountId, userId } = await seedAccount(app.pg, 'Customer', `${randomUUID()}@example.test`);
  await app.db.query(`delete from public.account_subscription where account_id = $1`, [accountId]);
  await app.db.query(`update public.agent set enabled = false, chosen_at = null where account_id = $1`, [
    accountId,
  ]);
  await subscribe(accountId, planId);
  return session(accountId, userId);
}
/** The next plan of an account, as a payment will write it. */
async function subscribe(accountId: string, planId: string, status = 'active') {
  await app.db.query(
    `update public.account_subscription set status = 'expired', ends_at = now() where account_id = $1 and status in ('trial', 'active')`,
    [accountId],
  );
  await app.db.query(
    `insert into public.account_subscription (account_id, plan_id, status, live_since, reason, ends_at)
     values ($1, $2, $3, timestamptz '2000-01-01', 'test', case when $3 = 'trial' then now() + interval '14 days' end)`,
    [accountId, planId, status],
  );
}
const agentsOf = async (c: Customer) =>
  json<Agent[]>(
    await call(listAgents, apiRequest('GET', '/agents', { cookie: c.cookie, account: c.accountId })),
  );
const chosen = async (c: Customer) =>
  (await agentsOf(c)).filter((a) => a.chosen).map((a) => `${a.slug}${a.enabled ? '' : ' (off)'}`);
const rowId = async (c: Customer, slug: string) =>
  (
    await app.db.query<{ id: string }>(`select id from public.agent where account_id = $1 and slug = $2`, [
      c.accountId,
      slug,
    ])
  )[0]!.id;
const turn = async (c: Customer, slug: string, enabled = true) => {
  const agentId = await rowId(c, slug);
  return call(
    patchAgent,
    apiRequest('PATCH', `/agents/${agentId}`, { cookie: c.cookie, account: c.accountId, body: { enabled } }),
    { agentId },
  );
};
const choose = async (c: Customer, ...slugs: string[]) => {
  for (const slug of slugs) await json(await turn(c, slug));
};
const addTask = async (c: Customer, slug: string) => {
  const [task] = await app.db.query<{ id: string }>(
    `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time)
     values ($1, $2, 'News', 'daily', '09:00') returning id`,
    [c.accountId, await rowId(c, slug)],
  );
  return task!.id;
};
const taskStatus = async (id: string) =>
  (await app.db.query<{ status: string }>(`select status from public.scheduled_task where id = $1`, [id]))[0]!
    .status;

const refusals = async () => (await auditLog(app)).filter((a) => a.action === 'permission.refused').length;

describe('US-142 API-204 API-205 API-206 the agents of a plan', () => {
  it('TC-514 RULE-145 a plan with a list in its order and a number; audit entry; contract', async () => {
    const made = await plan();
    expect(contractErrors('Plan', made)).toEqual([]);
    expect(made.agents).toEqual(listOf(...LIST));
    const changed = await json<Plan>(
      await changePlan(made.id, { agents: listOf('ux', 'hr'), limits: { ...LIMITS, enabledAgentLimit: 9 } }),
    );
    expect(changed.agents).toEqual(listOf('ux', 'hr')); // EC-273: a number above the list is fine
    expect(changed.limits.enabledAgentLimit).toBe(9);
    const last = (await auditLog(app)).findLast((a) => a.action === 'plan.change')!;
    expect(last).toMatchObject({ action: 'plan.change', reason: 'Change' });
    expect(last.before).toMatchObject({ enabled_agent_limit: 3, agents: LIST });
    expect(last.after).toMatchObject({ enabled_agent_limit: 9, agents: ['ux', 'hr'] });
    const { items } = await json<{ items: Plan[] }>(
      await call(listPlans, staffRequest('GET', '/admin/plans', { cookie: owner.cookie })),
    );
    expect(contractErrorsForArray('Plan', items)).toEqual([]);
  });

  it('TC-514 EC-277 refused: an empty list, unknown or restricted agents, a used code, no reason', async () => {
    const secret = await addRestrictedAgent(app.db, app.owner.accountId, { slug: 'vip-only' });
    for (const agents of [
      { all: false, agentIds: [] },
      { all: true, agentIds: [ids.ux] },
      { all: false, agentIds: [ids.ux, ids.ux] },
      { all: false, agentIds: [randomUUID()] },
      { all: false, agentIds: [secret.catalogueId] },
    ]) {
      await refused(await newPlan({ agents }), 400, 'VALIDATION_FAILED');
    }
    await refused(
      await newPlan({ kind: 'trial', trialDays: 14, accountType: 'organization' }),
      400,
      'VALIDATION_FAILED',
    );
    await refused(await newPlan({ kind: 'trial' }), 400, 'VALIDATION_FAILED');
    await refused(await newPlan({ reason: '' }), 422, 'REASON_REQUIRED');
    await refused(await newPlan({ code: 'internal' }), 409, 'CONFLICT');
  });

  it('TC-514 RULE-115 only the platform owner: a sub-admin with every other permission is refused and logged', async () => {
    const { id } = await plan();
    const before = await refusals();
    await refused(await newPlan({}, others), 403, 'FORBIDDEN');
    await refused(await changePlan(id, { nameEn: 'Mine' }, others), 403, 'FORBIDDEN');
    expect(await refusals()).toBe(before + 2);
  });

  it('RULE-132 the default trial moves to another plan and is never lost', async () => {
    const { items } = await json<{ items: Plan[] }>(
      await call(listPlans, staffRequest('GET', '/admin/plans', { cookie: owner.cookie })),
    );
    const old = items.find((p) => p.isDefaultTrial)!;
    await refused(await changePlan(old.id, { isDefaultTrial: false }), 409, 'CONFLICT');
    await refused(await changePlan(old.id, { archived: true }), 409, 'CONFLICT');
    const next = await plan(LIST, 2, { kind: 'trial', trialDays: 7, isDefaultTrial: true });
    const defaults = await app.db.query<{ id: string }>(
      `select id from platform.plan where is_default_trial and account_type = 'individual'`,
    );
    expect(defaults).toEqual([{ id: next.id }]);
    await json(await changePlan(old.id, { isDefaultTrial: true }));
    const gone = await json<Plan>(await changePlan(next.id, { archived: true }));
    expect(gone.archivedAt).not.toBeNull();
  });
});

describe('US-143 RULE-146 the customer chooses up to the number, finally', () => {
  it('TC-515 three of four; off keeps the place', async () => {
    const c = await customerOn((await plan()).id);
    const first = await agentsOf(c);
    expect(contractErrorsForArray('Agent', first)).toEqual([]);
    // The plan's agents in its order; nothing about the others (EC-278), also not the Coordinator (RULE-148).
    expect(first.map((a) => [a.slug, a.enabled, a.chosen])).toEqual(LIST.map((slug) => [slug, false, false]));
    await choose(c, 'hr', 'legal', 'ux');
    await refused(await turn(c, 'finance'), 422, 'AGENT_LIMIT_REACHED');
    const task = await addTask(c, 'hr');
    await json(await turn(c, 'hr', false));
    expect(await taskStatus(task)).toBe('paused');
    expect(await chosen(c)).toEqual(['hr (off)', 'legal', 'ux']);
    await refused(await turn(c, 'finance'), 422, 'AGENT_LIMIT_REACHED');
    await json(await turn(c, 'hr'));
    expect(await chosen(c)).toEqual(['hr', 'legal', 'ux']);
  });

  it('TC-515 EC-276 two choices for the last place at the same moment: exactly one counts', async () => {
    const c = await customerOn((await plan(LIST, 1)).id);
    const answers = await Promise.all([turn(c, 'hr'), turn(c, 'ux')]);
    expect(answers.map((r) => r.status).sort()).toEqual([200, 422]);
    expect(await chosen(c)).toHaveLength(1);
  });

  it('TC-515 RULE-107 a member cannot choose; a plan whose number covers its list has all agents on', async () => {
    const all = await customerOn((await plan(['hr', 'ux'], 2)).id);
    expect(await chosen(all)).toEqual(['hr', 'ux']);
    const userId = await seedMember(app.pg, all.accountId, `${randomUUID()}@example.test`);
    const member = await session(all.accountId, userId);
    await refused(await turn(member, 'hr', false), 403, 'FORBIDDEN');
  });

  it('TC-516 EC-278 an agent outside the plan answers like an unknown one', async () => {
    const c = await customerOn((await plan(['hr', 'ux'], 1)).id);
    // A row that a former plan left behind.
    await app.db.query(`update public.account_subscription set plan_id = $2 where account_id = $1`, [
      c.accountId,
      (await plan(['legal', 'finance'], 1)).id,
    ]);
    const answers = await Promise.all(
      [await rowId(c, 'ux'), randomUUID()].map(async (agentId) => {
        const params = { agentId };
        const options = { cookie: c.cookie, account: c.accountId };
        const read = await call(getAgent, apiRequest('GET', `/agents/${agentId}`, options), params);
        const on = await call(
          patchAgent,
          apiRequest('PATCH', `/agents/${agentId}`, { ...options, body: { enabled: true } }),
          params,
        );
        return [read.status, ((await read.json()) as { code: string }).code, on.status];
      }),
    );
    expect(answers[0]).toEqual([404, 'NOT_FOUND', 404]);
    expect(answers[0]).toEqual(answers[1]);
    expect((await agentsOf(c)).map((a) => a.slug)).toEqual(['legal', 'finance']);
  });

  it('TC-517 EC-274 a chosen agent that leaves the list, or a lower number, takes nothing away', async () => {
    const p = await plan();
    const c = await customerOn(p.id);
    await choose(c, 'hr', 'legal', 'ux');
    await json(await changePlan(p.id, { agents: listOf('legal', 'finance', 'tech-lead') }));
    await json(await turn(c, 'hr', false));
    await json(await turn(c, 'hr'));
    await json(await changePlan(p.id, { limits: { ...LIMITS, enabledAgentLimit: 1 } }));
    expect((await chosen(c)).sort()).toEqual(['hr', 'legal', 'ux']);
    await refused(await turn(c, 'finance'), 422, 'AGENT_LIMIT_REACHED');
  });

  it('TC-517 EC-275 bigger plan: chosen stay and more can be chosen; smaller: the first chosen of its list stay', async () => {
    const c = await customerOn((await plan()).id);
    await choose(c, 'ux', 'hr', 'legal');
    await subscribe(c.accountId, (await plan([...LIST, 'tech-lead', 'product-manager'], 5)).id);
    expect((await chosen(c)).sort()).toEqual(['hr', 'legal', 'ux']);
    await choose(c, 'tech-lead', 'finance');
    await refused(await turn(c, 'product-manager'), 422, 'AGENT_LIMIT_REACHED');

    const kept = await addTask(c, 'hr');
    const lost = await addTask(c, 'tech-lead');
    const small = await plan(['hr', 'legal', 'finance'], 2);
    await subscribe(c.accountId, small.id);
    expect((await chosen(c)).sort()).toEqual(['hr', 'legal']);
    expect([await taskStatus(kept), await taskStatus(lost)]).toEqual(['active', 'paused']);
    // A renewal of the same plan changes nothing.
    await json(await turn(c, 'legal', false));
    await subscribe(c.accountId, small.id);
    expect((await chosen(c)).sort()).toEqual(['hr', 'legal (off)']);
  });

  it('TC-517 RULE-146 from the trial to the first paid plan the customer chooses once again', async () => {
    const c = await customerOn((await plan()).id);
    await subscribe(c.accountId, (await plan(LIST, 3, { kind: 'trial', trialDays: 14 })).id, 'trial');
    await app.db.query(`update public.agent set enabled = false, chosen_at = null where account_id = $1`, [
      c.accountId,
    ]);
    await choose(c, 'hr', 'ux');
    const paid = await plan(LIST, 2);
    await subscribe(c.accountId, paid.id);
    expect(await chosen(c)).toEqual([]);
    await choose(c, 'legal', 'finance');
    expect((await chosen(c)).sort()).toEqual(['finance', 'legal']);
  });

  it('TC-516 RULE-145 an extra agent for one account can be chosen by it and takes a place', async () => {
    const c = await customerOn((await plan(LIST, 2)).id);
    await addRestrictedAgent(app.db, c.accountId, { slug: 'bakery-coach', chosen: false });
    expect((await agentsOf(c)).map((a) => a.slug)).toContain('bakery-coach');
    await choose(c, 'bakery-coach', 'hr');
    await refused(await turn(c, 'ux'), 422, 'AGENT_LIMIT_REACHED');
    const other = await customerOn((await plan()).id);
    expect((await agentsOf(other)).map((a) => a.slug)).not.toContain('bakery-coach');
  });
});

describe('US-146 RULE-148 the Coordinator is an agent of the plan', () => {
  const WITH = ['coordinator', 'legal', 'finance', 'hr'];

  it('TC-522 EC-285 it is put in the list, counts as one agent and is chosen like the others', async () => {
    const p = await plan(WITH, 2);
    expect(p.agents).toEqual(listOf(...WITH));
    const c = await customerOn(p.id);
    expect((await agentsOf(c)).map((a) => [a.slug, a.enabled, a.chosen])).toEqual(
      WITH.map((slug) => [slug, false, false]),
    );
    await choose(c, 'coordinator', 'legal');
    await refused(await turn(c, 'hr'), 422, 'AGENT_LIMIT_REACHED');
    expect(await chosen(c)).toEqual(['coordinator', 'legal']);
    // Once chosen it stays on: reminders depend on it (RULE-067).
    await refused(await turn(c, 'coordinator', false), 422, 'COORDINATOR_CANNOT_BE_DISABLED');

    const without = await customerOn(p.id);
    await choose(without, 'legal', 'hr');
    await refused(await turn(without, 'coordinator'), 422, 'AGENT_LIMIT_REACHED');
    expect(await chosen(without)).toEqual(['legal', 'hr']);
  });

  it('TC-522 a plan without it, "all agents", and a number that covers the whole list', async () => {
    const outside = await customerOn((await plan(['legal', 'hr'], 2)).id);
    expect(await chosen(outside)).toEqual(['legal', 'hr']);
    const all = await customerOn((await plan([], 2, { agents: { all: true, agentIds: [] } })).id);
    expect((await agentsOf(all)).map((a) => a.slug)).toContain('coordinator');
    expect(await chosen(all)).toEqual([]);
    expect(await chosen(await customerOn((await plan(['coordinator', 'ux'], 2)).id))).toEqual([
      'coordinator',
      'ux',
    ]);
  });

  it('TC-524 EC-288 a smaller plan without it takes it away; a plan with it lets the customer choose it again', async () => {
    const big = await plan(WITH, 3);
    const c = await customerOn(big.id);
    await choose(c, 'coordinator', 'legal');
    await subscribe(c.accountId, (await plan(['legal', 'hr'], 1)).id);
    expect((await agentsOf(c)).map((a) => a.slug)).toEqual(['legal', 'hr']);
    expect(await chosen(c)).toEqual(['legal']);
    await subscribe(c.accountId, big.id);
    expect(await chosen(c)).toEqual(['legal']);
    await choose(c, 'coordinator');
    expect((await chosen(c)).sort()).toEqual(['coordinator', 'legal']);
  });
});

describe('US-145 API-245 API-246 staff swap a customer agent', () => {
  const agents = (c: Customer, who = owner) =>
    call(
      accountAgents,
      staffRequest('GET', `/admin/accounts/${c.accountId}/agents`, { cookie: who.cookie }),
      {
        accountId: c.accountId,
      },
    );
  const swap = (c: Customer, from: string, to: string, who = owner, reason = 'Asked by phone') =>
    call(
      swapAgents,
      staffRequest('POST', `/admin/accounts/${c.accountId}/agents/swap`, {
        cookie: who.cookie,
        body: { removeAgentId: ids[from] ?? from, addAgentId: ids[to] ?? to, reason },
      }),
      { accountId: c.accountId },
    );

  it('TC-521 the place moves in one step, tasks pause, chats stay, the owner is told, audit entry', async () => {
    const c = await customerOn((await plan()).id);
    await choose(c, 'hr', 'legal', 'ux');
    const task = await addTask(c, 'hr');
    const before = await json<Record<string, unknown>>(await agents(c, swapper));
    expect(contractErrors('AccountAgents', before)).toEqual([]);
    expect(before).toMatchObject({ limit: 3, available: [{ agentId: ids.finance }] });

    app.email.sent.length = 0;
    const after = await json<{ chosen: { agentId: string }[]; available: { agentId: string }[] }>(
      await swap(c, 'hr', 'finance', swapper),
    );
    expect(contractErrors('AccountAgents', after)).toEqual([]);
    expect(after.chosen.map((a) => a.agentId).sort()).toEqual([ids.finance, ids.legal, ids.ux].sort());
    expect(after.available.map((a) => a.agentId)).toEqual([ids.hr]);
    expect((await chosen(c)).sort()).toEqual(['finance', 'legal', 'ux']);
    expect(await taskStatus(task)).toBe('paused');
    await refused(await turn(c, 'hr'), 422, 'AGENT_LIMIT_REACHED');
    await app.settle();
    const told = await app.db.query<{ title: string; link: string }>(
      `select title, link from public.notification where account_id = $1`,
      [c.accountId],
    );
    expect(told).toEqual([
      { title: 'تم استبدال أحد وكلائك: المالية بدلًا من الموارد البشرية', link: '/agents' },
    ]);
    const entry = (await auditLog(app)).findLast((a) => a.action === 'account.agent_swap')!;
    expect(entry).toMatchObject({
      target_account_id: c.accountId,
      before: { agent: 'hr' },
      after: { agent: 'finance' },
      reason: 'Asked by phone',
    });
    // The other way round, by the platform owner.
    await json(await swap(c, 'finance', 'hr'));
    expect((await chosen(c)).sort()).toEqual(['hr', 'legal', 'ux']);
  });

  it('TC-522 RULE-148 the Coordinator is swapped like every other agent', async () => {
    const c = await customerOn((await plan(['coordinator', 'legal', 'hr'], 2)).id);
    await choose(c, 'legal', 'hr');
    await json(await swap(c, 'hr', 'coordinator'));
    expect((await chosen(c)).sort()).toEqual(['coordinator', 'legal']);
    await json(await swap(c, 'coordinator', 'hr'));
    expect((await chosen(c)).sort()).toEqual(['hr', 'legal']);
  });

  it('TC-521 EC-284 refused: no reason, outside the plan, already chosen, not chosen, unknown', async () => {
    const c = await customerOn((await plan()).id);
    await choose(c, 'hr', 'legal');
    await refused(await swap(c, 'hr', 'ux', owner, ' '), 422, 'REASON_REQUIRED');
    for (const [from, to] of [
      ['hr', 'tech-lead'],
      ['hr', 'legal'],
      ['ux', 'finance'],
      ['hr', 'coordinator'],
      ['coordinator', 'ux'],
      ['hr', randomUUID()],
      ['hr', 'hr'],
    ] as const) {
      await refused(await swap(c, from, to), 409, 'CONFLICT');
    }
    await refused(await swap({ ...c, accountId: randomUUID() }, 'hr', 'ux'), 404, 'NOT_FOUND');
    expect(await chosen(c)).toEqual(['hr', 'legal']);
  });

  it('TC-521 RULE-115 without the permission: refused and logged, also for a customer session', async () => {
    const c = await customerOn((await plan()).id);
    await choose(c, 'hr');
    const before = await refusals();
    await refused(await agents(c, others), 403, 'FORBIDDEN');
    await refused(await swap(c, 'hr', 'ux', others), 403, 'FORBIDDEN');
    expect(await refusals()).toBe(before + 2);
    await refused(await swap(c, 'hr', 'ux', { ...owner, cookie: c.cookie }), 401, 'UNAUTHENTICATED');
    expect(await chosen(c)).toEqual(['hr']);
  });
});
