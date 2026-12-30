import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getAccount } from '@/app/api/v1/account/route';
import {
  DELETE as endDiscount,
  PUT as putDiscount,
} from '@/app/api/v1/admin/accounts/[accountId]/discount/route';
import { PUT as changeSubscription } from '@/app/api/v1/admin/accounts/[accountId]/subscription/route';
import { PATCH as patchPlan } from '@/app/api/v1/admin/plans/[planId]/route';
import { GET as listPlans, POST as createPlan } from '@/app/api/v1/admin/plans/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedAccount, seedMember, seedOrganization } from './support/db';
import {
  auditLog,
  invitationLink,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-027 (US-156, US-157; FR-176, FR-177; RULE-159, RULE-160): prices and discounts. The database uses its own time. */

type Body = Record<string, unknown>;
interface Price {
  period: string;
  listPriceMinor: number;
  discountPercent: number;
  priceMinor: number;
}
interface Plan {
  id: string;
  prices: { month: number | null; year: number | null };
  discount: Body | null;
  pricesNow: Price[];
}

const DAY = 86_400_000;
/** A day in Riyadh (UTC+3, no summer time), counted from today. */
const day = (offset: number) =>
  new Date(Date.now() + 3 * 3_600_000 + offset * DAY).toISOString().slice(0, 10);
const LIMITS = {
  seatLimit: 1,
  enabledAgentLimit: 10,
  invitationsPerDay: 0,
  storageQuotaBytes: 0,
  activeTaskLimit: 5,
  platformSearchMonthlyLimit: 300,
};

let app: TestApp;
let owner: StaffPerson;
/** Every permission there is, and still not the platform owner. */
let manager: StaffPerson;
let customer: { accountId: string; userId: string };
let planId: string;

const json = async <T = Body>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const refusal = async (res: Response) => `${res.status} ${((await res.json()) as Body).code as string}`;

const newPlan = (body: Body = {}, who = owner) =>
  call(
    createPlan,
    staffRequest('POST', '/admin/plans', {
      cookie: who.cookie,
      body: {
        nameEn: 'Pro',
        nameAr: 'برو',
        kind: 'paid',
        accountType: 'individual',
        limits: LIMITS,
        agents: { all: true, agentIds: [] },
        ...body,
      },
    }),
  );
const change = (body: Body, who = owner, id = planId) =>
  call(
    patchPlan,
    staffRequest('PATCH', `/admin/plans/${id}`, {
      cookie: who.cookie,
      body,
    }),
    { planId: id },
  );
const give = (body: Body, who = owner, accountId = customer.accountId) =>
  call(
    changeSubscription,
    staffRequest('PUT', `/admin/accounts/${accountId}/subscription`, {
      cookie: who.cookie,
      body: { planId, reason: 'Agreed', ...body },
    }),
    { accountId },
  );
const discount = (body: Body, who = owner, accountId = customer.accountId) =>
  call(
    putDiscount,
    staffRequest('PUT', `/admin/accounts/${accountId}/discount`, {
      cookie: who.cookie,
      body: { startsOn: day(0), endsOn: day(5), reason: 'A good customer', ...body },
    }),
    { accountId },
  );
const noDiscount = (who = owner, reason = 'Over') =>
  call(
    endDiscount,
    staffRequest(
      'DELETE',
      `/admin/accounts/${customer.accountId}/discount?reason=${encodeURIComponent(reason)}`,
      { cookie: who.cookie },
    ),
    { accountId: customer.accountId },
  );
/** The price of a period now, for everybody or for one account. */
async function price(period: string, at = new Date(), accountId: string | null = customer.accountId) {
  const [row] = await app.db.query<{ price: string }>(
    `select price_minor::text as price from platform.price_now($1, $2, $3, $4)`,
    [planId, accountId, period, at],
  );
  return row ? Number(row.price) : null;
}
async function seenBy(userId: string, accountId: string) {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [accountId, userId, sha256Hex(token), app.clock.now()],
  );
  const body = await json<{ subscription: Body }>(
    await call(
      getAccount,
      apiRequest('GET', '/account', { cookie: `${SESSION_COOKIE}=${token}`, account: accountId }),
    ),
  );
  expect(contractErrors('Account', body)).toEqual([]);
  return body.subscription;
}

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  app.clock.advance(Date.now() - app.clock.now().getTime());
  owner = await setUpOwner(app);
  const email = 'manager@example.test';
  manager = await setUpStaff(
    app,
    email,
    await invitationLink(app, email, [
      'accounts.view',
      'accounts.state',
      'accounts.limits',
      'accounts.agents',
      'catalogue.manage',
    ]),
  );
  customer = await seedAccount(app.pg, 'Lina', 'lina@example.test');
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  await app.db.query('delete from platform.discount');
  const plan = await json<Plan>(await newPlan({ prices: { month: 5000, year: 50_000 } }), 201);
  expect(contractErrors('Plan', plan)).toEqual([]);
  planId = plan.id;
});

