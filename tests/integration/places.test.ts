import { GET as activityLog } from '@/app/api/v1/activity-log/route';
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listInvitations, POST as invite } from '@/app/api/v1/account/invitations/route';
import { DELETE as cancelInvitation } from '@/app/api/v1/account/invitations/[invitationId]/route';
import { DELETE as removeMember } from '@/app/api/v1/account/members/[userId]/route';
import { POST as acceptOwnership } from '@/app/api/v1/account/ownership-transfer/accept/route';
import { PATCH as patchPlace } from '@/app/api/v1/account/places/[placeId]/route';
import { GET as listPlaces } from '@/app/api/v1/account/places/route';
import { PUT as changePlaces } from '@/app/api/v1/admin/accounts/[accountId]/places/route';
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

/** CR-021 (US-137, FR-153; RULE-138, RULE-139): the places of a team, their limits, and the plan the staff give. */

type Body = Record<string, unknown>;
interface Place {
  id: string;
  memberPlanId: string;
  planName: string;
  state: string;
  userId: string | null;
  invitationId: string | null;
  tokenLimit: number | null;
  limits: { monthlyTokenLimit: number | null; activeTaskLimit: number };
  used: { tokens: number; activeTasks: number };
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
let basic: string;
let pro: string;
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
const places = async (who = sara) =>
  (await json<{ items: Place[] }>(await call(listPlaces, request(who, 'GET', '/account/places')))).items;
const placeOf = async (who: Person) => (await places()).find((p) => p.userId === who.userId)!;
const setLimit = (who: Person, placeId: string, tokenLimit: number | null) =>
  call(patchPlace, request(who, 'PATCH', `/account/places/${placeId}`, { tokenLimit }), { placeId });
const send = (who: Person, email: string, memberPlanId?: string) =>
  call(
    invite,
    request(who, 'POST', '/account/invitations', {
      email,
      role: 'member',
      ...(memberPlanId ? { memberPlanId } : {}),
    }),
  );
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
    staffRequest(method, url, { cookie: who.cookie, body: { reason: 'Agreed', ...body } }),
    params,
  );
const give = (accountId: string, body: Body, who = staffOwner) =>
  staffCall(changeSubscription, 'PUT', `/admin/accounts/${accountId}/subscription`, { accountId }, body, who);
const move = (accountId: string, list: Body[], who = staffOwner) =>
  staffCall(changePlaces, 'PUT', `/admin/accounts/${accountId}/places`, { accountId }, { places: list }, who);

