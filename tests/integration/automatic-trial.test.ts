import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GET as getSettings, PATCH as patchSettings } from '@/app/api/v1/admin/settings/route';
import { POST as signUp } from '@/app/api/v1/auth/sign-up/route';
import { POST as verifySignUp } from '@/app/api/v1/auth/sign-up/verify/route';
import { GET as listAccounts, POST as createAccount } from '@/app/api/v1/me/accounts/route';
import { POST as createInvitation } from '@/app/api/v1/account/invitations/route';
import { POST as createTask } from '@/app/api/v1/tasks/route';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, cookieFrom, createTestApp, signInOwner, type TestApp } from './support/app';
import { seedOrganization } from './support/db';
import {
  auditLog,
  invitationLink,
  PLATFORM_OWNER_ID,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
} from './support/staff';

/** CR-021 (US-103, US-127; ADR-040 §7): the trial of a new person starts by itself, with a switch and a daily limit. */

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp(STAFF_ENV, { botCheck: { verify: async () => true } });
});
afterEach(() => app.close());

type Body = Record<string, unknown>;
interface Account {
  accountId: string;
  type: string;
  state: string;
  subscription: { status: string; live: boolean; startsAt: string | null; endsAt: string | null };
}
const json = async <T = Body>(res: Response) => (await res.json()) as T;
const setting = (values: string) => app.db.query(`update platform.setting set ${values}`);

/** Signs up and confirms the code, as the page does. */
async function person(email: string, over: Body = {}): Promise<{ cookie: string; accounts: Account[] }> {
  const up = await call(
    signUp,
    apiRequest('POST', '/auth/sign-up', {
      body: {
        email,
        password: ['Quiet', '-', 'River', '4', 'Sun'].join(''),
        uiLanguage: 'en',
        timeZone: 'Asia/Dubai',
        acceptTerms: true,
        botToken: 't',
        ...over,
      },
    }),
  );
  if (up.status !== 202) throw new Error(await up.text());
  await app.settle();
  const { signUpToken } = await json<{ signUpToken: string }>(up);
  const done = await call(
    verifySignUp,
    apiRequest('POST', '/auth/sign-up/verify', {
      body: { signUpToken, code: app.codeMailer.last('sign_up') },
    }),
  );
  if (done.status !== 201) throw new Error(await done.text());
  await app.settle();
  const cookie = cookieFrom(done);
  return { cookie, accounts: await accountsOf(cookie) };
}
async function accountsOf(cookie: string): Promise<Account[]> {
  const res = await call(listAccounts, apiRequest('GET', '/me/accounts', { cookie }));
  return (await json<{ accounts: Account[] }>(res)).accounts;
}
const personalAccount = (cookie: string) =>
  call(
    createAccount,
    apiRequest('POST', '/me/accounts', {
      cookie,
      account: null,
      headers: { 'idempotency-key': randomUUID() },
      body: { accountType: 'individual', uiLanguage: 'en' },
    }),
  );
const task = (cookie: string, account: string) =>
  call(
    createTask,
    apiRequest('POST', '/tasks', {
      cookie,
      account,
      headers: { 'idempotency-key': randomUUID() },
      body: { title: 'Call the bank' },
    }),
  );
const WAITS = { state: 'read_only', subscription: { status: 'none', live: false } };
const TRIAL = { state: 'active', subscription: { status: 'trial', live: true } };