describe('TC-541 prices for a month and a year (US-156, RULE-159)', () => {
  it('wrong amounts are refused; 0.00, an empty price and a kept one are fine', async () => {
    for (const month of [-1, 49.995, 1_000_000_001, '50'])
      expect(await refusal(await change({ prices: { month } })), String(month)).toBe('400 VALIDATION_FAILED');
    expect(await refusal(await change({ prices: { month: 5000, currency: 'EUR' } }))).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await refusal(await newPlan({ kind: 'trial', trialDays: 7, prices: { month: 0 } }))).toBe(
      '400 VALIDATION_FAILED',
    );
    const plan = await json<Plan>(await change({ prices: { month: 0 } }));
    expect(plan.prices).toEqual({ month: 0, year: 50_000 });
    expect((await json<Plan>(await change({ prices: { year: null } }))).prices).toEqual({
      month: 0,
      year: null,
    });
    expect((await json<Plan>(await change({ nameEn: 'Pro 2' }))).prices).toEqual({ month: 0, year: null });
  });

  it('EC-315 the end fits the period, and the price stays with the subscription when the plan changes', async () => {
    const month = await json(await give({ period: 'month', expectedPriceMinor: 5000 }));
    expect(contractErrors('SubscriptionSummary', month)).toEqual([]);
    const agreed = { period: 'month', listPriceMinor: 5000, discountPercent: 0, priceMinor: 5000 };
    expect(month.price).toEqual(agreed);
    const days = (s: Body) =>
      Math.round((Date.parse(s.endsAt as string) - Date.parse(s.startsAt as string)) / DAY);
    expect([28, 29, 30, 31]).toContain(days(month));
    await json(await change({ prices: { month: 9900 } }));
    expect((await seenBy(customer.userId, customer.accountId)).price).toEqual(agreed);

    const year = await json(await give({ period: 'year', expectedPriceMinor: 50_000 }));
    expect([365, 366]).toContain(days(year));
    expect(year.price).toMatchObject({ period: 'year', priceMinor: 50_000 });
    // Another last day by hand is still possible.
    const endsAt = new Date(Date.now() + 10 * DAY).toISOString();
    expect(await json(await give({ period: 'month', expectedPriceMinor: 9900, endsAt }))).toMatchObject({
      endsAt,
      price: { priceMinor: 9900 },
    });
  });

  it('EC-316 a period without a price, or a paid plan without period and price, gives nothing', async () => {
    const before = await seenBy(customer.userId, customer.accountId);
    await json(await change({ prices: { year: null } }));
    expect(await refusal(await give({ period: 'year', expectedPriceMinor: 50_000 }))).toBe(
      '409 PRICE_MISSING',
    );
    for (const wrong of [{}, { period: 'month' }, { expectedPriceMinor: 5000 }, { period: 'week' }])
      expect(await refusal(await give(wrong)), JSON.stringify(wrong)).toBe('400 VALIDATION_FAILED');
    expect(await seenBy(customer.userId, customer.accountId)).toEqual(before);
  });

  it('US-156 the owner of a team sees the price, a member does not; a trial has none', async () => {
    const boss = await seedAccount(app.pg, 'Sara', `sara-${randomUUID()}@example.test`);
    const team = await seedOrganization(app.pg, boss.userId, 'Alpha Co', 'active');
    const ali = await seedMember(app.pg, team, 'ali@example.test');
    planId = (
      await json<Plan>(
        await newPlan({
          accountType: 'organization',
          limits: { ...LIMITS, seatLimit: 3 },
          prices: { month: 100 },
        }),
        201,
      )
    ).id;
    await json(await give({ period: 'month', expectedPriceMinor: 100 }, owner, team));
    expect((await seenBy(boss.userId, team)).price).toMatchObject({ priceMinor: 100 });
    expect(await seenBy(ali, team)).not.toHaveProperty('price');
    const { items } = await json<{ items: (Plan & { kind: string })[] }>(
      await call(listPlans, staffRequest('GET', '/admin/plans', { cookie: owner.cookie })),
    );
    const trial = items.find((p) => p.kind === 'trial')!;
    expect(trial).toMatchObject({ prices: { month: null, year: null }, discount: null, pricesNow: [] });
    expect(await refusal(await give({ planId: trial.id, period: 'month', expectedPriceMinor: 0 }))).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await json(await give({ planId: trial.id }))).toMatchObject({ status: 'trial', price: null });
  });
});