const LIMITS = {
  seatLimit: 1,
  enabledAgentLimit: 1,
  invitationsPerDay: 0,
  storageQuotaBytes: 0,
  activeTaskLimit: 1,
  platformSearchMonthlyLimit: 300,
  monthlyTokenLimit: 1000,
};
const newPlan = (body: Body, who = staffOwner) =>
  staffCall(
    createPlan,
    'POST',
    '/admin/plans',
    {},
    {
      code: `p-${randomUUID().slice(0, 12)}`,
      nameEn: 'Pro',
      nameAr: 'برو',
      kind: 'paid',
      limits: LIMITS,
      ...body,
    },
    who,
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
  basic = await planId({ accountType: 'member', nameEn: 'Basic 1000' });
  pro = await planId({
    accountType: 'member',
    limits: { ...LIMITS, monthlyTokenLimit: null, activeTaskLimit: 3 },
  });
  teamPlan = await planId({
    accountType: 'organization',
    nameEn: 'Team of four',
    limits: {
      ...LIMITS,
      seatLimit: 4,
      invitationsPerDay: 50,
      enabledAgentLimit: 10,
      monthlyTokenLimit: null,
    },
    agents: { all: true, agentIds: [] },
    memberPlanId: basic,
  });
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  await json(await give(team, { planId: teamPlan }));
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
  it('US-137 RULE-139 every member has one place with the plan of the team, the rest is free', async () => {
    const all = await places();
    for (const place of all) expect(contractErrors('Place', place)).toEqual([]);
    expect(all.map((p) => [p.state, p.planName])).toEqual([
      ['member', 'Basic 1000'],
      ['member', 'Basic 1000'],
      ['member', 'Basic 1000'],
      ['free', 'Basic 1000'],
    ]);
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

  it('TC-502 the invitation names a member plan: only one that has a free place', async () => {
    expect(await refusal(await send(mona, 'c@example.test', pro))).toBe('422 SEAT_LIMIT_REACHED');
    expect(await refusal(await send(mona, 'c@example.test', randomUUID()))).toBe('422 SEAT_LIMIT_REACHED');
    const { items } = await json<{ items: unknown[] }>(
      await call(listInvitations, request(sara, 'GET', '/account/invitations')),
    );
    expect(items).toEqual([]); // nothing was written, and nobody got an e-mail
    const free = (await places()).at(-1)!;
    await json(await move(team, [{ placeId: free.id, memberPlanId: pro }]));
    const { id } = await json<{ id: string }>(await send(mona, 'c@example.test', pro), 201);
    expect((await places()).at(-1)).toMatchObject({ state: 'invited', invitationId: id, memberPlanId: pro });
    await call(cancelInvitation, request(sara, 'DELETE', `/account/invitations/${id}`), { invitationId: id });
    await json(await move(team, [{ placeId: free.id, memberPlanId: basic }]));
  });
});

describe('TC-503 the limits belong to each place and stay with it', () => {
  it('EC-259 AI tokens: only the person at the limit is stopped, before anything is sent', async () => {
    await connectAi(app, team);
    expect(await ask(ali)).toMatchObject({ status: 'complete' });
    const place = await placeOf(ali);
    expect(place.used.tokens).toBeGreaterThan(0);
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

  it('EC-259 scheduled tasks: each person has the number of the own plan', async () => {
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
  });

  it('TC-503 the owner sets a lower token limit, never above the plan; null follows the plan', async () => {
    const { id } = await placeOf(ali);
    await used(ali, 600);
    const place = await json<Place>(await setLimit(sara, id, 500));
    expect(contractErrors('Place', place)).toEqual([]);
    expect(place).toMatchObject({ tokenLimit: 500, used: { tokens: 600 } });
    const { items } = await json<{ items: { event: string }[] }>(
      await call(activityLog, request(sara, 'GET', '/activity-log')),
    );
    expect(items.map((i) => i.event)).toContain('place_changed');
    expect(await ask(ali)).toMatchObject({ code: 'TOKEN_LIMIT_REACHED' });
    for (const wrong of [1001, 0, 1.5])
      expect(await refusal(await setLimit(sara, id, wrong))).toBe('400 VALIDATION_FAILED');
    await json(await setLimit(sara, id, null));
    expect(await ask(ali)).toMatchObject({ status: 'complete' });
  });

  it('EC-260 a smaller plan deletes nothing and stops new use until it is under the limit', async () => {
    const { id } = await placeOf(ali);
    await json(await move(team, [{ placeId: id, memberPlanId: pro }]));
    await used(ali, 5000);
    expect(await ask(ali)).toMatchObject({ status: 'complete' });
    await json(await move(team, [{ placeId: id, memberPlanId: basic }]));
    expect((await placeOf(ali)).used.tokens).toBeGreaterThanOrEqual(5000);
    expect(await ask(ali)).toMatchObject({ code: 'TOKEN_LIMIT_REACHED' });
  });

  it('RULE-139 a personal plan can have a monthly token limit too', async () => {
    const lina = await seedAccount(app.pg, 'Lina', 'lina@example.test');
    const plan = await planId({
      accountType: 'individual',
      limits: { ...LIMITS, enabledAgentLimit: 10, monthlyTokenLimit: 5 },
      agents: { all: true, agentIds: [] },
    });
    await json(await give(lina.accountId, { planId: plan }));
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
    const { id } = await placeOf(mona);
    expect(await refusal(await setLimit(ali, id, 10))).toBe('403 FORBIDDEN');
    expect(await refusal(await setLimit(mona, own[0]!.id, 10))).toBe('403 FORBIDDEN');
  });

  it('SEC RULE-118 the owner of another team does not find the place; a personal account has none', async () => {
    const other = await seedAccount(app.pg, 'Other', 'other@example.test');
    const beta = await seedOrganization(app.pg, other.userId, 'Beta Co', 'active');
    const stranger = await sessionOf(other.userId, beta);
    const { id } = await placeOf(ali);
    const res = await call(
      patchPlace,
      request(stranger, 'PATCH', `/account/places/${id}`, { tokenLimit: 1 }, beta),
      { placeId: id },
    );
    expect(await refusal(res)).toBe('404 NOT_FOUND');
    const alone = await sessionOf(other.userId, other.accountId);
    expect(
      await refusal(
        await call(listPlaces, request(alone, 'GET', '/account/places', undefined, other.accountId)),
      ),
    ).toBe('409 CONFLICT');
    // The staff cannot mix two teams either, and then nothing changes at all.
    const [first] = await app.db.query<{ id: string }>(
      `select id from public.account_place where account_id = $1 limit 1`,
      [beta],
    );
    const mixed = [
      { placeId: id, memberPlanId: pro },
      { placeId: first!.id, memberPlanId: pro },
    ];
    expect(await refusal(await move(team, mixed))).toBe('400 VALIDATION_FAILED');
    expect((await placeOf(ali)).memberPlanId).toBe(basic);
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
    const body = await json(await give(team, { planId: teamPlan, endsAt }, manager));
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
    const trial = items.find((p) => p.code === 'trial-individual')!.id;
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    const far = new Date(Date.now() + 400 * 86_400_000).toISOString();
    expect(await refusal(await give(account, { planId: trial, endsAt: soon }, manager))).toBe(
      '403 FORBIDDEN',
    );
    expect(await refusal(await give(team, { planId: teamPlan }, manager))).toBe('403 FORBIDDEN');
    expect(await refusal(await give(team, { planId: teamPlan, endsAt: far }, manager))).toBe('403 FORBIDDEN');
    expect(await json(await give(account, { planId: trial }))).toMatchObject({ status: 'trial', live: true });
    // Not the kind of plan for this account, a day that is over, no reason.
    expect(await refusal(await give(account, { planId: teamPlan }))).toBe('400 VALIDATION_FAILED');
    expect(await refusal(await give(account, { planId: basic }))).toBe('400 VALIDATION_FAILED');
    const past = new Date(Date.now() - 86_400_000).toISOString();
    expect(await refusal(await give(team, { planId: teamPlan, endsAt: past }))).toBe('400 VALIDATION_FAILED');
    expect(await refusal(await give(team, { planId: teamPlan, reason: ' ' }))).toBe('422 REASON_REQUIRED');
  });

  it('EC-217 a smaller team plan keeps everybody; a bigger one brings places back with their use', async () => {
    const seats = (seatLimit: number) =>
      staffCall(
        patchPlan,
        'PATCH',
        `/admin/plans/${teamPlan}`,
        { planId: teamPlan },
        {
          limits: {
            ...LIMITS,
            seatLimit,
            invitationsPerDay: 50,
            enabledAgentLimit: 10,
            monthlyTokenLimit: null,
          },
        },
      );
    await json(await seats(2));
    expect((await places()).map((p) => p.state)).toEqual(['member', 'member', 'member', 'member']);
    expect(await refusal(await send(sara, 'late@example.test'))).toBe('422 SEAT_LIMIT_REACHED');
    await json(await seats(6));
    expect((await places()).map((p) => p.state).slice(4)).toEqual(['free', 'free']);
  });

  it('RULE-139 the rules of member plans and team plans', async () => {
    const agents = { all: true, agentIds: [] };
    for (const wrong of [
      { accountType: 'member', agents },
      { accountType: 'member', kind: 'trial', trialDays: 5 },
      { accountType: 'organization', agents, limits: { ...LIMITS, seatLimit: 5, monthlyTokenLimit: null } },
      {
        accountType: 'organization',
        agents,
        memberPlanId: teamPlan,
        limits: { ...LIMITS, seatLimit: 5, monthlyTokenLimit: null },
      },
      { accountType: 'organization', agents, memberPlanId: basic, limits: { ...LIMITS, seatLimit: 5 } },
      { accountType: 'individual', agents, memberPlanId: basic },
    ])
      expect(await refusal(await newPlan(wrong)), JSON.stringify(wrong)).toBe('400 VALIDATION_FAILED');
    // A member plan that a team plan uses stays.
    const archive = (id: string) =>
      staffCall(patchPlan, 'PATCH', `/admin/plans/${id}`, { planId: id }, { archived: true });
    expect(await refusal(await archive(basic))).toBe('409 CONFLICT');
    // Another usual plan: places that had the earlier usual one follow.
    await json(
      await staffCall(
        patchPlan,
        'PATCH',
        `/admin/plans/${teamPlan}`,
        { planId: teamPlan },
        { memberPlanId: pro },
      ),
    );
    expect(new Set((await places()).map((p) => p.memberPlanId))).toEqual(new Set([pro]));
  });
});
