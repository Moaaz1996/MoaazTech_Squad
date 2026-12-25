import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as customerTotals } from '@/app/api/v1/admin/ai-connections/customers/route';
import { GET as getDashboard } from '@/app/api/v1/admin/dashboard/route';

import { contractErrors } from '../support/openapi';
import { addRestrictedAgent } from '../support/catalogue';
import { call, createTestApp, signInOwner, type TestApp } from './support/app';
import { seedAccount, seedOrganization } from './support/db';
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

/** CR-022 (US-138, US-139; RULE-141, RULE-142; ADR-043 §2): the totals of the whole platform, never content. */

const ZONE = 'Asia/Riyadh';
/** A customer's own words: they may appear nowhere in the portal. */
const MARKER = 'Falcon-Tender-77';

let app: TestApp;
let owner: StaffPerson;

type Body = Record<string, unknown>;
interface Dashboard {
  timeZone: string;
  accounts?: (Record<string, number> & { newUsersByDay: { day: string; count: number }[] }) | null;
  answers?: {
    today: number;
    last30Days: number;
    topAgents: { catalogueAgentId: string; nameEn: string; nameAr: string; count: number }[];
    otherAgents: number;
  } | null;
  failures?: { failedAnswers24h: number } | null;
  attention: { kind: string; count: number }[] | null;
}

const read = (person: Pick<StaffPerson, 'cookie'>, zone = ZONE) =>
  call(
    getDashboard,
    staffRequest('GET', `/admin/dashboard?timeZone=${encodeURIComponent(zone)}`, { cookie: person.cookie }),
  );
const dashboard = async (person: Pick<StaffPerson, 'cookie'>, zone = ZONE) => {
  app.clock.advance(61_000); // never the kept answer of the test before
  const res = await read(person, zone);
  const body = (await res.json()) as Dashboard;
  expect(res.status, JSON.stringify(body)).toBe(200);
  expect(contractErrors('PlatformDashboard', body).join()).toBe('');
  return body;
};
/** A moment of the local day: `days` back from today at the given time. */
const LOCAL = `(((now() at time zone '${ZONE}')::date - $2::int)::timestamp + $3::interval) at time zone '${ZONE}'`;

async function answers(agentSlug: string | null, count: number, at: [number, string], status = 'complete') {
  await app.db.query(
    `insert into public.message (account_id, thread_id, author_type, agent_id, content, status, created_at)
     select t.account_id, t.id, 'agent', (select a.id from public.agent a where a.account_id = t.account_id and a.slug = $4),
            '${MARKER}', $5, ${LOCAL}
     from public.thread t, generate_series(1, $1) where t.title = '${MARKER}'`,
    [count, at[0], at[1], agentSlug, status],
  );
}

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
  const { userId, accountId } = app.owner;
  // Users: the owner long ago, one just before and one just after the local midnight of today, one 13 days ago.
  await app.db.query(`update identity.login set created_at = now() - interval '60 days' where user_id = $1`, [
    userId,
  ]);
  let another = '';
  for (const [n, days, time] of [
    ['yesterday', 1, '23 hours 59 minutes'],
    ['today', 0, '0 hours'],
    ['older', 13, '1 hour'],
  ] as const) {
    const seeded = await seedAccount(app.pg, `${n} account`, `${n}@example.test`);
    another = seeded.userId; // one team for each person (RULE-138)
    await app.db.query(`update identity.login set created_at = ${LOCAL} where user_id = $1`, [
      seeded.userId,
      days,
      time,
    ]);
  }
  // Teams: one active, one that waits. A trial that ends in 3 days and one in 10 days.
  await seedOrganization(app.pg, userId, `${MARKER} Co`, 'active');
  await seedOrganization(app.pg, another, 'Waiting Co');
  const trials = await app.db.query<{ id: string }>(
    `select id from public.account where type = 'individual' and id <> $1 order by created_at, id limit 2`,
    [accountId],
  );
  for (const [i, days] of [3, 10].entries()) {
    await app.db.query(
      `update public.account_subscription set status = 'trial', ends_at = now() + make_interval(days => $2)
       where account_id = $1`,
      [trials[i]!.id, days],
    );
  }
  await app.db.query(`insert into public.thread (account_id, title) values ($1, '${MARKER}')`, [accountId]);
  // An agent for this account only, and an account's copy of a name that differs from the catalogue.
  await addRestrictedAgent(app.db, accountId, { slug: 'falcon', nameEn: MARKER, nameAr: MARKER });
  await app.db.query(
    `update public.agent set name_en = '${MARKER} legal' where account_id = $1 and slug = 'legal'`,
    [accountId],
  );
}, 120_000);
afterAll(() => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
});