describe('TC-542 discounts (US-157, RULE-160)', () => {
  const plan20 = { percent: 20, appliesTo: 'month', startsOn: day(0), endsOn: day(5) };

  it('for the month only, from the first to the last day in Riyadh', async () => {
    const plan = await json<Plan>(await change({ discount: { ...plan20, startsOn: day(1) } }));
    expect(contractErrors('Plan', plan)).toEqual([]);
    expect(plan.pricesNow.map((p) => p.priceMinor)).toEqual([5000, 50_000]); // starts tomorrow
    const start = new Date(`${day(1)}T00:00:00+03:00`);
    const end = new Date(`${day(6)}T00:00:00+03:00`);
    const minute = 60_000;
    expect(await price('month', new Date(start.getTime() - minute), null)).toBe(5000);
    expect(await price('month', start, null)).toBe(4000);
    expect(await price('month', new Date(end.getTime() - minute), null)).toBe(4000);
    expect(await price('month', end, null)).toBe(5000);
    expect(await price('year', start, null)).toBe(50_000);
    expect((await json<Plan>(await change({ discount: null }))).discount).toBeNull();
  });

  it('EC-317 the better one counts, never both', async () => {
    await json(await change({ discount: plan20 }));
    const own = await json(await discount({ percent: 30 }));
    expect(contractErrors('AccountDiscount', own)).toEqual([]);
    expect([await price('month'), await price('year')]).toEqual([3500, 35_000]);
    expect(await price('month', new Date(), null)).toBe(4000); // everybody else
    await json(await discount({ percent: 10 })); // takes the place of the 30%
    expect([await price('month'), await price('year')]).toEqual([4000, 45_000]);
    expect(await json(await give({ period: 'month', expectedPriceMinor: 4000 }))).toMatchObject({
      price: { listPriceMinor: 5000, discountPercent: 20, priceMinor: 4000 },
    });
    expect((await noDiscount()).status).toBe(204);
    expect(await price('year')).toBe(50_000);
    expect(await refusal(await noDiscount())).toBe('404 NOT_FOUND');
  });

  it('EC-318 it ends between showing and saving: nothing is given, and the answer has the new price', async () => {
    await json(await discount({ percent: 30 }));
    const before = await seenBy(customer.userId, customer.accountId);
    await app.db.query(`update platform.discount set starts_on = starts_on - 9, ends_on = $1`, [day(-1)]);
    const body = await json<{ code: string; price: Price }>(
      await give({ period: 'month', expectedPriceMinor: 3500 }),
      409,
    );
    expect(body.code).toBe('PRICE_CHANGED');
    expect(contractErrors('PriceNow', body.price)).toEqual([]);
    expect(body.price).toMatchObject({ planId, period: 'month', priceMinor: 5000, discountPercent: 0 });
    expect(await seenBy(customer.userId, customer.accountId)).toEqual(before);
  });

  it('EC-319 100% is 0.00 with an end like every paid plan; 0%, 101% and days in the past are refused', async () => {
    await json(await discount({ percent: 100 }));
    const given = await json(await give({ period: 'month', expectedPriceMinor: 0 }));
    expect(given).toMatchObject({ status: 'active', price: { listPriceMinor: 5000, priceMinor: 0 } });
    expect(given.endsAt).not.toBeNull();
    for (const wrong of [
      { percent: 0 },
      { percent: 101 },
      { percent: 12.5 },
      { percent: 10, startsOn: day(3), endsOn: day(2) },
      { percent: 10, startsOn: day(-3), endsOn: day(-1) },
      { percent: 10, startsOn: 'soon' },
    ])
      expect(await refusal(await discount(wrong)), JSON.stringify(wrong)).toBe('400 VALIDATION_FAILED');
    expect(await price('month')).toBe(0); // the refused ones changed nothing
  });

  it('rounds to whole cents', async () => {
    await json(await change({ prices: { month: 999, year: 1 } }));
    await json(await discount({ percent: 33 }));
    expect([await price('month'), await price('year')]).toEqual([669, 1]); // 669.33 and 0.67
    await json(await discount({ percent: 1 }));
    expect(await price('month')).toBe(989); // 989.01
  });
});

