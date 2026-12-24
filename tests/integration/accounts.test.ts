import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GET as getAccount, PATCH as patchAccount } from '@/app/api/v1/account/route';
import { POST as signUp } from '@/app/api/v1/auth/sign-up/route';
import { POST as verifySignUp } from '@/app/api/v1/auth/sign-up/verify/route';
import { GET as listAccounts, POST as createAccount } from '@/app/api/v1/me/accounts/route';
import { POST as switchAccount } from '@/app/api/v1/me/active-account/route';
import { GET as getMe } from '@/app/api/v1/me/route';
import { GET as listNotifications } from '@/app/api/v1/notifications/route';
import { POST as realtimeToken } from '@/app/api/v1/realtime/token/route';
import { GET as listTasks, POST as createTask } from '@/app/api/v1/tasks/route';

import { apiRequest, call, cookieFrom, createTestApp, signInOwner, type TestApp } from './support/app';

const MINUTE = 60_000;
let app: TestApp;
let cookie: string;
beforeEach(async () => {
  app = await createTestApp(
    { SUPABASE_JWT_SECRET: 'j'.repeat(40) },
    { botCheck: { verify: async () => true } },
  );
  cookie = await signInOwner(app);
});
afterEach(() => app.close());

const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T;
const create = (body: unknown, key = randomUUID(), as = cookie) =>
  call(
    createAccount,
    apiRequest('POST', '/me/accounts', { cookie: as, body, headers: { 'idempotency-key': key } }),
  );
const open = (accountId: string, as = cookie) =>
  call(switchAccount, apiRequest('POST', '/me/active-account', { cookie: as, body: { accountId } }));
const organization = { accountType: 'organization', organizationName: 'Acme', uiLanguage: 'en' };

describe('US-105 US-106 the account menu, new accounts and the switch (CR-020 C2; API-135..137)', () => {
  it('US-106 TC-381 a new organization waits for activation, is open at once and is in the menu', async () => {
    const res = await create(organization);
    expect(res.status).toBe(201);
    const { accountId, subscription } = (await res.json()) as { accountId: string; subscription: unknown };
    expect(subscription).toMatchObject({ status: 'none', live: false, endsAt: null });
    const menu = await json(await call(listAccounts, apiRequest('GET', '/me/accounts', { cookie })));
    expect(menu).toEqual({
      accounts: [
        expect.objectContaining({
          accountId: app.owner.accountId,
          type: 'individual',
          name: null,
          role: 'owner',
          state: 'active',
          subscription: expect.objectContaining({ status: 'active', live: true, endsAt: null }),
        }),
        expect.objectContaining({
          accountId,
          type: 'organization',
          name: 'Acme',
          role: 'owner',
          state: 'read_only',
        }),
      ],
      pendingInvitations: [],
      lastAccountId: accountId,
    });
    // The old screen is refused (EC-184); reading works and writing waits for activation in the new account.
    const task = { title: 'Call the bank' };
    const post = (account: string) =>
      call(
        createTask,
        apiRequest('POST', '/tasks', {
          cookie,
          account,
          body: task,
          headers: { 'idempotency-key': randomUUID() },
        }),
      );
    expect(await json(await post(app.owner.accountId))).toMatchObject({ code: 'ACCOUNT_SWITCHED' });
    expect((await call(listTasks, apiRequest('GET', '/tasks', { cookie, account: accountId }))).status).toBe(
      200,
    );
    expect(await json(await post(accountId))).toMatchObject({ code: 'ACCOUNT_READ_ONLY' });
  });

  it('US-103 TC-383 EC-171 a second individual account is refused; a repeated request makes one organization', async () => {
    const second = await create({ accountType: 'individual', uiLanguage: 'en' });
    expect(second.status).toBe(409);
    expect(await json(second)).toMatchObject({ code: 'INDIVIDUAL_ACCOUNT_EXISTS' });
    const key = randomUUID();
    const first = await json(await create(organization, key));
    expect(await json(await create(organization, key))).toEqual(first);
    expect(await json(await create({ ...organization, organizationName: 'Other' }, key))).toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
    const [{ n }] = (await app.db.query<{ n: number }>(`select count(*)::int as n from public.account`)) as [
      { n: number },
    ];
    expect(n).toBe(2);
    // Two organizations may have the same name (EC-223).
    expect((await create(organization)).status).toBe(201);
  });

  it('US-105 TC-397 EC-184 switching keeps the session, asks for no code and shows only the open account', async () => {
    const { accountId } = await json<{ accountId: string }>(await create(organization));
    expect((await open(app.owner.accountId)).status).toBe(200);
    const mine = await json(await call(getAccount, apiRequest('GET', '/account', { cookie })));
    expect(mine).toMatchObject({
      id: app.owner.accountId,
      type: 'individual',
      name: null,
      myRole: 'owner',
      state: 'active',
    });
    expect(
      (await call(getAccount, apiRequest('GET', '/account', { cookie, account: accountId }))).status,
    ).toBe(409);
    expect((await call(getAccount, apiRequest('GET', '/account', { cookie, account: null }))).status).toBe(
      409,
    );
    // The next sign-in opens the account used last (US-105).
    await open(accountId);
    const again = await signInOwner(app);
    expect(
      (await call(getAccount, apiRequest('GET', '/account', { cookie: again, account: accountId }))).status,
    ).toBe(200);
    const events = await app.db.query<{ event: string }>(
      `select event from identity.login_activity order by created_at, event`,
    );
    expect(events.map((e) => e.event)).toContain('account_opened');
  });

  it('US-105 SEC-070 an account of somebody else, a made-up one and one I left are all "not found"', async () => {
    const up = await call(
      signUp,
      apiRequest('POST', '/auth/sign-up', {
        body: {
          email: 'other@example.test',
          password: ['Quiet', '-', 'River', '4', 'Sun'].join(''),
          accountType: 'individual',
          uiLanguage: 'en',
          acceptTerms: true,
          botToken: 't',
        },
      }),
    );
    await app.settle();
    const { signUpToken } = (await up.json()) as { signUpToken: string };
    const other = await call(
      verifySignUp,
      apiRequest('POST', '/auth/sign-up/verify', {
        body: { signUpToken, code: app.codeMailer.last('sign_up') },
      }),
    );
    const otherAccount = ((await other.json()) as { accountId: string }).accountId;
    const { accountId } = await json<{ accountId: string }>(await create(organization));
    await open(app.owner.accountId);
    await app.db.query(`update public.account set state = 'deactivated' where id = $1`, [accountId]);
    expect(await json(await open(accountId))).toMatchObject({ code: 'ACCOUNT_DEACTIVATED' });
    for (const id of [otherAccount, randomUUID()]) expect((await open(id)).status).toBe(404);
    const menu = (await json(await call(listAccounts, apiRequest('GET', '/me/accounts', { cookie })))) as {
      accounts: unknown[];
    };
    expect(menu.accounts).toHaveLength(2);
    const theirs = (await json(
      await call(listAccounts, apiRequest('GET', '/me/accounts', { cookie: cookieFrom(other) })),
    )) as { accounts: { accountId: string }[] };
    expect(theirs.accounts.map((a) => a.accountId)).toEqual([otherAccount]);
  });

  it('US-106 TC-381 RULE-107 the owner renames an active organization; not an individual account, not while it waits', async () => {
    const rename = (name: unknown, account: string) =>
      call(patchAccount, apiRequest('PATCH', '/account', { cookie, account, body: { name } }));
    expect((await rename('Mine', app.owner.accountId)).status).toBe(403);
    const { accountId } = await json<{ accountId: string }>(await create(organization));
    expect(await json(await rename('New name', accountId))).toMatchObject({ code: 'ACCOUNT_READ_ONLY' });
    await app.db.query(`update public.account set state = 'active', activated_at = now() where id = $1`, [
      accountId,
    ]);
    expect(await json(await rename('  Nile   Trading ', accountId))).toMatchObject({ name: 'Nile Trading' });
    for (const bad of ['', 'x', ' - ', 'x'.repeat(81)])
      expect((await rename(bad, accountId)).status).toBe(400);
    const [log] = await app.db.query<{ metadata: unknown }>(
      `select metadata from public.activity_log where account_id = $1 and event = 'settings_changed'`,
      [accountId],
    );
    expect(log?.metadata).toEqual({ fields: 'organizationName' });
  });

  it('US-105 API-146 usage counts the open account only', async () => {
    const mine = (await json(
      await call(getAccount, apiRequest('GET', '/account', { cookie })),
    )) as unknown as { usage: Record<string, number>; limits: Record<string, number> };
    expect(mine.usage).toMatchObject({ members: 1, openInvitations: 0, storageBytes: 0, activeTasks: 0 });
    expect(mine.usage.agents).toBeGreaterThan(0);
    expect(mine.limits).toMatchObject({ seats: 1 });
  });
});

