import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listPlaces } from '@/app/api/v1/account/places/route';
import { GET as searchUsage } from '@/app/api/v1/account/search-usage/route';
import { POST as grantAddOn } from '@/app/api/v1/admin/accounts/[accountId]/add-ons/route';
import { PUT as changeSubscription } from '@/app/api/v1/admin/accounts/[accountId]/subscription/route';
import { POST as createTask } from '@/app/api/v1/scheduled-tasks/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import { withAccountContext } from '@/lib/db/context';
import { partResets } from '@/jobs/system';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { pgliteSystemDb } from './support/pglite-db';
import { seedMember, seedOrganization } from './support/db';
import {
  auditLog,
  invitationLink,
  PLATFORM_OWNER_ID,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/**
 * TC-479, TC-468 (US-132, US-126; FR-149; RULE-131, RULE-135, RULE-157; EC-243; ADR-040 §5a, ADR-041 §3; SEC-079): extra web
 * searches and tasks, given by staff with a size and a price, until the end of the plan period.
 */
type Body = Record<string, unknown>;
interface AddOn {
  id: string;
  placeId: string | null;
  remaining: number | null;
  expiresAt: string;
}
interface Person {
  userId: string;
  accountId: string;
  cookie: string;
}
interface Numbers {
  platformSearches: number;
  activeTasks: number;
}

let app: TestApp;
let staffOwner: StaffPerson;
let manager: StaffPerson;
let lone: Person;
let sara: Person;
let ali: Person;
let team: string;
let proPlan: string;
const PERIOD_END = new Date(Date.now() + 200 * 86_400_000).toISOString();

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
  return { userId, accountId, cookie: `${SESSION_COOKIE}=${token}` };
}
const request = (who: Person, method: string, url: string, body?: unknown) =>
  apiRequest(method, url, {
    cookie: who.cookie,
    account: who.accountId,
    body,
    headers: { 'idempotency-key': randomUUID() },
  });
const give = (accountId: string, body: Body, who = staffOwner, key: string = randomUUID()) =>
  call(
    grantAddOn,
    staffRequest('POST', `/admin/accounts/${accountId}/add-ons`, {
      cookie: who.cookie,
      headers: { 'idempotency-key': key },
      body: { price: { amountMinor: 5000, currency: 'SAR' }, reason: 'Asked by phone', ...body },
    }),
    { accountId },
  );
const given = async (accountId: string, body: Body) => json<AddOn>(await give(accountId, body), 201);
const plan = (accountId: string, body: Body) =>
  call(
    changeSubscription,
    staffRequest('PUT', `/admin/accounts/${accountId}/subscription`, {
      cookie: staffOwner.cookie,
      body: { reason: 'Agreed', ...body },
    }),
    { accountId },
  );
const search = async (who: Person) => {
  const out = await withAccountContext(
    { accountId: who.accountId, userId: who.userId, actor: 'member' },
    () => app.container.web.lookup(who.accountId, 'a question'),
  );
  return out.ok ? 'ok' : out.reason === 'limit' ? out.limit : out.reason;
};
const searchTimes = async (who: Person, times: number) => {
  const out: string[] = [];
  for (let i = 0; i < times; i += 1) out.push(await search(who));
  return out.join(' ');
};
const usage = async (who: Person) =>
  json(await call(searchUsage, request(who, 'GET', '/account/search-usage')));
const overview = async (who = sara) =>
  json<{
    items: { id: string; userId: string | null; parts: Numbers; addOns: Numbers; used: Numbers }[];
    team: { limits: Numbers; used: Numbers } | null;
  }>(await call(listPlaces, request(who, 'GET', '/account/places')));
const placeOf = async (who: Person) => (await overview(who)).items.find((p) => p.userId === who.userId)!;
const setLimits = (accountId: string, searches: number, tasks: number) =>
  app.db.query(
    `insert into public.account_limit (account_id, platform_search_monthly_limit, active_task_limit) values ($1, $2, $3)
     on conflict (account_id) do update set platform_search_monthly_limit = excluded.platform_search_monthly_limit,
       active_task_limit = excluded.active_task_limit`,
    [accountId, searches, tasks],
  );