const staffWith = async (...permissions: Parameters<typeof invitationLink>[2]) => {
  const email = `${permissions.join('-').replaceAll('.', '-') || 'none'}@example.test`;
  return setUpStaff(app, email, await invitationLink(app, email, permissions));
};

describe('US-138 the dashboard (API-233)', () => {
  it('TC-506 RULE-141 users, accounts and trials as in the database; today is the day of the viewer', async () => {
    const { timeZone, accounts } = await dashboard(owner);
    expect(timeZone).toBe(ZONE);
    const { newUsersByDay, ...numbers } = accounts!;
    expect(numbers).toEqual({
      users: 4,
      newUsersToday: 1,
      activePersonal: 4,
      activeTeams: 1,
      runningTrials: 2,
      trialsEndingSoon: 1,
    });
    expect(newUsersByDay.map((d) => d.count)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]);
    const [{ today }] = (await app.db.query<{ today: string }>(
      `select (now() at time zone '${ZONE}')::date::text as today`,
    )) as [{ today: string }];
    expect(newUsersByDay.at(-1)!.day).toBe(today);
    const other = await dashboard(owner, 'Pacific/Kiritimati');
    expect(other.accounts!.newUsersByDay).toHaveLength(14);
    expect((await dashboard(owner, 'Not/AZone')).timeZone).toBe('UTC');
  });

  it('TC-506 TC-507 EC-266 answers and failures; a customer agent and its names are never shown', async () => {
    await answers('legal', 5, [1, '12 hours']);
    await answers('finance', 2, [0, '0 hours']);
    await answers('falcon', 4, [2, '12 hours']);
    await answers(null, 1, [2, '12 hours']); // the agent was deleted
    await answers('finance', 9, [40, '12 hours']);
    await answers('finance', 3, [0, '0 hours'], 'failed');
    await answers('finance', 7, [3, '12 hours'], 'failed');
    const body = await dashboard(owner);
    expect(body.answers).toMatchObject({
      today: 2,
      last30Days: 12,
      topAgents: [
        { nameEn: 'Legal & Compliance', count: 5 },
        { nameEn: 'Finance', count: 2 },
      ],
      otherAgents: 5,
    });
    expect(body.failures).toEqual({ failedAnswers24h: 3 });
    expect(JSON.stringify(body)).not.toContain('Falcon');
  });

  it('RULE-141 what needs attention: waiting accounts, trials that end, a broken own key, no default trial plan', async () => {
    const trials = { kind: 'trials_ending', count: 1 };
    const waiting = { kind: 'accounts_waiting', count: 1 };
    expect((await dashboard(owner)).attention).toEqual([waiting, trials]);
    await app.db.query(
      `insert into platform.ai_connection (id, role, provider, key_last4, status, ciphertext, iv, wrapped_dek, kek_version)
       values (gen_random_uuid(), 'primary', 'openai', 'abcd', 'invalid', '\\x00', '\\x000000000000000000000000', '\\x00', 1)`,
    );
    await app.db.query(`update platform.plan set archived_at = now() where code = 'trial-individual'`);
    try {
      expect((await dashboard(owner)).attention).toEqual([
        waiting,
        { kind: 'platform_ai_not_working', count: 1 },
        { kind: 'no_default_trial_plan', count: 1 },
        trials,
      ]);
      // Somebody else gets only what they can act on.
      expect((await dashboard(await staffWith('accounts.view', 'accounts.state'))).attention).toEqual([
        waiting,
        trials,
      ]);
    } finally {
      await app.db.query(`delete from platform.ai_connection`);
      await app.db.query(`update platform.plan set archived_at = null where code = 'trial-individual'`);
    }
  });

  it('TC-507 EC-264 RULE-115 every group only with its permission; without any the page still works', async () => {
    const groups = async (person: StaffPerson) =>
      Object.keys(await dashboard(person)).filter(
        (k) => !['generatedAt', 'timeZone', 'attention'].includes(k),
      );
    expect(await groups(owner)).toEqual(['accounts', 'answers', 'failures']);
    expect(await groups(await staffWith('accounts.view'))).toEqual(['accounts']);
    expect(await groups(await staffWith('usage.view'))).toEqual(['answers']);
    const errors = await staffWith('errors.view');
    expect(await groups(errors)).toEqual(['failures']);
    expect((await dashboard(errors)).attention).toEqual([]);
    expect(await groups(await staffWith('catalogue.manage'))).toEqual([]);
    // A customer has no way in, and the customer cookie is no staff cookie.
    const customer = await signInOwner(app);
    expect((await read({ cookie: customer })).status).toBe(401);
    // Nothing about a single account was opened, so nothing is in the audit log.
    expect((await auditLog(app)).some((e) => /dashboard|account\.view/u.test(e.action))).toBe(false);
  });

  it('SEC-092 the database refuses a group without the permission, whatever the code asks', async () => {
    const [row] = await app.db.query<{ id: string }>(
      `insert into platform.staff (email_norm, role, permissions, state, app_enrolled_at)
       values ('direct@example.test', 'operations', '{errors.view}', 'active', now()) returning id`,
    );
    const ask = (staffId: string, group: string) =>
      app.pg.transaction(async (tx) => {
        await tx.exec('set local role msq_staff');
        await tx.query(`select staff_view.platform_totals($1, $2, 'UTC')`, [staffId, group]);
      });
    await ask(row!.id, 'failures');
    for (const group of ['accounts', 'answers', 'attention', 'anything'])
      await expect(ask(row!.id, group), group).rejects.toThrow(/FORBIDDEN/);
    await app.db.query(`delete from platform.staff where id = $1`, [row!.id]);
    for (const role of ['msq_app', 'msq_global', 'msq_system', 'authenticated'])
      await expect(
        app.pg.transaction(async (tx) => {
          await tx.exec(`set local role ${role}`);
          await tx.query(`select staff_view.platform_totals($1, 'accounts', 'UTC')`, [PLATFORM_OWNER_ID]);
        }),
        role,
      ).rejects.toThrow(/permission denied/);
  });

  it('TC-506 EC-265 one group that cannot be read is null, never 0; the others appear', async () => {
    await app.db.query(`alter table platform.plan rename to plan_away`);
    try {
      const body = await dashboard(owner);
      expect(body.attention).toBeNull();
      expect(body.accounts!.users).toBe(4);
    } finally {
      await app.db.query(`alter table platform.plan_away rename to plan`);
    }
  });

  it('RULE-141 the numbers are kept for at most one minute, per permission and time zone', async () => {
    const before = await dashboard(owner);
    await answers('finance', 1, [0, '0 hours']);
    const again = (await (await read(owner)).json()) as Dashboard;
    expect(again).toEqual(before);
    expect((await dashboard(owner)).answers!.today).toBe(before.answers!.today + 1);
    expect((await read(owner)).headers.get('cache-control')).toMatch(/no-store/);
  });
});

