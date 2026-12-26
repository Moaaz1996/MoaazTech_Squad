import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listAccounts } from '@/app/api/v1/admin/accounts/route';
import { GET as listPlans } from '@/app/api/v1/admin/plans/route';
import { GET as getAccount } from '@/app/api/v1/staff/accounts/[accountId]/route';
import { GET as listMembers } from '@/app/api/v1/staff/accounts/[accountId]/members/route';
import { POST as changeState } from '@/app/api/v1/staff/accounts/[accountId]/state/route';
import { POST as switchAccount } from '@/app/api/v1/me/active-account/route';
import { GET as listThreads, POST as createThread } from '@/app/api/v1/threads/route';
import { POST as createInvitation } from '@/app/api/v1/account/invitations/route';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { seedAccount, seedOrganization } from './support/db';
import { seedEveryArea } from './support/slice9';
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

/** CR-020 C3 (US-114, US-116; ADR-027, ADR-032, ADR-040): the accounts as the platform staff see and change them. */

interface Listed {
  accountId: string;
  name: string | null;
  state: string;
  type: string;
  subscription: { status: string; live: boolean; endsAt: string | null };
}
type Body = Record<string, unknown>;
const json = async (res: Response) => (await res.json()) as Body;
const refusal = async (res: Response) => `${res.status} ${(await json(res)).code as string}`;

let app: TestApp;
let owner: StaffPerson;
/** A new organization of the customer, waiting for activation. */
/** RULE-159: the period and the price that was shown. */
const MONTH = { period: 'month', expectedPriceMinor: 5000 };
let waiting: string;
let customer: string;

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  await seedEveryArea(app);
  owner = await setUpOwner(app);
  customer = await signInOwner(app);
  waiting = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co');
  // RULE-138: an organization gets a paid plan; the plan settings that make one are C3 part 2.
  await app.db.query(
    `insert into platform.plan (code, name_en, name_ar, kind, account_type, seat_limit, enabled_agent_limit,
       invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit)
     select 'team-5', 'Team 5', 'فريق 5', 'paid', 'organization', 5, 10, 5, 1073741824, 25, 1500`,
  );
  await app.db.query(
    `insert into platform.plan_price (plan_id, period, amount_minor) select id, 'month', 5000 from platform.plan where code = 'team-5'`,
  );
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
});

const get = (query = '', cookie = owner.cookie) =>
  call(listAccounts, staffRequest('GET', `/admin/accounts${query}`, { cookie }));
const listed = async (query = '') =>
  (await json(await get(query))) as unknown as { items: Listed[]; nextCursor: string | null };
const details = (id: string, cookie = owner.cookie) =>
  call(getAccount, staffRequest('GET', `/staff/accounts/${id}`, { cookie }), { accountId: id });
const members = (id: string, cookie = owner.cookie) =>
  call(listMembers, staffRequest('GET', `/staff/accounts/${id}/members`, { cookie }), { accountId: id });
const change = (id: string, body: Body, cookie = owner.cookie) =>
  call(changeState, staffRequest('POST', `/staff/accounts/${id}/state`, { cookie, body }), { accountId: id });
const plans = async () =>
  (await json(await call(listPlans, staffRequest('GET', '/admin/plans', { cookie: owner.cookie }))))
    .items as {
    id: string;
    code: string;
    trialDays: number | null;
  }[];
const subAdmin = async (email: string, permissions: Parameters<typeof invitationLink>[2]) =>
  setUpStaff(app, email, await invitationLink(app, email, permissions));

describe('US-114 US-116 the account list (API-167)', () => {
  it('TC-431 accounts that wait come first; filters, search and pages', async () => {
    const all = await listed();
    expect(contractErrors('DirectoryPage', all)).toEqual([]);
    expect(all.items.map((a) => a.accountId)).toEqual([waiting, app.owner.accountId]);
    expect(all.items[0]).toMatchObject({
      name: 'Alpha Co',
      type: 'organization',
      state: 'read_only',
      subscription: { status: 'none', live: false },
      ownerEmail: 'owner@example.test',
    });
    const ids = async (query: string) => (await listed(query)).items.map((a) => a.accountId);
    expect(await ids('?state=active')).toEqual([app.owner.accountId]);
    expect(await ids('?type=organization')).toEqual([waiting]);
    expect(await ids('?q=alpha')).toEqual([waiting]);
    expect(await ids('?q=owner%40example')).toHaveLength(2);
    expect(await ids('?q=%25')).toEqual([]); // a sign, not a wildcard
    const first = await listed('?limit=1');
    expect(first.items.map((a) => a.accountId)).toEqual([waiting]);
    const second = await listed(`?limit=1&cursor=${first.nextCursor!}`);
    expect(second.items.map((a) => a.accountId)).toEqual([app.owner.accountId]);
    expect(second.nextCursor).toBeNull();
    expect((await get('?cursor=nonsense')).status).toBe(400);
    expect((await get('?state=anything')).status).toBe(400);
    expect(await app.container.staff.waitingCount()).toBe(1);
  });

  it('API-204 RULE-138 the plans: no trial for organizations any more', async () => {
    const items = await plans();
    expect(contractErrorsForArray('Plan', items)).toEqual([]);
    expect(items.map((p) => [p.code, p.trialDays])).toEqual([
      ['trial-individual', 14],
      ['team-5', null],
      ['internal', null],
    ]);
  });
});

