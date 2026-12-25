import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { POST as deleteAccount } from '@/app/api/v1/account/delete/route';
import { POST as restoreAccount } from '@/app/api/v1/account/restore/route';
import { GET as getAccount } from '@/app/api/v1/account/route';
import { GET as myAccounts } from '@/app/api/v1/me/accounts/route';
import { POST as deleteLogin } from '@/app/api/v1/me/delete-login/route';
import { POST as restoreLogin } from '@/app/api/v1/me/restore-login/route';
import { GET as getMe } from '@/app/api/v1/me/route';
import { GET as getExport } from '@/app/api/v1/privacy/exports/[exportId]/route';
import { GET as listTasks, POST as createTask } from '@/app/api/v1/tasks/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';

import { contractErrors } from '../support/openapi';
import {
  apiRequest,
  call,
  createTestApp,
  OWNER_EMAIL,
  reauth,
  signInOwner,
  type TestApp,
} from './support/app';
import { seedMember } from './support/db';
import { accountTables, countRows, seedEveryArea } from './support/slice9';

/** CR-020 C7 (US-115; RULE-109, RULE-121, RULE-122; ADR-032 §5..§7). */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Json = Record<string, unknown>;
let app: TestApp;
let owner: string;
let account: string;
beforeEach(async () => {
  app = await createTestApp();
  account = app.owner.accountId;
  await app.db.query(`update public.owner_settings set ui_language = 'en', time_zone = 'Asia/Riyadh'`);
  owner = await signInOwner(app);
  app.codeMailer.service.length = 0;
});
afterEach(() => app.close());

const json = async (res: Response) => (await res.json()) as Json;
const mails = () => app.codeMailer.service.map((m) => `${m.to}: ${m.subject}`);
const one = async <T = Json>(sql: string, params: unknown[] = []) =>
  (await app.db.query(sql, params))[0] as T;
const count = async (from: string, params: unknown[] = []) =>
  (await one<{ n: number }>(`select count(*)::int as n from ${from}`, params)).n;

async function session(userId = app.owner.userId, accountId: string | null = account): Promise<string> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [accountId, userId, sha256Hex(token), app.clock.now()],
  );
  return `${SESSION_COOKIE}=${token}`;
}
async function organization(): Promise<void> {
  await app.db.query(`update public.account set type = 'organization', name = 'Alpha Co' where id = $1`, [
    account,
  ]);
}
async function member(email: string, role: 'admin' | 'member' = 'member') {
  const userId = await seedMember(app.pg, account, email, role);
  return { userId, cookie: await session(userId) };
}
async function remove(phrase = 'DELETE MY ACCOUNT', cookie = owner): Promise<Response> {
  const res = await call(
    deleteAccount,
    apiRequest('POST', '/account/delete', {
      cookie,
      body: { confirmationPhrase: phrase },
      headers: { 'x-reauth-token': await reauth(app, cookie) },
    }),
  );
  await app.settle();
  return res;
}
async function removeLogin(phrase = 'DELETE MY LOGIN', cookie = owner): Promise<Response> {
  const res = await call(
    deleteLogin,
    apiRequest('POST', '/me/delete-login', {
      cookie,
      body: { confirmationPhrase: phrase },
      headers: { 'x-reauth-token': await reauth(app, cookie) },
    }),
  );
  await app.settle();
  return res;
}
const restore = (cookie = owner) => call(restoreAccount, apiRequest('POST', '/account/restore', { cookie }));
const tasks = (cookie: string) => call(listTasks, apiRequest('GET', '/tasks', { cookie }));
const addTask = (cookie: string, title: string) =>
  call(
    createTask,
    apiRequest('POST', '/tasks', { cookie, body: { title }, headers: { 'idempotency-key': randomUUID() } }),
  );
async function later(ms: number): Promise<void> {
  app.clock.advance(ms);
  await app.tick();
  await app.settle();
}
const code = async (res: Response) => `${res.status} ${(await json(res)).code}`;