describe('US-103 US-127 the trial starts by itself (RULE-120)', () => {
  it('TC-498 the personal account is active with the days of the plan; one notice with the end date; work goes on at once', async () => {
    app.email.sent.length = 0;
    const { cookie, accounts } = await person('new@example.test');
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ type: 'individual', ...TRIAL });
    const [{ accountId, subscription }] = accounts as [Account];
    expect(Date.parse(subscription.endsAt!) - Date.parse(subscription.startsAt!)).toBe(14 * 86_400_000);
    expect((await task(cookie, accountId)).status).toBe(201);
    const notices = await app.db.query<{ title: string }>(
      `select title from public.notification where account_id = $1`,
      [accountId],
    );
    expect(notices).toEqual([
      { title: expect.stringMatching(/^Your account is active\. Your trial runs until .*20\d\d/u) },
    ]);
    expect(app.email.sent).toHaveLength(1);
  });

  it('TC-498 EC-255 no default trial plan, or a failure: the sign-up works, the account waits, nothing is half done', async () => {
    app.email.sent.length = 0;
    await app.db.query(`update platform.plan set archived_at = now() where code = 'trial-individual'`);
    expect((await person('no-plan@example.test')).accounts[0]).toMatchObject(WAITS);
    await app.db.query(`update platform.plan set archived_at = null where code = 'trial-individual'`);
    await app.db.query(
      `alter table public.account_subscription add constraint test_fails check (status <> 'trial') not valid`,
    );
    expect((await person('fails@example.test')).accounts[0]).toMatchObject(WAITS);
    expect(await app.db.query(`select 1 from platform.automatic_trial`)).toEqual([]);
    expect(app.email.sent).toHaveLength(0);
  });

  it('TC-499 EC-252 an invited person gets no trial, also not with a personal account later', async () => {
    const team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
    const owner = await signInOwner(app);
    await app.db.query(`update ops.user_session set account_id = $1`, [team]);
    const invited = await call(
      createInvitation,
      apiRequest('POST', '/account/invitations', {
        cookie: owner,
        account: team,
        headers: { 'idempotency-key': randomUUID() },
        body: { email: 'ali@example.test', role: 'member' },
      }),
    );
    expect(invited.status).toBe(201);
    await app.settle();
    const mail = JSON.stringify(app.codeMailer.service.findLast((m) => m.to === 'ali@example.test'));
    const invitationToken = /\/invitations\/([A-Za-z0-9_-]+)/.exec(mail)![1];
    const ali = await person('ali@example.test', { invitationToken });
    expect(ali.accounts.map((a) => a.accountId)).toEqual([team]);

    expect((await personalAccount(ali.cookie)).status).toBe(201);
    const mine = (await accountsOf(ali.cookie)).find((a) => a.type === 'individual')!;
    expect(mine).toMatchObject(WAITS);
    expect(await json(await task(ali.cookie, mine.accountId))).toMatchObject({ code: 'ACCOUNT_READ_ONLY' });
  });

  it('TC-499 EC-252 SEC-090 one trial per login: not for a new personal account, a team or an account staff changed', async () => {
    const start = async (accountId: string) =>
      (
        await app.db.query<{ outcome: string }>(`select outcome from app.start_automatic_trial($1)`, [
          accountId,
        ])
      )[0]!.outcome;
    const { cookie, accounts } = await person('again@example.test');
    const first = accounts[0]!.accountId;
    expect(await start(first)).toBe('not_new');
    await app.db.query(`update public.account set state = 'read_only' where id = $1`, [first]);
    expect(await start(first)).toBe('not_new'); // set by staff
    await app.db.query(`update ops.user_session set account_id = null where account_id = $1`, [first]);
    await app.db.query(`delete from public.account where id = $1`, [first]);
    expect((await personalAccount(cookie)).status).toBe(201);
    const [second] = await accountsOf(cookie);
    expect(second).toMatchObject(WAITS);
    expect(await start(second!.accountId)).toBe('not_new');
    expect(await start(await seedOrganization(app.pg, app.owner.userId, 'Alpha Co'))).toBe('not_new');
  });

  it('TC-499 EC-254 after the daily limit new accounts wait; the next UTC day they start again', async () => {
    await setting('automatic_trials_per_day = 2');
    const states = async (...names: string[]) => {
      const all: string[] = [];
      for (const name of names) all.push((await person(`${name}@example.test`)).accounts[0]!.state);
      return all;
    };
    expect(await states('one', 'two', 'three')).toEqual(['active', 'active', 'read_only']);
    await app.db.query(`update platform.automatic_trial set started_at = started_at - interval '1 day'`);
    expect(await states('four')).toEqual(['active']);
  });

  it('SEC-090 only the system connection can start a trial, and customers cannot read who had one', async () => {
    for (const role of ['msq_app', 'msq_global', 'msq_staff', 'authenticated'])
      for (const sql of [
        `select * from app.start_automatic_trial(gen_random_uuid())`,
        `select * from platform.automatic_trial`,
        `update platform.setting set automatic_trials_per_day = 10000`,
      ])
        await expect(
          app.pg.transaction(async (tx) => {
            await tx.exec(`set local role ${role}`);
            await tx.query(sql);
          }),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
  });
});