const remaining = async (id: string) =>
  (
    await app.db.query<{ remaining: number }>(`select remaining from public.account_addon where id = $1`, [
      id,
    ])
  )[0]!.remaining;
const end = (id: string) =>
  app.db.query(`update public.account_addon set expires_at = now() where id = $1`, [id]);
async function task(who: Person) {
  const [legal] = await app.db.query<{ id: string }>(
    `select id from public.agent where account_id = $1 and slug = 'legal'`,
    [who.accountId],
  );
  return call(
    createTask,
    request(who, 'POST', '/scheduled-tasks', {
      agentId: legal!.id,
      topic: 'Rules',
      frequency: 'daily',
      localTime: '08:00',
      channels: [],
    }),
  );
}
const mails = (userId: string) =>
  app.db.query<{ title: string }>(
    `select title from public.notification where owner_user_id = $1 and title like '%extra%' order by created_at`,
    [userId],
  );

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  // The database works with its own time, so the clock of the app has to be the same.
  app.clock.advance(Date.now() - app.clock.now().getTime());
  staffOwner = await setUpOwner(app);
  const email = 'manager.addons@example.test';
  manager = await setUpStaff(
    app,
    email,
    await invitationLink(app, email, ['accounts.view', 'accounts.limits']),
  );
  lone = await sessionOf(app.owner.userId, app.owner.accountId);
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await sessionOf(app.owner.userId, team);
  ali = await sessionOf(await seedMember(app.pg, team, 'ali@example.test'), team);
  proPlan = randomUUID();
  await app.db.query(
    `insert into platform.plan (id, code, name_en, name_ar, account_type, kind, seat_limit, enabled_agent_limit,
                                invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit, all_agents)
     select $1, 'pro-add-ons', 'Pro', 'برو', 'individual', 'paid', 1, 10, 0, 1000000, 5, 300, true`,
    [proPlan],
  );
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  for (const table of [
    'ops.rate_limit_bucket',
    'ops.search_reservation',
    'public.account_search_usage',
    'public.account_place_usage',
    'public.account_addon',
    'public.scheduled_task',
    'public.account_limit',
  ])
    await app.db.query(`delete from ${table}`);
  await app.db.query(`update public.account_place set search_part = null, task_part = null`);
});

