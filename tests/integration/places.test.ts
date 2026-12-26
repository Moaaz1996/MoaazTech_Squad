import { GET as activityLog } from '@/app/api/v1/activity-log/route';
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listInvitations, POST as invite } from '@/app/api/v1/account/invitations/route';
import { DELETE as cancelInvitation } from '@/app/api/v1/account/invitations/[invitationId]/route';
import { DELETE as removeMember } from '@/app/api/v1/account/members/[userId]/route';
import { POST as acceptOwnership } from '@/app/api/v1/account/ownership-transfer/accept/route';
import { PATCH as patchPlace } from '@/app/api/v1/account/places/[placeId]/route';
import { GET as listPlaces } from '@/app/api/v1/account/places/route';
import { PUT as changeSubscription } from '@/app/api/v1/admin/accounts/[accountId]/subscription/route';
import { PATCH as patchPlan } from '@/app/api/v1/admin/plans/[planId]/route';
import { GET as listPlans, POST as createPlan } from '@/app/api/v1/admin/plans/route';
import { POST as createTask } from '@/app/api/v1/scheduled-tasks/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { createKeyring } from '@/lib/crypto/envelope';
import { sha256Hex } from '@/lib/crypto/hash';
import { withAccountContext } from '@/lib/db/context';
import { ModelGateway } from '@/modules/ai';

import { FakeModels } from '../support/fake-models';
import { createFakeFetch } from '../support/fake-upstream';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedAccount, seedMember, seedOrganization } from './support/db';
import { connectAi } from './support/slice7';
import {
  auditLog,
  invitationLink,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/**
 * CR-021, CR-026 (US-137, US-154; FR-153, FR-173; RULE-138, RULE-157): the places of a team, the limits its owner divides,
 * and the plan the staff give.
 */

type Body = Record<string, unknown>;
interface Place {
  id: string;
  state: string;
  userId: string | null;
  invitationId: string | null;
  tokenLimit: number | null;
  parts: Numbers;
  setByHand: { platformSearches: boolean; activeTasks: boolean };
  used: Numbers & { tokens: number };
}
interface Numbers {
  platformSearches: number;
  activeTasks: number;
}
interface Person {
  userId: string;
  cookie: string;
}

let app: TestApp;
let staffOwner: StaffPerson;
let manager: StaffPerson;
let team: string;
let sara: Person;
/** Later the person who took over the place of Ali. */
let ali: Person;
let mona: Person;
let teamPlan: string;

const json = async <T = Body>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const refusal = async (res: Response) => `${res.status} ${((await res.json()) as Body).code as string}`;

async function sessionOf(userId: string, accountId: string): Promise<Person> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [accountId, userId, sha256Hex(token), app.clock.now()],
  );
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}
const request = (who: Person, method: string, url: string, body?: unknown, account = team) =>
  apiRequest(method, url, {
    cookie: who.cookie,
    account,
    body,
    headers: { 'idempotency-key': randomUUID() },
  });
const overview = async (who = sara) =>
  json<{ items: Place[]; team: { limits: Numbers; used: Numbers } | null }>(
    await call(listPlaces, request(who, 'GET', '/account/places')),
  );
const places = async (who = sara) => (await overview(who)).items;
/** The parts of the searches, the biggest first. */
const searches = async () => (await places()).map((p) => p.parts.platformSearches).sort((a, b) => b - a);
const placeOf = async (who: Person) => (await places()).find((p) => p.userId === who.userId)!;
const setLimits = (who: Person, placeId: string, body: Body, account = team) =>
  call(patchPlace, request(who, 'PATCH', `/account/places/${placeId}`, body, account), { placeId });
const send = (who: Person, email: string) =>
  call(invite, request(who, 'POST', '/account/invitations', { email, role: 'member' }));
const staffCall = (
  handler: Parameters<typeof call>[0],
  method: string,
  url: string,
  params: Record<string, string>,
  body: Body,
  who = staffOwner,
) =>
  call(
    handler,
    staffRequest(method, url, {
      cookie: who.cookie,
      body: { ...(url.startsWith('/admin/plans') ? {} : { reason: 'Agreed' }), ...body }, // RULE-163: no reason for a plan
    }),
    params,
  );