describe('US-127 the switch (API-226, API-227; TC-500)', () => {
  const read = (cookie: string) => call(getSettings, staffRequest('GET', '/admin/settings', { cookie }));
  const change = (cookie: string, body: Body) =>
    call(patchSettings, staffRequest('PATCH', '/admin/settings', { cookie, body }));

  it('TC-500 EC-253 only the platform owner, with a reason, logged; only accounts made afterwards follow it', async () => {
    const owner = await setUpOwner(app);
    const every = [
      'accounts.view',
      'members.view',
      'usage.view',
      'errors.view',
      'accounts.state',
      'accounts.limits',
      'catalogue.manage',
    ] as const;
    const helper = await setUpStaff(
      app,
      'manager@example.test',
      await invitationLink(app, 'manager@example.test', [...every]),
    );
    const running = await person('running@example.test');
    const body = await json(await read(helper.cookie));
    expect(contractErrors('PlatformSettings', body)).toEqual([]);
    expect(body).toMatchObject({
      automaticTrialStart: true,
      automaticTrialsPerDay: 50,
      automaticTrialsToday: 1,
    });

    const off = { automaticTrialStart: false, reason: ' Too many robots ' };
    expect((await change(helper.cookie, off)).status).toBe(403);
    // By action: refusals carry the clock of the test, changes that of the database.
    const logged = async (action: string) => (await auditLog(app)).filter((e) => e.action === action);
    expect((await logged('permission.refused')).at(-1)).toMatchObject({
      outcome: 'refused',
      after: { permission: 'settings.change' },
    });
    for (const bad of [
      { automaticTrialStart: false },
      { ...off, reason: '  ' },
      { reason: 'nothing' },
      { ...off, automaticTrialsPerDay: 10_001 },
      { ...off, automaticTrialsPerDay: 1.5 },
    ])
      expect((await change(owner.cookie, bad)).status, JSON.stringify(bad)).toBe(400);
    const done = await change(owner.cookie, off);
    expect(done.status).toBe(200);
    expect(await json(done)).toMatchObject({ automaticTrialStart: false, automaticTrialsPerDay: 50 });
    const changes = await logged('setting.change');
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      actor_staff_id: PLATFORM_OWNER_ID,
      before: { automaticTrialStart: true, automaticTrialsPerDay: 50 },
      after: { automaticTrialStart: false, automaticTrialsPerDay: 50 },
      reason: 'Too many robots',
    });

    const waiting = await person('waiting@example.test');
    expect(waiting.accounts[0]).toMatchObject(WAITS);
    const on = { automaticTrialStart: true, automaticTrialsPerDay: 3, reason: 'Quiet again' };
    expect((await change(owner.cookie, on)).status).toBe(200);
    expect((await accountsOf(waiting.cookie))[0]).toMatchObject(WAITS);
    expect((await accountsOf(running.cookie))[0]).toEqual(running.accounts[0]);
    expect((await person('later@example.test')).accounts[0]).toMatchObject(TRIAL);
  });

  it('SEC-084 the database refuses anybody but the platform owner, and a change without a reason', async () => {
    const owner = await setUpOwner(app);
    const [other] = await app.db.query<{ id: string }>(
      `insert into platform.staff (email_norm, role, permissions, state, app_enrolled_at)
       values ('other@example.test', 'account_manager', '{accounts.state}', 'active', now()) returning id`,
    );
    const set = (staffId: string, reason: string) =>
      app.pg.transaction(async (tx) => {
        await tx.exec('set local role msq_staff');
        await tx.query(`select staff_view.set_platform_setting($1, false, null, $2, null)`, [
          staffId,
          reason,
        ]);
      });
    expect(owner.cookie).toBeTruthy();
    await expect(set(other!.id, 'x')).rejects.toThrow(/FORBIDDEN/);
    await expect(set(PLATFORM_OWNER_ID, ' ')).rejects.toThrow(/REASON_REQUIRED/);
  });
});