describe('TC-479 add-ons of a personal account (RULE-135)', () => {
  it('US-132 extra searches after the plan, the oldest first, and the rest ends with the period', async () => {
    await json(await plan(lone.accountId, { planId: proPlan, endsAt: PERIOD_END }));
    await setLimits(lone.accountId, 2, 1);
    const first = await given(lone.accountId, { kind: 'searches', quantity: 1 });
    expect(contractErrors('AddOn', first)).toEqual([]);
    expect(first).toMatchObject({ placeId: null, remaining: 1, expiresAt: PERIOD_END });
    const second = await given(lone.accountId, { kind: 'searches', quantity: 3 });
    expect(await usage(lone)).toMatchObject({ platformUsed: 0, platformLimit: 6, addOnSearchesRemaining: 4 });

    expect(await searchTimes(lone, 2)).toBe('ok ok');
    expect([await remaining(first.id), await remaining(second.id)]).toEqual([1, 3]); // the plan first
    expect(await searchTimes(lone, 2)).toBe('ok ok');
    expect([await remaining(first.id), await remaining(second.id)]).toEqual([0, 2]);
    const now = await usage(lone);
    expect(contractErrors('AccountSearchUsage', now)).toEqual([]);
    expect(now).toMatchObject({ platformUsed: 4, platformLimit: 6, addOnSearchesRemaining: 2 });
    expect(JSON.stringify(now)).not.toMatch(/price|reason/u);

    await end(second.id); // EC-243
    expect(await search(lone)).toBe('own');
    expect(await usage(lone)).toMatchObject({ platformUsed: 4, platformLimit: 4, addOnSearchesRemaining: 0 });
  });

  it('SEC-083 at the same moment not one search more, and a failed one goes back to its add-on', async () => {
    await setLimits(lone.accountId, 1, 1);
    const { id } = await given(lone.accountId, { kind: 'searches', quantity: 2 });
    const out = await Promise.all(Array.from({ length: 6 }, () => search(lone)));
    expect(out.sort()).toEqual(['ok', 'ok', 'ok', 'own', 'own', 'own']);
    expect(await remaining(id)).toBe(0);

    const release = async () => {
      const [last] = await app.db.query<{ id: string }>(
        `select id from ops.search_reservation where addon_id = $1 and released_at is null limit 1`,
        [id],
      );
      await withAccountContext({ accountId: lone.accountId, userId: lone.userId, actor: 'member' }, () =>
        app.container.db.query(`select app.release_platform_search($1, $2)`, [last!.id, app.clock.now()]),
      );
    };
    await release();
    expect(await remaining(id)).toBe(1);
    expect(await usage(lone)).toMatchObject({ platformUsed: 2, platformLimit: 3, addOnSearchesRemaining: 1 });
    await end(id);
    await release(); // not to an add-on that has ended
    expect(await remaining(id)).toBe(1);
    expect(await usage(lone)).toMatchObject({ platformUsed: 1, platformLimit: 1 });
  });

  it('RULE-026 EC-243 extra tasks; when they end the tasks go on and a new one is refused', async () => {
    await setLimits(lone.accountId, 0, 1);
    await json(await task(lone), 201);
    expect(await refusal(await task(lone))).toBe('422 TASK_LIMIT_REACHED');
    const { id, remaining: left } = await given(lone.accountId, { kind: 'tasks', quantity: 2 });
    expect(left).toBeNull();
    expect([(await task(lone)).status, (await task(lone)).status]).toEqual([201, 201]);
    expect(await refusal(await task(lone))).toBe('422 TASK_LIMIT_REACHED');
    await end(id);
    const [active] = await app.db.query<{ n: number }>(
      `select count(*)::int as n from public.scheduled_task where account_id = $1 and status = 'active'`,
      [lone.accountId],
    );
    expect(active!.n).toBe(3);
    expect(await refusal(await task(lone))).toBe('422 TASK_LIMIT_REACHED');
  });

  it('RULE-135 the same plan keeps an add-on until its first end, another plan ends it', async () => {
    await json(await plan(lone.accountId, { planId: proPlan, endsAt: PERIOD_END }));
    const { id } = await given(lone.accountId, { kind: 'searches', quantity: 5 });
    const expiry = async () =>
      (
        await app.db.query<{ at: Date }>(`select expires_at as at from public.account_addon where id = $1`, [
          id,
        ])
      )[0]!.at.getTime();
    const later = new Date(new Date(PERIOD_END).getTime() + 30 * 86_400_000).toISOString();
    await json(await plan(lone.accountId, { planId: proPlan, endsAt: later }));
    expect(await expiry()).toBe(new Date(PERIOD_END).getTime());

    const [trial] = await app.db.query<{ id: string }>(
      `select id from platform.plan where kind = 'trial' and account_type = 'individual' and is_default_trial`,
    );
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();
    await json(await plan(lone.accountId, { planId: trial!.id, endsAt: soon }));
    expect(await expiry()).toBeLessThanOrEqual(Date.now() + 1000);

    // More time for a trial takes its add-ons along.
    const onTrial = await given(lone.accountId, { kind: 'searches', quantity: 5 });
    expect(onTrial.expiresAt).toBe(soon);
    await json(await plan(lone.accountId, { planId: trial!.id, endsAt: later }));
    const [moved] = await app.db.query<{ at: Date }>(
      `select expires_at as at from public.account_addon where id = $1`,
      [onTrial.id],
    );
    expect(moved!.at.toISOString()).toBe(later);
  });
});