describe('US-116 one account (API-169, API-170): numbers, never content', () => {
  it('TC-431 W-C3a details and members match the contract, and each opening is in the audit log first', async () => {
    const before = (await auditLog(app)).length;
    const res = await details(app.owner.accountId);
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(contractErrors('StaffAccountDetails', body)).toEqual([]);
    expect(body).toMatchObject({
      account: { type: 'individual', state: 'active', region: 'eu', subscription: { live: true } },
      ownerEmail: 'owner@example.test',
    });
    const list = await json(await members(app.owner.accountId));
    expect(contractErrors('StaffMemberPage', list)).toEqual([]);
    expect(list.items).toMatchObject([
      { email: 'owner@example.test', role: 'owner', authenticatorAppEnabled: true },
    ]);
    const added = (await auditLog(app)).slice(before);
    expect(added.map((e) => [e.action, e.actor_staff_id, e.target_account_id])).toEqual([
      ['account.view', PLATFORM_OWNER_ID, app.owner.accountId],
      ['members.view', PLATFORM_OWNER_ID, app.owner.accountId],
    ]);
  });

  it('TC-431 RULE-116 no title, text or file name of the account is in any answer', async () => {
    const markers = new Set<string>();
    for (const [table, column] of [
      ['thread', 'title'],
      ['message', 'content'],
      ['note', 'body'],
      ['task', 'title'],
      ['document', 'file_name'],
      ['kb_item', 'title'],
      ['daily_report', 'title'],
    ] as const) {
      const exists = await app.db.query(
        `select 1 from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = $2`,
        [table, column],
      );
      if (exists.length === 0) continue;
      const rows = await app.db.query<{ v: string }>(
        `select ${column}::text as v from public.${table} where account_id = $1 and char_length(${column}::text) > 5`,
        [app.owner.accountId],
      );
      for (const { v } of rows) markers.add(v);
    }
    expect(markers.size).toBeGreaterThan(5);
    const answers = await Promise.all(
      [get(), details(app.owner.accountId), members(app.owner.accountId)].map(async (r) => (await r).text()),
    );
    for (const marker of markers)
      for (const text of answers) expect(text.includes(marker), marker).toBe(false);
  });

  it('W-C3a no audit entry, no data: the account stays closed when the log cannot be written', async () => {
    await app.db.query(
      `alter table platform.staff_audit add constraint test_closed check (action <> 'account.view') not valid`,
    );
    try {
      const res = await details(app.owner.accountId);
      expect(res.status).toBe(503);
      expect(await res.text()).not.toContain('owner@example.test');
    } finally {
      await app.db.query('alter table platform.staff_audit drop constraint test_closed');
    }
    expect((await details('00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await details('not-an-id')).status).toBe(400);
  });

  it('W-C3b the staff database role cannot read a customer table, whatever the code asks', async () => {
    for (const table of [
      'public.message',
      'public.account',
      'public.membership',
      'identity.login',
      'platform.staff',
      'secure.secret',
    ])
      await expect(
        app.pg.transaction(async (tx) => {
          await tx.exec('set local role msq_staff');
          await tx.query(`select * from ${table}`);
        }),
        table,
      ).rejects.toThrow(/permission denied/);
  });
});

describe('US-114 activation and states (API-172)', () => {
  it('TC-425 TC-469 RULE-138 activation starts the paid plan, tells the owner of the account, and opens the account', async () => {
    const inAlpha = (method: 'GET' | 'POST', body?: Body) =>
      apiRequest(method, '/threads', {
        cookie: customer,
        account: waiting,
        body,
        headers: { 'idempotency-key': randomUUID() },
      });
    expect(
      (
        await call(
          switchAccount,
          apiRequest('POST', '/me/active-account', { cookie: customer, body: { accountId: waiting } }),
        )
      ).status,
    ).toBe(200);
    const task = { title: 'Call the bank' };
    expect(await refusal(await call(createThread, inAlpha('POST', task)))).toBe('403 ACCOUNT_READ_ONLY');

    for (const reason of [undefined, '', '   '])
      expect(await refusal(await change(waiting, { state: 'active', reason }))).toBe('422 REASON_REQUIRED');
    // An organization has no trial: without a plan it cannot be activated.
    expect(await refusal(await change(waiting, { state: 'active', reason: 'x' }))).toBe('409 CONFLICT');
    app.codeMailer.service.length = 0;
    app.email.sent.length = 0;
    const planId = (await plans()).find((p) => p.code === 'team-5')!.id;
    const res = await change(waiting, { state: 'active', planId, ...MONTH, reason: ' Checked by phone ' });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(contractErrors('StaffAccountDetails', body)).toEqual([]);
    expect(body.account).toMatchObject({
      state: 'active',
      subscription: {
        status: 'active',
        live: true,
        planName: 'Team 5',
        price: { period: 'month', priceMinor: 5000 },
      },
      limits: { seats: 5, agents: 10, invitationsPerDay: 5, activeTasks: 25 }, // the total of the team
    });
    expect((await auditLog(app)).at(-1)).toMatchObject({
      action: 'account.state_change',
      actor_staff_id: PLATFORM_OWNER_ID,
      target_account_id: waiting,
      before: { state: 'read_only' },
      after: { state: 'active', plan: 'team-5', period: 'month', price: '50.00 USD' },
      reason: 'Checked by phone',
    });

    await app.settle();
    const [notice] = await app.db.query<{ title: string }>(
      `select title from public.notification where account_id = $1 order by created_at desc limit 1`,
      [waiting],
    );
    expect(notice!.title).toBe('Your account is active');
    expect(app.email.sent).toHaveLength(1);
    expect((await call(createThread, inAlpha('POST', task))).status).toBe(201);
  });

  it('RULE-132 read-only and back never starts another plan; the same state twice is refused', async () => {
    expect(await refusal(await change(waiting, { state: 'active', reason: 'again' }))).toBe('409 CONFLICT');
    expect((await change(waiting, { state: 'read_only', reason: 'Asked by the customer' })).status).toBe(200);
    const team = (await plans()).find((p) => p.code === 'team-5');
    expect(
      await refusal(
        await change(waiting, { state: 'active', planId: team!.id, ...MONTH, reason: 'free days' }),
      ),
    ).toBe('409 CONFLICT');
    expect((await change(waiting, { state: 'active', reason: 'Ready' })).status).toBe(200);
    const [count] = await app.db.query<{ n: number }>(
      `select count(*)::int as n from public.account_subscription where account_id = $1`,
      [waiting],
    );
    expect(count!.n).toBe(1);
  });

  it('TC-433 EC-210 a deactivated account: its sessions end, nobody opens it, the owner gets an e-mail; activated again, all is back', async () => {
    app.codeMailer.service.length = 0;
    const threads = () =>
      call(listThreads, apiRequest('GET', '/threads', { cookie: customer, account: waiting }));
    expect((await threads()).status).toBe(200);
    expect((await change(waiting, { state: 'deactivated', reason: 'Abuse report' })).status).toBe(200);
    expect((await threads()).status).toBe(401);
    await app.settle();
    expect(app.codeMailer.service).toMatchObject([
      { to: 'owner@example.test', subject: 'Your MoaazTech Squad account was deactivated' },
    ]);
    expect(JSON.stringify(app.codeMailer.service)).toContain('Alpha Co');
    expect(JSON.stringify(app.codeMailer.service)).not.toContain('Abuse report'); // the reason stays with the staff
    app.clock.advance(60_000);
    customer = await signInOwner(app); // the other account of the person still opens
    const open = () =>
      call(
        switchAccount,
        apiRequest('POST', '/me/active-account', { cookie: customer, body: { accountId: waiting } }),
      );
    expect((await open()).status).toBeGreaterThanOrEqual(400);
    expect((await change(waiting, { state: 'active', reason: 'Solved' })).status).toBe(200);
    expect((await open()).status).toBe(200);
    expect((await threads()).status).toBe(200);
  });

  it('TC-425 TC-436 RULE-115 a sub-admin does only what the permissions say; a refusal is logged', async () => {
    const reader = await subAdmin('operations@example.test', ['accounts.view']);
    expect((await get('', reader.cookie)).status).toBe(200);
    expect((await details(waiting, reader.cookie)).status).toBe(200);
    for (const refused of [
      members(waiting, reader.cookie),
      change(waiting, { state: 'read_only', reason: 'x' }, reader.cookie),
    ])
      expect(await refusal(await refused)).toBe('403 FORBIDDEN');
    const log = await auditLog(app);
    for (const permission of ['members.view', 'accounts.state'])
      expect(log).toContainEqual(
        expect.objectContaining({ action: 'permission.refused', outcome: 'refused', after: { permission } }),
      );

    // An account manager may activate with a trial; a plan without an end only the platform owner may give.
    const manager = await subAdmin('manager@example.test', ['accounts.view', 'accounts.state']);
    const seeded = await seedAccount(app.pg, 'Sara', 'sara@example.test');
    await app.db.query(`delete from public.account_subscription where account_id = $1`, [seeded.accountId]);
    await app.db.query(`update public.account set state = 'read_only', activated_at = null where id = $1`, [
      seeded.accountId,
    ]);
    const internal = (await plans()).find((p) => p.code === 'internal')!.id;
    const activate = (cookie: string, planId?: string) =>
      change(seeded.accountId, { state: 'active', planId, reason: 'New customer' }, cookie);
    expect(await refusal(await activate(manager.cookie, internal))).toBe('403 FORBIDDEN');
    // A plan of the other account type does not fit.
    const forOrganizations = (await plans()).find((p) => p.code === 'team-5')!.id;
    expect(await refusal(await activate(manager.cookie, forOrganizations))).toBe('409 CONFLICT');
    const res = await activate(manager.cookie);
    expect(res.status).toBe(200);
    const { account } = (await json(res)) as {
      account: { subscription: { status: string; planName: string; startsAt: string; endsAt: string } };
    };
    expect(account.subscription).toMatchObject({ status: 'trial', planName: 'Trial – individual' });
    const { startsAt, endsAt } = account.subscription;
    expect(Date.parse(endsAt) - Date.parse(startsAt)).toBe(14 * 86_400_000);
  });

  it('SEC-084 the database checks the staff member again: a removed one changes nothing even with a call in flight', async () => {
    const asStaff = (staffId: string) =>
      app.pg.transaction(async (tx) => {
        await tx.exec('set local role msq_staff');
        await tx.query(
          `select * from staff_view.set_account_state($1, $2, 'read_only', null, 'x', gen_random_uuid(), null, null)`,
          [staffId, waiting],
        );
      });
    const [removed] = await app.db.query<{ id: string }>(
      `insert into platform.staff (email_norm, role, permissions, state, app_enrolled_at)
       values ('gone@example.test', 'account_manager', '{accounts.state}', 'removed', now()) returning id`,
    );
    await expect(asStaff(removed!.id)).rejects.toThrow(/FORBIDDEN/);
    await expect(asStaff('00000000-0000-4000-8000-000000000000')).rejects.toThrow(/FORBIDDEN/);
  });
});

describe('RULE-132 an account whose trial or plan is over', () => {
  it('TC-470 EC-232 SEC-074 reading works, writing and inviting are refused by the app and by the database', async () => {
    const call2 = (method: 'GET' | 'POST', body?: Body) =>
      apiRequest(method, '/threads', { cookie: customer, account: waiting, body });
    await app.db.query(
      `update public.account_subscription set starts_at = now() - interval '15 days', ends_at = now() - interval '1 day'
       where account_id = $1`,
      [waiting],
    );
    expect((await call(listThreads, call2('GET'))).status).toBe(200);
    expect(await refusal(await call(createThread, call2('POST', { title: 'New' })))).toBe(
      '403 SUBSCRIPTION_INACTIVE',
    );
    const invite = apiRequest('POST', '/account/invitations', {
      cookie: customer,
      account: waiting,
      body: { email: 'new@example.test', role: 'member' },
    });
    expect(await refusal(await call(createInvitation, invite))).toBe('403 SUBSCRIPTION_INACTIVE');
    // The second wall: the tenant role itself cannot write, without any check of the app.
    await expect(
      app.pg.transaction(async (tx) => {
        await tx.exec('set local role msq_app');
        await tx.query(
          `select set_config('app.account_id', $1, true), set_config('app.user_id', $2, true), set_config('app.actor', 'member', true)`,
          [waiting, app.owner.userId],
        );
        await tx.query(`insert into public.task (account_id, title) values ($1, 'x')`, [waiting]);
      }),
    ).rejects.toThrow(/row-level security|permission denied/);
    // The portal shows it, and says "active" without a live plan.
    expect((await listed('?q=alpha')).items[0]).toMatchObject({
      state: 'active',
      subscription: { live: false },
    });
  });
});