describe('US-115 delete an account (API-165, API-166)', () => {
  it('US-115 TC-427 EC-213 the owner deletes a team, everything stops, and it comes back complete', async () => {
    await organization();
    const ali = await member('ali@y.example');
    await addTask(ali.cookie, 'Mine');
    const [ready, building] = [randomUUID(), randomUUID()];
    await app.store.put(`exports/${account}/${ready}.zip`, 'PK', 'application/zip');
    await app.db.query(
      `insert into public.export_job (id, account_id, owner_user_id, status, storage_key, ready_at)
       values ($1, $2, $3, 'ready', $4, $5)`,
      [ready, account, app.owner.userId, `exports/${account}/${ready}.zip`, app.clock.now()],
    );
    await app.db.query(
      `insert into public.export_job (id, account_id, owner_user_id, status) values ($1, $2, $3, 'queued')`,
      [building, account, app.owner.userId],
    );
    expect(await code(await remove('alpha'))).toBe('422 DELETE_CONFIRMATION_MISMATCH');
    const res = await remove(' Alpha  Co ');
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(contractErrors('AccountDeletion', body)).toEqual([]);
    expect(body).toEqual({
      state: 'deleting',
      deleteAfter: new Date(app.clock.now().getTime() + 30 * DAY).toISOString(),
    });
    // The member is out; the owner sees only the account itself and the export that was ready.
    expect((await tasks(ali.cookie)).status).toBe(401);
    expect(await code(await tasks(await session(ali.userId)))).toBe('403 MEMBERSHIP_ENDED');
    expect(await code(await tasks(owner))).toBe('403 ACCOUNT_DELETING');
    expect(await code(await addTask(owner, 'No'))).toBe('403 ACCOUNT_DELETING');
    expect(await code(await remove('Alpha Co'))).toBe('403 ACCOUNT_DELETING');
    expect(
      await json(await call(getAccount, apiRequest('GET', '/account', { cookie: owner }))),
    ).toMatchObject({
      state: 'deleting',
      deleteAfter: body.deleteAfter,
    });
    const file = await call(getExport, apiRequest('GET', `/privacy/exports/${ready}`, { cookie: owner }), {
      exportId: ready,
    });
    expect(await json(file)).toMatchObject({ status: 'ready', downloadUrl: expect.any(String) });
    expect(await one(`select status from public.export_job where id = $1`, [building])).toEqual({
      status: 'cancelled',
    });
    expect(mails()).toEqual([
      `${OWNER_EMAIL}: Alpha Co will be deleted on 21 Dec 2026, 12:00`,
      'ali@y.example: You no longer have access to Alpha Co',
    ]);

    // Day 29: everything is back.
    app.clock.advance(29 * DAY);
    const back = await restore(await session());
    expect(back.status).toBe(200);
    const restored = await json(back);
    expect(contractErrors('Account', restored)).toEqual([]);
    expect(restored).toMatchObject({ state: 'active', deleteAfter: null });
    expect((await json(await tasks(await session(ali.userId)))).items).toHaveLength(1);
    expect(await code(await restore(await session()))).toBe('409 CONFLICT');
    expect(
      (
        await app.db.query<{ event: string }>(
          `select event from public.activity_log where event like 'account_%' order by created_at`,
        )
      ).map((e) => e.event),
    ).toEqual(['account_deleted', 'account_restored']);
  });

  it('US-115 RULE-121 only the owner, only with a fresh password and code', async () => {
    await organization();
    const mona = await member('mona@z.example', 'admin');
    const request = (cookie: string) =>
      call(
        deleteAccount,
        apiRequest('POST', '/account/delete', { cookie, body: { confirmationPhrase: 'Alpha Co' } }),
      );
    expect(await code(await request(mona.cookie))).toBe('403 FORBIDDEN');
    expect(await code(await request(owner))).toBe('403 REAUTH_REQUIRED');
    expect(await code(await restore(mona.cookie))).toBe('403 FORBIDDEN');
    expect(await one(`select state from public.account where id = $1`, [account])).toEqual({
      state: 'active',
    });
  });

  it('US-115 TC-428 TC-429 EC-212 EC-215 reminders on day 23 and 29, then nothing is left', async () => {
    await seedEveryArea(app);
    const tables = await accountTables(app);
    expect(app.store.objects.size).toBeGreaterThan(0);
    await app.db.query(`update public.owner_settings set ui_language = 'en'`);
    await remove('احذف حسابي');
    app.codeMailer.service.length = 0;
    await later(23 * DAY - HOUR);
    expect(mails()).toEqual([]);
    await later(2 * HOUR);
    await later(HOUR);
    expect(mails()).toEqual([
      expect.stringMatching(/Reminder: your account will be deleted on 21 Dec 2026/u),
    ]);
    await later(6 * DAY);
    await later(HOUR);
    expect(mails()).toHaveLength(2);
    const { d: end } = await one<{ d: Date }>(`select delete_after as d from public.account`);
    app.clock.advance(new Date(end).getTime() - app.clock.now().getTime() - 1);
    await app.tick();
    expect(await count('public.account')).toBe(1);
    app.clock.advance(1);
    expect(await code(await restore(await session()))).toBe('410 GONE');
    await later(HOUR);
    for (const table of tables) expect([table, await countRows(app, table, account)]).toEqual([table, 0]);
    expect(await count('public.account')).toBe(0);
    expect([...app.store.objects.keys()].filter((k) => k.includes(account))).toEqual([]);
    expect(await one(`select id, kind from platform.deletion_record`)).toEqual({
      id: account,
      kind: 'individual',
    });
    // The login stays, and says so.
    const menu = await call(
      myAccounts,
      apiRequest('GET', '/me/accounts', { cookie: await session(app.owner.userId, null) }),
    );
    expect(await json(menu)).toMatchObject({ accounts: [] });
  });

  it('US-115 RULE-121 while the file storage does not answer, nothing is lost; the next run finishes', async () => {
    await app.store.put(`documents/${account}/${randomUUID()}/a.pdf`, 'x', 'application/pdf');
    await remove();
    const list = app.store.list.bind(app.store);
    app.store.list = () => Promise.reject(new Error('down'));
    await later(30 * DAY + HOUR);
    expect(await count('public.account')).toBe(1);
    app.store.list = list;
    await later(HOUR);
    expect(await count('public.account')).toBe(0);
    expect(app.store.objects.size).toBe(0);
  });

  it('US-115 EC-174 an account that was never activated and is empty is gone at once', async () => {
    await app.db.query(`update public.account set state = 'read_only', activated_at = null`);
    await app.db.query(`delete from public.account_subscription`);
    await app.db.query(`delete from public.ai_connection`);
    const res = await remove();
    expect(await json(res)).toEqual({ state: 'deleted', deleteAfter: null });
    expect(await count('public.account')).toBe(0);
    expect(mails()).toEqual([]);
    const me = await call(getMe, apiRequest('GET', '/me', { cookie: owner }));
    expect(me.status).toBe(200);
  });
});