describe('RULE-157 add-ons of a team', () => {
  it('for the whole team: the total and the equal parts rise, a part set by hand stays', async () => {
    await setLimits(team, 100, 10);
    const count = (await overview()).items.length;
    await given(team, { kind: 'searches', quantity: 50 });
    await given(team, { kind: 'tasks', quantity: count });
    const { team: totals, items } = await overview();
    expect(totals!.limits).toEqual({ platformSearches: 150, activeTasks: 10 + count });
    expect(items.reduce((sum, p) => sum + p.parts.platformSearches, 0)).toBe(150);
    expect(items.every((p) => p.addOns.platformSearches === 0)).toBe(true);
    // A search does not change the total.
    expect(await search(ali)).toBe('ok');
    expect((await overview()).team).toMatchObject({
      limits: { platformSearches: 150 },
      used: { platformSearches: 1 },
    });
  });

  it('for one member: on top of the own part, outside the total, seen by the member and the owner', async () => {
    await setLimits(team, 3, 1);
    await app.db.query(`update public.account_place set search_part = 1 where user_id = $1`, [ali.userId]);
    await app.db.query(
      `update public.account_place set search_part = 0, task_part = (user_id is not distinct from $2)::int
       where account_id = $1 and user_id is distinct from $3`,
      [team, sara.userId, ali.userId],
    );
    await app.db.query(`update public.account_place set task_part = 0 where user_id = $1`, [ali.userId]);
    const placeId = (await placeOf(ali)).id;
    const extra = await given(team, { kind: 'searches', quantity: 2, placeId });
    expect(extra).toMatchObject({ placeId });
    await given(team, { kind: 'tasks', quantity: 1, placeId });

    expect((await overview()).team!.limits).toEqual({ platformSearches: 3, activeTasks: 1 });
    expect(await searchTimes(ali, 4)).toBe('ok ok ok own');
    expect(await search(sara)).toBe('own');
    expect(await placeOf(ali)).toMatchObject({
      parts: { platformSearches: 1, activeTasks: 0 },
      addOns: { platformSearches: 0, activeTasks: 1 },
      used: { platformSearches: 1 },
    });
    expect((await overview()).team!.used.platformSearches).toBe(1);

    expect((await task(ali)).status).toBe(201);
    expect(await refusal(await task(ali))).toBe('422 TASK_LIMIT_REACHED');
    expect((await task(sara)).status).toBe(201); // the task of Ali is not taken from the team
    expect((await overview()).team!.used.activeTasks).toBe(1);
  });

  it('EC-310 the end of an add-on makes parts that are too big equal again, and the owner is told', async () => {
    await setLimits(team, 10, 5);
    const { id } = await given(team, { kind: 'searches', quantity: 10 });
    await app.db.query(`update public.account_place set search_part = 15 where user_id = $1`, [ali.userId]);
    const told = async () => (await partResets(pgliteSystemDb(app.pg))).map((r) => r.account_id);
    expect(await told()).toEqual([]);
    await end(id);
    expect(await told()).toEqual([team]);
    expect((await placeOf(ali)).parts.platformSearches).toBeLessThan(10);
    await app.db.query(`update public.account set parts_reset_at = null`);
  });
});