describe('TC-543 who may change prices and discounts (RULE-115, RULE-117)', () => {
  it('a sub-admin is refused with a log entry, and gives a plan only at the price of the server', async () => {
    expect(await refusal(await change({ prices: { month: 1 } }, manager))).toBe('403 FORBIDDEN');
    expect(await refusal(await discount({ percent: 90 }, manager))).toBe('403 FORBIDDEN');
    expect(await refusal(await noDiscount(manager))).toBe('403 FORBIDDEN');
    const refused = (await auditLog(app)).filter((e) => e.action === 'permission.refused');
    expect(refused.map((e) => e.after)).toEqual(
      expect.arrayContaining([expect.objectContaining({ permission: 'discount.change' })]),
    );
    expect(await refusal(await give({ period: 'month', expectedPriceMinor: 1 }, manager))).toBe(
      '409 PRICE_CHANGED',
    );
    expect(await json(await give({ period: 'month', expectedPriceMinor: 5000 }, manager))).toMatchObject({
      price: { priceMinor: 5000 },
    });
  });

  it('SEC-084 the database refuses it too, and the tenant role reads no price at all', async () => {
    const [staff] = await app.db.query<{ id: string }>(
      `select id from platform.staff where email_norm = 'manager@example.test'`,
    );
    const as = (role: string, sql: string, params: unknown[] = []) =>
      app.pg.transaction(async (tx) => {
        await tx.exec(`set local role ${role}`);
        await tx.query(sql, params);
      });
    await expect(
      as('msq_staff', `select staff_view.set_account_discount($1, $2, null, 'x', gen_random_uuid())`, [
        staff!.id,
        customer.accountId,
      ]),
    ).rejects.toThrow(/FORBIDDEN/);
    for (const table of ['platform.plan_price', 'platform.discount'])
      for (const role of ['msq_staff', 'msq_app', 'msq_system'])
        await expect(as(role, `select 1 from ${table}`), `${role} ${table}`).rejects.toThrow(
          /permission denied/,
        );
    await expect(as('msq_app', `select price_minor from public.account_subscription`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it('TC-550 US-160 RULE-163 the system makes the code, the discount comes with the plan, and there is no reason', async () => {
    const codeOf = async (body: Body = {}) => (await json<{ code: string }>(await newPlan(body), 201)).code;
    const trial = { kind: 'trial', trialDays: 7 };
    const number = (code: string) => Number(code.slice(3));
    const first = await codeOf();
    expect(first).toMatch(/^PI-[0-9]{3}$/);
    expect(await codeOf({ accountType: 'organization', limits: { ...LIMITS, seatLimit: 3 } })).toMatch(
      /^PO-[0-9]{3}$/,
    );
    expect(await codeOf(trial)).toBe('FI-002'); // the trial that was there is FI-001
    expect(await app.db.query(`select kind from platform.plan where code = 'internal'`)).toEqual([
      { kind: 'internal' },
    ]);

    // EC-327: two at the same moment, an archived plan, and more than 999.
    const both = await Promise.all([codeOf(), codeOf()]);
    expect(both.map(number).sort((a, b) => a - b)).toEqual([number(first) + 1, number(first) + 2]);
    const last = both.sort().at(-1)!;
    await app.db.query(`update platform.plan set code = 'PI-999', archived_at = now() where code = $1`, [
      last,
    ]);
    expect(await codeOf()).toBe('PI-1000');
    expect(await codeOf()).toBe('PI-1001');

    await app.db.query('delete from ops.rate_limit_bucket');
    const offer = { percent: 20, appliesTo: 'month', startsOn: day(0), endsOn: day(5) };
    const made = await json(await newPlan({ prices: { month: 5000, year: 50_000 }, discount: offer }), 201);
    expect(made).toMatchObject({ discount: offer });
    expect((await auditLog(app)).at(-1)).toMatchObject({
      action: 'plan.create',
      reason: null,
      after: { code: made.code },
    });
    expect(await refusal(await newPlan({ ...trial, discount: offer }))).toBe('400 VALIDATION_FAILED');
    expect(await refusal(await change({ reason: 'Mine' }))).toBe('400 VALIDATION_FAILED');
    expect(await refusal(await change({}))).toBe('400 VALIDATION_FAILED');
  });

  it('every change has the old value, the new value and, for a customer, the reason', async () => {
    const last = async () => (await auditLog(app)).at(-1);
    await json(await change({ prices: { month: 4500 } }));
    expect(await last()).toMatchObject({
      action: 'plan.change',
      before: { price_month: '50.00 USD' },
      after: { price_month: '45.00 USD', price_year: '500.00 USD' },
      reason: null, // RULE-163
    });
    await json(await discount({ percent: 30 }));
    await json(await discount({ percent: 40 }));
    const text = (percent: number) => `${percent}% (month, year) ${day(0)} - ${day(5)}`;
    expect(await last()).toMatchObject({
      action: 'discount.change',
      target_account_id: customer.accountId,
      before: { discount: text(30) },
      after: { discount: text(40) },
      reason: 'A good customer',
    });
    await noDiscount();
    expect(await last()).toMatchObject({ before: { discount: text(40) }, after: { discount: null } });
    expect(await refusal(await noDiscount(owner, ' '))).toMatch(/^4/);
    await json(await give({ period: 'year', expectedPriceMinor: 50_000 }));
    expect(await last()).toMatchObject({
      action: 'subscription.change',
      after: { period: 'year', price: '500.00 USD', normalPrice: '500.00 USD', discountPercent: 0 },
    });
  });

  it('a customer session opens none of these addresses; an unknown account is not found', async () => {
    const asCustomer = { ...owner, cookie: `${SESSION_COOKIE}=nothing` };
    expect(await refusal(await discount({ percent: 90 }, asCustomer))).toBe('401 UNAUTHENTICATED');
    expect(await refusal(await discount({ percent: 90 }, owner, randomUUID()))).toBe('404 NOT_FOUND');
  });

  it('US-115 a deleted account takes its discount and its prices along', async () => {
    const gone = await seedAccount(app.pg, 'Omar', 'omar@example.test');
    await json(await discount({ percent: 30 }, owner, gone.accountId));
    await app.db.query(`update public.account set state = 'deleting' where id = $1`, [gone.accountId]);
    expect(await refusal(await discount({ percent: 40 }, owner, gone.accountId))).toBe('409 CONFLICT');
    await app.db.query(`delete from public.account where id = $1`, [gone.accountId]);
    expect(await app.db.query(`select 1 from platform.discount`)).toHaveLength(0);
  });
});

describe('TC-562 free and lifetime plans (US-166, RULE-169)', () => {
  const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();
  const nothing = { listPriceMinor: 0, discountPercent: 0, priceMinor: 0 };

  it('the platform owner gives them, also for a plan without a price; the customer sees which', async () => {
    await json(await change({ prices: { month: null, year: null } }));
    await json(await discount({ percent: 20 })); // changes nothing here
    const endsAt = inDays(40);
    const free = await json(await give({ period: 'free', endsAt }));
    expect(contractErrors('SubscriptionSummary', free)).toEqual([]);
    expect(free).toMatchObject({ status: 'active', endsAt, price: { period: 'free', ...nothing } });

    const life = await json(await give({ period: 'lifetime' }));
    expect(contractErrors('SubscriptionSummary', life)).toEqual([]);
    expect(life).toMatchObject({ endsAt: null, price: { period: 'lifetime', ...nothing } });
    expect(await seenBy(customer.userId, customer.accountId)).toMatchObject({
      endsAt: null,
      price: { period: 'lifetime' },
    });
    expect((await auditLog(app)).filter((e) => e.action === 'subscription.change').at(-1)).toMatchObject({
      after: { period: 'lifetime' },
    });

    await json(await change({ prices: { month: 5000 } }));
    expect((await noDiscount()).status).toBe(204);
    expect(await json(await give({ period: 'month', expectedPriceMinor: 5000 }))).toMatchObject({
      price: { period: 'month', priceMinor: 5000 },
    });
  });

  it('free needs a last day, for life has none, neither has a price, and a trial is neither', async () => {
    const before = await seenBy(customer.userId, customer.accountId);
    const trial = (
      await app.db.query<{ id: string }>(`select id from platform.plan where is_default_trial limit 1`)
    )[0]!.id;
    for (const wrong of [
      { period: 'free' },
      { period: 'free', endsAt: inDays(-1) },
      { period: 'lifetime', endsAt: inDays(5) },
      { period: 'lifetime', expectedPriceMinor: 0 },
      { period: 'free', endsAt: inDays(5), expectedPriceMinor: 100 },
      { period: 'lifetime', planId: trial },
    ])
      expect(await refusal(await give(wrong)), JSON.stringify(wrong)).toBe('400 VALIDATION_FAILED');
    expect(await seenBy(customer.userId, customer.accountId)).toEqual(before);
  });

  it('EC-342 a sub-admin cannot give them; EC-343 after the free time the account can only be read', async () => {
    for (const body of [{ period: 'lifetime' }, { period: 'free', endsAt: inDays(5) }])
      expect(await refusal(await give(body, manager))).toBe('403 FORBIDDEN');
    await json(await give({ period: 'free', endsAt: inDays(5) }));
    await app.db.query(
      `update public.account_subscription set starts_at = now() - interval '9 days', ends_at = now() - interval '1 minute'
       where account_id = $1 and status = 'active'`,
      [customer.accountId],
    );
    expect(await seenBy(customer.userId, customer.accountId)).toMatchObject({ status: 'expired' });
  });
});