const give = (accountId: string, body: Body, who = staffOwner) =>
  staffCall(changeSubscription, 'PUT', `/admin/accounts/${accountId}/subscription`, { accountId }, body, who);
const LIMITS = {
  seatLimit: 4,
  enabledAgentLimit: 10,
  invitationsPerDay: 50,
  storageQuotaBytes: 0,
  activeTaskLimit: 8,
  platformSearchMonthlyLimit: 1200,
  monthlyTokenLimit: null as number | null,
};
/** RULE-159: a paid plan has a price, and is given for a period at the price that was shown. */
const PRICES = { month: 5000, year: 50_000 };
const MONTH = { period: 'month', expectedPriceMinor: 5000 };
const ALL_AGENTS = { all: true, agentIds: [] };
const newPlan = (body: Body, who = staffOwner) =>
  staffCall(
    createPlan,
    'POST',
    '/admin/plans',
    {},
    {
      nameEn: 'Pro',
      nameAr: 'برو',
      kind: 'paid',
      limits: LIMITS,
      agents: ALL_AGENTS,
      prices: PRICES,
      ...body,
    },
    who,
  );
const changePlan = async (limits: Partial<typeof LIMITS>) =>
  json(
    await staffCall(
      patchPlan,
      'PATCH',
      `/admin/plans/${teamPlan}`,
      { planId: teamPlan },
      { limits: { ...LIMITS, ...limits } },
    ),
  );
const planId = async (body: Body) => (await json<{ id: string }>(await newPlan(body), 201)).id;

/** One answer of a model for this person: 10 tokens in and `out` tokens out. */
const models = new FakeModels();
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
function ask(who: Person, accountId = team) {
  return withAccountContext({ accountId, userId: who.userId, actor: 'member' }, () =>
    new ModelGateway({
      db: app.container.db,
      keyring: keyring,
      clock: app.clock,
      fetch: createFakeFetch([]),
      modelFactory: models.factory,
    }).stream({
      accountId,
      agentId: null,
      jobKind: 'test',
      preferred: null,
      system: 'Test.',
      messages: [{ role: 'user', content: 'hello' }],
    }),
  );
}
const used = (who: Person, tokens: number) =>
  app.db.query(
    `insert into public.account_place_usage as u (place_id, account_id, period_start, tokens)
     select l.id, l.account_id, date_trunc('month', $3::timestamptz at time zone 'UTC')::date, $2 from public.account_place l
     where l.user_id = $1 and l.closed_at is null
     on conflict (place_id, period_start) do update set tokens = excluded.tokens`,
    [who.userId, tokens, app.clock.now()],
  );

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  staffOwner = await setUpOwner(app);
  const email = 'manager.places@example.test';
  manager = await setUpStaff(
    app,
    email,
    await invitationLink(app, email, ['accounts.view', 'accounts.limits']),
  );
  teamPlan = await planId({ accountType: 'organization', nameEn: 'Team of four' });
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  await json(await give(team, { planId: teamPlan, ...MONTH }));
  sara = await sessionOf(app.owner.userId, team);
  ali = await sessionOf(await seedMember(app.pg, team, 'ali@example.test'), team);
  mona = await sessionOf(await seedMember(app.pg, team, 'mona@example.test', 'admin'), team);
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  models.reset();
});