describe('US-139 customers’ AI connections as totals (API-238)', () => {
  it('TC-511 RULE-116 per provider, an account once, without names and keys; refused without the permission', async () => {
    const accounts = (
      await app.db.query<{ id: string }>(
        `select id from public.account where type = 'individual' order by id`,
      )
    ).map((a) => a.id);
    const connect = async (account: string, provider: string, status: string, role = 'primary') => {
      await app.db.query(
        `with s as (insert into secure.secret (account_id, ciphertext, iv, wrapped_dek, kek_version)
                    values ($1, '\\x00', '\\x000000000000000000000000', '\\x00', 1) returning id)
         insert into public.ai_connection (account_id, purpose, role, provider, label, key_last4, secret_id, status, tested_at)
         select $1, 'chat', $4, $2, '${MARKER}', 'zq9x', s.id, $3, now() from s`,
        [account, provider, status, role],
      );
    };
    await connect(accounts[0]!, 'anthropic', 'active');
    await connect(accounts[0]!, 'anthropic', 'invalid', 'backup');
    await connect(accounts[1]!, 'anthropic', 'invalid');
    await connect(accounts[2]!, 'openai', 'out_of_credit');
    const totals = (person: StaffPerson) =>
      call(customerTotals, staffRequest('GET', '/admin/ai-connections/customers', { cookie: person.cookie }));
    const res = await totals(owner);
    const body = (await res.json()) as Body;
    expect(contractErrors('CustomerAiConnectionTotals', body)).toEqual([]);
    expect(body).toEqual({
      accountsWithoutConnection: 3,
      providers: [
        { provider: 'anthropic', accounts: 2, working: 1, invalid: 1, outOfCredit: 0 },
        { provider: 'openai', accounts: 1, working: 0, invalid: 0, outOfCredit: 1 },
      ],
    });
    expect(JSON.stringify(body)).not.toMatch(/Falcon|zq9x/u);
    const other = await staffWith('usage.view', 'errors.view');
    expect((await totals(other)).status).toBe(403);
    expect((await auditLog(app)).findLast((e) => e.action === 'permission.refused')).toMatchObject({
      after: { permission: 'accounts.view' },
    });
  });
});