describe('RULE-065 30 minutes without activity (CR-020 C2; ADR-038 §2, SEC-082, W-C2e)', () => {
  const me = () => call(getMe, apiRequest('GET', '/me', { cookie }));
  const background = () => call(listNotifications, apiRequest('GET', '/notifications', { cookie }));

  it('RULE-065 TC-476 work keeps the session open; after 30 quiet minutes it ends', async () => {
    for (let i = 0; i < 4; i += 1) {
      app.clock.advance(29 * MINUTE);
      expect((await me()).status).toBe(200);
    }
    app.clock.advance(30 * MINUTE);
    const ended = await me();
    expect(ended.status).toBe(401);
    expect(await json(ended)).toMatchObject({ code: 'SESSION_IDLE_TIMEOUT' });
    expect((await me()).status).toBe(401);
  });

  it('RULE-065 TC-476 EC-239 SEC-082 a tab that only refreshes by itself ends after 30 minutes, whatever headers it sends', async () => {
    for (let minute = 5; minute < 30; minute += 5) {
      app.clock.advance(5 * MINUTE);
      expect((await background()).status).toBe(200);
      const res = await call(
        realtimeToken,
        apiRequest('POST', '/realtime/token', { cookie, headers: { 'x-activity': '1' } }),
      );
      expect(res.status).toBe(200);
    }
    app.clock.advance(5 * MINUTE);
    expect(await json(await background())).toMatchObject({ code: 'SESSION_IDLE_TIMEOUT' });
  });

  it('RULE-065 W-C2e the live-update token ends with the session: at the idle limit and at 12 hours', async () => {
    const expiry = async () => {
      const res = await call(realtimeToken, apiRequest('POST', '/realtime/token', { cookie }));
      return (
        (Date.parse(((await res.json()) as { expiresAt: string }).expiresAt) - app.clock.now().getTime()) /
        MINUTE
      );
    };
    expect(await expiry()).toBeCloseTo(10, 1);
    app.clock.advance(26 * MINUTE);
    expect(await expiry()).toBeCloseTo(4, 1);
    const started = app.clock.now().getTime() - 26 * MINUTE;
    while (app.clock.now().getTime() - started < 12 * 60 * MINUTE - 5 * MINUTE) {
      await me();
      app.clock.advance(
        Math.min(20 * MINUTE, 12 * 60 * MINUTE - 3 * MINUTE - (app.clock.now().getTime() - started)),
      );
    }
    expect(await expiry()).toBeLessThanOrEqual(5);
    app.clock.advance(5 * MINUTE);
    expect((await me()).status).toBe(401);
  });
});