describe('TC-502 no member without a place (EC-257)', () => {
  it('US-137 RULE-139 every member has one place, the rest is free', async () => {
    const all = await places();
    for (const place of all) expect(contractErrors('Place', place)).toEqual([]);
    expect(all.map((p) => p.state)).toEqual(['member', 'member', 'member', 'free']);
    expect(new Set(all.slice(0, 3).map((p) => p.userId))).toEqual(
      new Set([sara.userId, ali.userId, mona.userId]),
    );
  });

  it('TC-502 EC-257 two invitations for the last place: one is sent; cancelled, the place is free again', async () => {
    const both = await Promise.all([send(sara, 'a@example.test'), send(mona, 'b@example.test')]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    const { items } = await json<{ items: { id: string }[] }>(
      await call(listInvitations, request(sara, 'GET', '/account/invitations')),
    );
    const invitationId = items[0]!.id;
    expect((await places()).at(-1)).toMatchObject({ state: 'invited', invitationId });
    await call(cancelInvitation, request(sara, 'DELETE', `/account/invitations/${invitationId}`), {
      invitationId,
    });
    expect((await places()).at(-1)).toMatchObject({ state: 'free', invitationId: null });
  });
});

describe('TC-535 the team owner divides the limits (RULE-157)', () => {
  const equal = { searchPart: null, taskPart: null };

  it('US-154 EC-308 everybody starts with an equal part; an uneven rest goes to people first', async () => {
    const res = await call(listPlaces, request(sara, 'GET', '/account/places'));
    const body = await json(res);
    expect(contractErrors('PlaceList', body)).toEqual([]);
    expect(body.team).toEqual({
      limits: { platformSearches: 1200, activeTasks: 8 },
      used: { platformSearches: 0, activeTasks: 0 },
    });
    expect((await places()).map((p) => p.parts)).toEqual(
      Array.from({ length: 4 }, () => ({ platformSearches: 300, activeTasks: 2 })),
    );
    await changePlan({ platformSearchMonthlyLimit: 1202, activeTaskLimit: 3 });
    expect(await searches()).toEqual([301, 301, 300, 300]);
    expect((await places()).map((p) => p.parts.activeTasks)).toEqual([1, 1, 1, 0]);
    await changePlan({});
  });

  it('US-154 a part by hand; the others share the rest, and what is missing in the request stays', async () => {
    const { id } = await placeOf(sara);
    const place = await json<Place>(await setLimits(sara, id, { searchPart: 600 }));
    expect(contractErrors('Place', place)).toEqual([]);
    expect(place).toMatchObject({
      parts: { platformSearches: 600, activeTasks: 2 },
      setByHand: { platformSearches: true, activeTasks: false },
    });
    expect(await searches()).toEqual([600, 200, 200, 200]);
    await json(await setLimits(sara, id, { tokenLimit: 5000 }));
    expect(await placeOf(sara)).toMatchObject({ tokenLimit: 5000, parts: { platformSearches: 600 } });
    const { items } = await json<{ items: { event: string }[] }>(
      await call(activityLog, request(sara, 'GET', '/activity-log')),
    );
    expect(items.map((i) => i.event)).toContain('place_changed');
    await json(await setLimits(sara, id, { ...equal, tokenLimit: null }));
    expect(await searches()).toEqual([300, 300, 300, 300]);
  });

  it('EC-307 never above the total, with what is left in the answer, also for two changes at once', async () => {
    const [first, second] = await places();
    await json(await setLimits(sara, first!.id, { searchPart: 600, taskPart: 8 }));
    const tooMuch = await setLimits(sara, second!.id, { searchPart: 601 });
    expect(tooMuch.status).toBe(400);
    expect(await tooMuch.json()).toMatchObject({
      code: 'VALIDATION_FAILED',
      detail: expect.stringContaining('600') as string,
      errors: [{ field: 'searchPart' }],
    });
    expect((await setLimits(sara, second!.id, { taskPart: 1 })).status).toBe(400);
    await json(await setLimits(sara, first!.id, equal));
    const both = await Promise.all([first!, second!].map((p) => setLimits(sara, p.id, { searchPart: 700 })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await searches()).reduce((a, b) => a + b, 0)).toBe(1200);
    for (const place of [first!, second!]) await json(await setLimits(sara, place.id, equal));
    for (const wrong of [{}, { searchPart: -1 }, { taskPart: 1.5 }, { tokenLimit: 0 }, { limit: 5 }])
      expect(await refusal(await setLimits(sara, first!.id, wrong))).toBe('400 VALIDATION_FAILED');
  });

  it('EC-311 everything given by hand: the next person has 0 until the owner changes it', async () => {
    const all = await places();
    for (const place of all.slice(0, 3))
      await json(await setLimits(sara, place.id, { searchPart: 400, taskPart: 0 }));
    expect(await searches()).toEqual([400, 400, 400, 0]);
    await json(await send(sara, 'zero@example.test'), 201);
    const invited = (await places()).at(-1)!;
    expect(invited).toMatchObject({ state: 'invited', parts: { platformSearches: 0, activeTasks: 8 } });
    await call(cancelInvitation, request(sara, 'DELETE', `/account/invitations/${invited.invitationId}`), {
      invitationId: invited.invitationId!,
    });
    for (const place of all) await json(await setLimits(sara, place.id, equal));
  });
});

describe('TC-503 the limits belong to each place and stay with it', () => {
  it('EC-259 AI tokens: only the person at the limit is stopped, before anything is sent', async () => {
    await connectAi(app, team);
    expect(await ask(ali)).toMatchObject({ status: 'complete' });
    const place = await placeOf(ali);
    expect(place.used.tokens).toBeGreaterThan(0);
    await json(await setLimits(sara, place.id, { tokenLimit: 1000 }));
    await used(ali, 1000);
    const calls = models.calls.length;
    expect(await ask(ali)).toMatchObject({ status: 'failed', code: 'TOKEN_LIMIT_REACHED', attempts: 0 });
    expect(models.calls).toHaveLength(calls);
    expect(await ask(mona)).toMatchObject({ status: 'complete' });
  });

  it('EC-258 the next person on the place has only the rest, until the next month', async () => {
    const before = await placeOf(ali);
    await call(removeMember, request(sara, 'DELETE', `/account/members/${ali.userId}`), {
      userId: ali.userId,
    });
    expect((await places()).find((p) => p.id === before.id)).toMatchObject({
      state: 'free',
      userId: null,
      used: { tokens: 1000 },
    });
    // Two people join and fill the team; one of them gets the place that is used up.
    await seedMember(app.pg, team, 'nora@example.test');
    await seedMember(app.pg, team, 'omar@example.test');
    const next = (await places()).find((p) => p.id === before.id)!;
    expect(next.state).toBe('member');
    ali = await sessionOf(next.userId!, team);
    expect(await ask(ali)).toMatchObject({ code: 'TOKEN_LIMIT_REACHED' });
    // The next month: what was used belongs to the month before.
    await app.db.query(
      `update public.account_place_usage set period_start = (period_start - interval '1 month')::date where account_id = $1`,
      [team],
    );
    expect(await ask(ali)).toMatchObject({ status: 'complete' });
    expect((await placeOf(ali)).used.tokens).toBeLessThan(1000);
  });

  it('TC-536 tracking tasks: the own part, then the total of the team', async () => {
    await changePlan({ activeTaskLimit: 4 });
    const legal = (
      await app.db.query<{ id: string }>(
        `select id from public.agent where account_id = $1 and slug = 'legal'`,
        [team],
      )
    )[0]!.id;
    const task = (who: Person) =>
      call(
        createTask,
        request(who, 'POST', '/scheduled-tasks', {
          agentId: legal,
          topic: 'Rules',
          frequency: 'daily',
          localTime: '08:00',
          channels: [],
        }),
      );
    expect((await task(ali)).status).toBe(201);
    expect(await refusal(await task(ali))).toBe('422 TASK_LIMIT_REACHED');
    expect((await task(mona)).status).toBe(201);
    expect((await placeOf(ali)).used.activeTasks).toBe(1);

    // EC-309: a used part moves to Sara. The team stops at 4 in total, although her part has room.
    await json(await setLimits(sara, (await placeOf(ali)).id, { taskPart: 0 }));
    await json(await setLimits(sara, (await placeOf(mona)).id, { taskPart: 0 }));
    await json(await setLimits(sara, (await placeOf(sara)).id, { taskPart: 4 }));
    expect((await task(sara)).status).toBe(201);
    expect((await task(sara)).status).toBe(201);
    const full = await task(sara);
    expect(full.status).toBe(422);
    expect(await full.json()).toMatchObject({
      code: 'TASK_LIMIT_REACHED',
      detail: expect.stringContaining('team') as string,
    });
    expect((await overview()).team!.used.activeTasks).toBe(4);
    await app.db.query(`delete from public.scheduled_task where account_id = $1`, [team]);
  });

  it('EC-259 a token limit below the use stops this person at once; without a limit it goes on', async () => {
    const { id } = await placeOf(ali);
    await used(ali, 600);
    expect(await json(await setLimits(sara, id, { tokenLimit: 500 }))).toMatchObject({
      tokenLimit: 500,
      used: { tokens: 600 },
    });
    expect(await ask(ali)).toMatchObject({ code: 'TOKEN_LIMIT_REACHED' });
    await json(await setLimits(sara, id, { tokenLimit: null }));
    expect(await ask(ali)).toMatchObject({ status: 'complete' });
  });

  it('RULE-157 a personal plan can have a monthly token limit too', async () => {
    const lina = await seedAccount(app.pg, 'Lina', 'lina@example.test');
    const plan = await planId({
      accountType: 'individual',
      limits: { ...LIMITS, seatLimit: 1, monthlyTokenLimit: 5 },
    });
    await json(await give(lina.accountId, { planId: plan, ...MONTH }));
    await connectAi(app, lina.accountId);
    const person = { userId: lina.userId, cookie: '' };
    expect(await ask(person, lina.accountId)).toMatchObject({ status: 'complete' });
    expect(await ask(person, lina.accountId)).toMatchObject({ code: 'TOKEN_LIMIT_REACHED' });
  });
});

describe('TC-504 nobody sees or changes the place of another person', () => {
  it('a member reads the own place only; an admin sees all and changes no limit', async () => {
    const own = await places(ali);
    expect(own.map((p) => p.userId)).toEqual([ali.userId]);
    expect((await overview(ali)).team).toBeNull();
    const { id } = await placeOf(mona);
    expect(await refusal(await setLimits(ali, id, { searchPart: 10 }))).toBe('403 FORBIDDEN');
    expect(await refusal(await setLimits(mona, own[0]!.id, { searchPart: 10 }))).toBe('403 FORBIDDEN');
  });

  it('SEC RULE-118 the owner of another team does not find the place; a personal account has none', async () => {
    const other = await seedAccount(app.pg, 'Other', 'other@example.test');
    const beta = await seedOrganization(app.pg, other.userId, 'Beta Co', 'active');
    const stranger = await sessionOf(other.userId, beta);
    const { id } = await placeOf(ali);
    expect(await refusal(await setLimits(stranger, id, { searchPart: 1 }, beta))).toBe('404 NOT_FOUND');
    const alone = await sessionOf(other.userId, other.accountId);
    expect(
      await refusal(
        await call(listPlaces, request(alone, 'GET', '/account/places', undefined, other.accountId)),
      ),
    ).toBe('409 CONFLICT');
  });

  it('RULE-138 EC-263 one team for each person: the owner of a team cannot become the owner of another', async () => {
    const owner2 = await seedAccount(app.pg, 'Gamma', 'gamma@example.test');
    const gamma = await seedOrganization(app.pg, owner2.userId, 'Gamma Co', 'active');
    await app.db.query(
      `insert into public.membership (account_id, user_id, role, account_type) values ($1, $2, 'admin', 'organization')`,
      [gamma, sara.userId],
    );
    await app.db.query(
      `insert into public.ownership_transfer (account_id, from_user_id, to_user_id, created_at, expires_at)
       values ($1, $2, $3, $4::timestamptz, $4::timestamptz + interval '168 hours')`,
      [gamma, owner2.userId, sara.userId, app.clock.now()],
    );
    const there = await sessionOf(sara.userId, gamma);
    const accept = () =>
      call(acceptOwnership, request(there, 'POST', '/account/ownership-transfer/accept', undefined, gamma));
    expect(await refusal(await accept())).toBe('409 TEAM_ALREADY_OWNED');
    const [offer] = await app.db.query(
      `select 1 from public.ownership_transfer where account_id = $1 and accepted_at is null and cancelled_at is null`,
      [gamma],
    );
    expect(offer).toBeDefined(); // the offer stays open
  });
});

describe('US-127 API-207 the plan of an account', () => {
  it('RULE-132 gives a plan with an end; the owner is told and it is in the audit log', async () => {
    app.email.sent.length = 0;
    const endsAt = new Date(Date.now() + 60 * 86_400_000).toISOString();
    const body = await json(await give(team, { planId: teamPlan, ...MONTH, endsAt }, manager));
    expect(contractErrors('SubscriptionSummary', body)).toEqual([]);
    expect(body).toMatchObject({ status: 'active', live: true, planName: 'Team of four', endsAt });
    expect((await auditLog(app)).findLast((e) => e.action === 'subscription.change')).toMatchObject({
      target_account_id: team,
      reason: 'Agreed',
      after: { endsAt: expect.any(String) as string },
    });
    await app.settle();
    const [notice] = await app.db.query<{ title: string }>(
      `select title from public.notification where account_id = $1 and title like '%Team of four%' and title like '%until%'`,
      [team],
    );
    expect(notice).toBeDefined();
    const live = await app.db.query(
      `select 1 from public.account_subscription where account_id = $1 and status in ('trial', 'active')`,
      [team],
    );
    expect(live).toHaveLength(1);
  });

  it('SEC-079 a sub-admin gives paid plans with an end within 12 months, the platform owner any', async () => {
    const account = app.owner.accountId;
    const { items } = await json<{ items: { id: string; code: string }[] }>(
      await call(listPlans, staffRequest('GET', '/admin/plans', { cookie: staffOwner.cookie })),
    );
    const trial = items.find((p) => p.code === 'FI-001')!.id;
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    const far = new Date(Date.now() + 400 * 86_400_000).toISOString();
    expect(await refusal(await give(account, { planId: trial, endsAt: soon }, manager))).toBe(
      '403 FORBIDDEN',
    );
    expect(await refusal(await give(team, { planId: teamPlan, ...MONTH, endsAt: far }, manager))).toBe(
      '403 FORBIDDEN',
    );
    expect(await json(await give(account, { planId: trial }))).toMatchObject({ status: 'trial', live: true });
    // Not the kind of plan for this account, a day that is over, no reason.
    expect(await refusal(await give(account, { planId: teamPlan, ...MONTH }))).toBe('400 VALIDATION_FAILED');
    expect(await refusal(await give(team, { planId: trial }))).toBe('400 VALIDATION_FAILED');
    const past = new Date(Date.now() - 86_400_000).toISOString();
    expect(await refusal(await give(team, { planId: teamPlan, ...MONTH, endsAt: past }))).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await refusal(await give(team, { planId: teamPlan, ...MONTH, reason: ' ' }))).toBe(
      '422 REASON_REQUIRED',
    );
  });

  it('EC-217 a smaller team plan keeps everybody; a bigger one brings places back with their use', async () => {
    await changePlan({ seatLimit: 2 });
    expect((await places()).map((p) => p.state)).toEqual(['member', 'member', 'member', 'member']);
    expect(await refusal(await send(sara, 'late@example.test'))).toBe('422 SEAT_LIMIT_REACHED');
    await changePlan({ seatLimit: 6 });
    expect((await places()).map((p) => p.state).slice(4)).toEqual(['free', 'free']);
  });

  it('RULE-157 a team plan has totals and no token limit; there are no member plans', async () => {
    for (const wrong of [
      { accountType: 'member' },
      { accountType: 'organization', limits: { ...LIMITS, monthlyTokenLimit: 5 } },
      { accountType: 'organization', memberPlanId: teamPlan },
      { accountType: 'organization', agents: undefined },
    ])
      expect(await refusal(await newPlan(wrong)), JSON.stringify(wrong)).toBe('400 VALIDATION_FAILED');
  });
});

// Last: a tick also removes the sessions of the staff, whose clock is the real one.
describe('TC-536 the total becomes smaller', () => {
  it('TC-536 EC-310 a smaller total: equal parts again and one notice; with a bigger one parts by hand stay', async () => {
    const notices = () =>
      app.db.query<{ title: string }>(
        `select title from public.notification where account_id = $1 and owner_user_id = $2 and title = $3`,
        [team, sara.userId, 'Your team’s limits are shared in equal parts again'],
      );
    await changePlan({ seatLimit: 4 });
    await json(await setLimits(sara, (await placeOf(sara)).id, { searchPart: 1000, taskPart: null }));
    await changePlan({ platformSearchMonthlyLimit: 2000 });
    expect((await placeOf(sara)).parts.platformSearches).toBe(1000);
    await changePlan({ platformSearchMonthlyLimit: 800 });
    const all = await places();
    expect(await searches()).toEqual(all.map(() => 800 / all.length));
    await app.settle();
    expect(await notices()).toHaveLength(0); // the scheduler tells it
    for (let i = 0; i < 2; i++) await app.tick();
    expect(await notices()).toHaveLength(1);
  });
});