describe('US-115 delete a login (API-144, API-145)', () => {
  it('US-115 TC-430 EC-214 refused while the person owns a team, also one that is being deleted', async () => {
    await organization();
    expect(await code(await removeLogin())).toBe('409 OWNS_ORGANIZATION');
    await remove('Alpha Co');
    expect(await code(await removeLogin())).toBe('409 OWNS_ORGANIZATION');
    expect(await one(`select state from identity.login where user_id = $1`, [app.owner.userId])).toEqual({
      state: 'active',
    });
  });

  it('US-115 TC-430 the login and the personal account go together and come back together; the team does not', async () => {
    const team = randomUUID();
    await app.db.query(
      `insert into public.account (id, type, name, state, activated_at) values ($1, 'organization', 'Beta', 'active', now())`,
      [team],
    );
    await seedMember(app.pg, team, 'boss@b.example', 'admin');
    await app.db.query(`update public.membership set role = 'owner' where account_id = $1`, [team]);
    await app.db.query(
      `insert into public.membership (account_id, user_id, role, account_type) values ($1, $2, 'member', 'organization')`,
      [team, app.owner.userId],
    );
    expect(await code(await removeLogin('delete'))).toBe('422 DELETE_CONFIRMATION_MISMATCH');
    const res = await removeLogin();
    const body = await json(res);
    expect(contractErrors('LoginDeletion', body)).toEqual([]);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(mails()).toEqual([`${OWNER_EMAIL}: Your login will be deleted on 21 Dec 2026, 12:00`]);
    expect((await call(getMe, apiRequest('GET', '/me', { cookie: owner }))).status).toBe(401);

    // Signing in works, for one thing only.
    const again = await signInOwner(app);
    expect((await call(getMe, apiRequest('GET', '/me', { cookie: again }))).status).toBe(200);
    expect(await code(await tasks(again))).toBe('403 LOGIN_DELETING');
    expect(await code(await restore(again))).toBe('403 LOGIN_DELETING');
    const back = await call(restoreLogin, apiRequest('POST', '/me/restore-login', { cookie: again }));
    const mine = await json(back);
    expect(contractErrors('MyAccounts', mine)).toEqual([]);
    expect(mine.accounts).toEqual([expect.objectContaining({ accountId: account, state: 'active' })]);
    expect((await tasks(again)).status).toBe(200);
    expect(
      await one(`select state from public.membership where account_id = $1 and user_id = $2`, [
        team,
        app.owner.userId,
      ]),
    ).toEqual({ state: 'left' });
  });

  it('US-115 RULE-122 after 30 days the login is erased; the person can sign up again', async () => {
    await removeLogin();
    const again = await session();
    await later(30 * DAY + HOUR);
    expect(await count('public.app_user')).toBe(0);
    expect(await count('public.account')).toBe(0);
    expect(app.provider.calls).toContain('deleteUser');
    expect((await call(getMe, apiRequest('GET', '/me', { cookie: again }))).status).toBe(401);
    expect(
      (await app.db.query<{ kind: string }>(`select kind from platform.deletion_record order by kind`)).map(
        (r) => r.kind,
      ),
    ).toEqual(['individual', 'login']);
  });
});