describe('API-208 who may give one, and what is written down', () => {
  it('SEC-079 a sub-admin up to 1,000 searches and 50 tasks; limits and texts are checked', async () => {
    const refused = async (body: Body, who = staffOwner, account = team) =>
      refusal(await give(account, body, who));
    expect(await refused({ kind: 'searches', quantity: 1001 }, manager)).toBe('403 FORBIDDEN');
    expect(await refused({ kind: 'tasks', quantity: 51 }, manager)).toBe('403 FORBIDDEN');
    await json(await give(team, { kind: 'tasks', quantity: 50 }, manager), 201);
    expect(await refused({ kind: 'tasks', quantity: 1001 })).toBe('400 VALIDATION_FAILED');
    expect(await refused({ kind: 'searches', quantity: 0 })).toBe('400 VALIDATION_FAILED');
    expect(await refused({ kind: 'tasks', quantity: 1, price: { amountMinor: -1, currency: 'SAR' } })).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await refused({ kind: 'tasks', quantity: 1, reason: ' ' })).toBe('422 REASON_REQUIRED');
    // The place of another account, or one that does not exist.
    const placeId = (await placeOf(ali)).id;
    expect(await refused({ kind: 'tasks', quantity: 1, placeId }, staffOwner, lone.accountId)).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await refused({ kind: 'tasks', quantity: 1 }, staffOwner, randomUUID())).toBe('404 NOT_FOUND');
  });

  it('US-132 the usual currency is the one of the place where the owner is', async () => {
    const currency = async () => {
      const [row] = await app.db.query<{ currency: string }>(
        `select staff_view.account_currency($1, $2) as currency`,
        [PLATFORM_OWNER_ID, lone.accountId],
      );
      return row!.currency;
    };
    const live = (zone: string) =>
      app.db.query(`update public.owner_settings set time_zone = $2 where account_id = $1`, [
        lone.accountId,
        zone,
      ]);
    const [before] = await app.db.query<{ time_zone: string }>(
      `select time_zone from public.owner_settings where account_id = $1`,
      [lone.accountId],
    );
    for (const zone of ['Europe/Berlin', 'America/New_York', 'Australia/Sydney']) {
      await live(zone);
      expect(await currency(), zone).toBe('EUR');
    }
    for (const zone of ['Asia/Riyadh', 'Africa/Cairo', 'Indian/Maldives']) {
      await live(zone);
      expect(await currency(), zone).toBe('SAR');
    }
    await live(before!.time_zone);
  });

  it('RULE-132 not without a running plan', async () => {
    await app.db.query(
      `update public.account_subscription set starts_at = now() - interval '2 days', ends_at = now() - interval '1 day'
       where account_id = $1 and status in ('trial', 'active')`,
      [team],
    );
    expect(await refusal(await give(team, { kind: 'tasks', quantity: 1 }))).toBe('403 SUBSCRIPTION_INACTIVE');
    await app.db.query(
      `update public.account_subscription set ends_at = null where account_id = $1 and status in ('trial', 'active')`,
      [team],
    );
    // Without an end of the plan: until the end of this month (UTC).
    const { expiresAt } = await given(team, { kind: 'tasks', quantity: 1 });
    const now = new Date();
    expect(expiresAt).toBe(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString());
  });

  it('US-132 the same request twice gives one add-on, one audit entry and one word to each person', async () => {
    const key = randomUUID();
    const placeId = (await placeOf(ali)).id;
    const body = { kind: 'searches', quantity: 7, placeId };
    const before = (await auditLog(app)).filter((e) => e.action === 'addon.grant').length;
    const one = await json<AddOn>(await give(team, body, staffOwner, key), 201);
    const two = await json<AddOn>(await give(team, body, staffOwner, key), 201);
    expect(two).toEqual(one);
    expect(await refusal(await give(team, { ...body, quantity: 8 }, staffOwner, key))).toBe(
      '409 IDEMPOTENCY_KEY_REUSED',
    );
    const entries = (await auditLog(app)).filter((e) => e.action === 'addon.grant');
    expect(entries).toHaveLength(before + 1);
    await app.settle();
    const got = async (who: Person, start: string) =>
      (await mails(who.userId)).filter((m) => m.title.startsWith(`${start} 7 extra web searches until `))
        .length;
    expect(await got(ali, 'You have')).toBe(1);
    expect(await got(sara, 'A member of your team has')).toBe(1);
  });
});