describe('RULE-109 EC-195 what a person who left kept for themselves', () => {
  it('TC-410 is there on day 29 and gone on day 30; shared knowledge stays', async () => {
    await organization();
    const ali = await member('ali@y.example');
    await addTask(ali.cookie, 'Mine');
    await addTask(owner, 'Of the owner');
    const [own, shared] = [randomUUID(), randomUUID()];
    for (const [id, scope] of [
      [own, 'private'],
      [shared, 'account'],
    ]) {
      await app.db.query(
        `insert into public.document (id, account_id, owner_user_id, filename, mime_type, size_bytes, sha256, status, storage_key, purpose)
         values ($1, $2, $3, $4, 'text/plain', 1, md5($4) || md5($4), 'ready', $5, 'knowledge')`,
        [id, account, ali.userId, `${scope}.txt`, `documents/${account}/${id}/f`],
      );
      await app.db.query(`update public.document set share_scope = $2 where id = $1`, [id, scope]);
      await app.store.put(`documents/${account}/${id}/f`, 'x', 'text/plain');
    }
    await app.db.query(
      `update public.membership set state = 'left', ended_at = $2, private_purge_at = $3 where user_id = $1`,
      [ali.userId, app.clock.now(), new Date(app.clock.now().getTime() + 30 * DAY)],
    );
    await later(29 * DAY);
    expect(await count(`public.task where title = 'Mine'`)).toBe(1);
    await later(DAY + HOUR);
    expect(await count(`public.task where title = 'Mine'`)).toBe(0);
    expect(await count(`public.task`)).toBe(1);
    expect((await app.db.query(`select id from public.document`)).map((d) => d.id)).toEqual([shared]);
    expect([...app.store.objects.keys()]).toEqual([`documents/${account}/${shared}/f`]);
    expect(
      await one(`select private_purge_at from public.membership where user_id = $1`, [ali.userId]),
    ).toEqual({
      private_purge_at: null,
    });
  });
});
