import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as completeReset } from '@/app/api/v1/admin/auth/password-reset/complete/route';
import { POST as startReset } from '@/app/api/v1/admin/auth/password-reset/route';
import { POST as openKnowledge } from '@/app/api/v1/admin/knowledge-access/route';
import { GET as findLogin } from '@/app/api/v1/admin/logins/route';
import { POST as changeLogin } from '@/app/api/v1/admin/logins/[userId]/state/route';
import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { PUT as changeLimits } from '@/app/api/v1/staff/accounts/[accountId]/limits/route';
import { GET as openFile } from '@/app/api/v1/staff/knowledge/documents/[documentId]/route';
import { GET as openItem } from '@/app/api/v1/staff/knowledge/items/[itemId]/route';
import { GET as listKnowledge } from '@/app/api/v1/staff/knowledge/items/route';
import { GET as listThreads } from '@/app/api/v1/threads/route';
import { STAFF_PERMISSIONS } from '@/modules/staff-auth';

import { contractErrors } from '../support/openapi';
import {
  apiRequest,
  call,
  createTestApp,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  signInOwner,
  type TestApp,
} from './support/app';
import { seedOrganization } from './support/db';
import { seedEveryArea } from './support/slice9';
import {
  auditLog,
  invitationLink,
  nextCode,
  passwordOf,
  reauthStaff,
  setUpOwner,
  setUpStaff,
  signInStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-020 C3 part 3 (US-116, US-123, US-135): limits, customer logins, the forgotten portal password and knowledge access. */

type Body = Record<string, unknown>;
const json = async <T = Body>(res: Response) => (await res.json()) as T;
const refusal = async (res: Response) => `${res.status} ${(await json(res)).code as string}`;

let app: TestApp;
let owner: StaffPerson;
let manager: StaffPerson;
let organization: string;
let audited = 0;
const newAudit = async () => (await auditLog(app)).slice(audited);
/** The clock of the tests runs ahead of the database, so a new entry is found by its action, not by its place. */
const auditOf = async (action: string) => (await auditLog(app)).filter((e) => e.action === action);

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  await seedEveryArea(app);
  owner = await setUpOwner(app);
  const email = 'manager.limits@example.test';
  manager = await setUpStaff(
    app,
    email,
    await invitationLink(app, email, ['accounts.view', 'accounts.state', 'accounts.limits']),
  );
  organization = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co');
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  app.codeMailer.sent.length = 0;
  app.codeMailer.service.length = 0;
  audited = (await auditLog(app)).length;
});

const limits = (accountId: string, body: Body, cookie = owner.cookie) =>
  call(changeLimits, staffRequest('PUT', `/staff/accounts/${accountId}/limits`, { cookie, body }), {
    accountId,
  });

describe('US-116 limits of one account (RULE-124)', () => {
  it('TC-435 an own limit replaces the one of the plan, and null follows the plan again', async () => {
    const reason = 'Asked for more';
    const res = await limits(organization, { limits: { seats: 9, storageBytes: 40 }, reason });
    const body = await json(res);
    expect(contractErrors('AccountLimits', body)).toEqual([]);
    expect(body).toMatchObject({ seats: 9, storageBytes: 40 });
    const [entry] = (await auditOf('limits.change')).slice(-1);
    expect(entry).toMatchObject({ target_account_id: organization, reason });
    expect(entry!.before).toMatchObject({ seats: null });
    expect(entry!.after).toMatchObject({ seats: 9, storageBytes: 40, agents: null });
    // A limit that is not sent stays as it is.
    expect(await json(await limits(organization, { limits: { storageBytes: null }, reason }))).toMatchObject({
      seats: 9,
    });
    const choices = await app.container.staff.limitChoices(
      (await app.db.query<{ id: string }>(`select id from platform.staff where role = 'platform_owner'`))[0]!
        .id,
      organization,
    );
    expect(choices.own).toMatchObject({ seats: 9, storageBytes: null });
  });

  it('TC-435 EC-217 needs a reason and a sensible number; one person keeps one seat', async () => {
    expect(await refusal(await limits(organization, { limits: { seats: 3 } }))).toBe('422 REASON_REQUIRED');
    expect(await refusal(await limits(organization, { limits: { seats: 0 }, reason: 'x' }))).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await refusal(await limits(app.owner.accountId, { limits: { seats: 2 }, reason: 'x' }))).toBe(
      '400 VALIDATION_FAILED',
    );
  });

  it('SEC-079 only the platform owner gives more web searches than the plan has', async () => {
    const more = { limits: { platformSearchesPerMonth: 100_000 }, reason: 'x' };
    // A plan like one of a customer; the internal plan of the tests has far more.
    await app.db.query(
      `update public.account_subscription set plan_id = (select id from platform.plan where code = 'trial-individual')
       where account_id = $1`,
      [app.owner.accountId],
    );
    expect(await refusal(await limits(app.owner.accountId, more, manager.cookie))).toBe('403 FORBIDDEN');
    expect((await limits(app.owner.accountId, more)).status).toBe(200);
    // Somebody else may still change another limit, or take the searches down.
    const less = { limits: { platformSearchesPerMonth: 0 }, reason: 'x' };
    expect((await limits(app.owner.accountId, less, manager.cookie)).status).toBe(200);
    expect(
      (await limits(app.owner.accountId, { limits: { platformSearchesPerMonth: null }, reason: 'x' })).status,
    ).toBe(200);
  });

  it('RULE-157 tasks and searches of an organization are the totals of the team, which its owner divides', async () => {
    const own = { activeTasks: 40, platformSearchesPerMonth: 10 };
    expect(await json(await limits(organization, { limits: own, reason: 'x' }))).toMatchObject(own);
    const [parts] = await app.db.query<{ tasks: number; searches: number }>(
      `select sum(task_part)::int as tasks, sum(search_part)::int as searches from app.places_of($1, now())`,
      [organization],
    );
    expect(parts).toEqual({ tasks: 40, searches: 10 });
    const plan = { activeTasks: null, platformSearchesPerMonth: null };
    await json(await limits(organization, { limits: plan, reason: 'x' }));
  });
});

describe('US-116 a customer login (RULE-123)', () => {
  const find = (address: string, cookie = manager.cookie) =>
    call(
      findLogin,
      staffRequest('GET', `/admin/logins?${new URLSearchParams({ email: address })}`, { cookie }),
    );
  const change = (userId: string, body: Body, cookie = manager.cookie) =>
    call(changeLogin, staffRequest('POST', `/admin/logins/${userId}/state`, { cookie, body }), { userId });
  const enter = (password: string) =>
    call(signIn, apiRequest('POST', '/auth/sign-in', { body: { email: OWNER_EMAIL, password } }));

  it('TC-431 finds the exact address only, and writes it down', async () => {
    const page = await json<{ items: Body[] }>(await find(` ${OWNER_EMAIL.toUpperCase()} `));
    expect(contractErrors('LoginPage', page)).toEqual([]);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ userId: app.owner.userId, state: 'active' });
    expect((await auditOf('login.view')).length).toBeGreaterThan(0);
    expect((await json<{ items: Body[] }>(await find(OWNER_EMAIL.slice(0, 5)))).items).toEqual([]);
  });

  it('TC-434 EC-211 deactivated: signed out, no sign-in after the right password, data kept; active again it works', async () => {
    const cookie = await signInOwner(app);
    const threads = () => call(listThreads, apiRequest('GET', '/threads', { cookie }));
    expect((await threads()).status).toBe(200);
    const { userId } = app.owner;
    expect(await refusal(await change(userId, { state: 'deactivated' }))).toBe('422 REASON_REQUIRED');
    const res = await json(await change(userId, { state: 'deactivated', reason: 'Lost laptop' }));
    expect(contractErrors('LoginSummary', res)).toEqual([]);
    expect(res).toMatchObject({ state: 'deactivated' });
    expect((res.accounts as unknown[]).length).toBeGreaterThan(1);
    expect((await threads()).status).toBe(401);
    expect(await refusal(await enter(OWNER_PASSWORD))).toBe('403 LOGIN_DEACTIVATED');
    expect(await refusal(await enter('Wrong-Pass-1'))).toBe('401 INVALID_CREDENTIALS');
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.to)).toEqual([OWNER_EMAIL]);
    expect(app.codeMailer.sent).toEqual([]);
    expect(await refusal(await change(userId, { state: 'deactivated', reason: 'x' }))).toBe('409 CONFLICT');
    const [account] = await app.db.query<{ state: string }>(
      `select state from public.account where id = $1`,
      [app.owner.accountId],
    );
    expect(account!.state).toBe('active');
    expect((await change(userId, { state: 'active', reason: 'Found it' })).status).toBe(200);
    expect((await enter(OWNER_PASSWORD)).status).toBe(200);
  });

  it('EC-206 the customer login with the platform owner’s address is protected', async () => {
    await app.db.query(`update identity.login set email_norm = $1 where user_id = $2`, [
      owner.email,
      app.owner.userId,
    ]);
    expect(await refusal(await change(app.owner.userId, { state: 'deactivated', reason: 'x' }))).toBe(
      '409 PLATFORM_OWNER_PROTECTED',
    );
    await app.db.query(`update identity.login set email_norm = $1 where user_id = $2`, [
      OWNER_EMAIL,
      app.owner.userId,
    ]);
  });
});

describe('US-135 the forgotten portal password (RULE-137)', () => {
  const next = ['Other', '-', 'Gate', '5', 'Key'].join('');
  const start = (email: string) =>
    call(startReset, staffRequest('POST', '/admin/auth/password-reset', { body: { email } }));
  const begin = async (email: string) => {
    app.clock.advance(61_000);
    const { resetChallengeToken } = await json<{ resetChallengeToken: string }>(await start(email));
    await app.settle();
    return resetChallengeToken;
  };
  const complete = (resetChallengeToken: string, emailCode: string, code: string, body: Body = {}) =>
    call(
      completeReset,
      staffRequest('POST', '/admin/auth/password-reset/complete', {
        body: {
          resetChallengeToken,
          emailCode,
          method: 'totp',
          code,
          newPassword: next,
          confirmPassword: next,
          ...body,
        },
      }),
    );
  const other = (code: string) => (code === '000000' ? '111111' : '000000');

  it('SEC-080 a staff address, a customer and an unknown one get the same answer; only staff get a code', async () => {
    for (const email of [manager.email, OWNER_EMAIL, 'nobody@example.test']) {
      const res = await start(email);
      expect(res.status).toBe(202);
      const body = await json(res);
      expect(contractErrors('StaffPasswordResetChallenge', body)).toEqual([]);
    }
    await app.settle();
    expect(app.codeMailer.sent).toMatchObject([{ to: manager.email, purpose: 'staff_reset' }]);
    // Asked again too soon: no second code, and the first one works with the newest token.
    await start(manager.email);
    await app.settle();
    expect(app.codeMailer.sent).toHaveLength(1);
  });

  it('EC-251 the mailbox alone is not enough; both codes change the password and end every session', async () => {
    const token = await begin(manager.email);
    const emailCode = app.codeMailer.last('staff_reset');
    expect(await refusal(await complete(token, emailCode, other(nextCode(app, manager))))).toBe(
      '401 MFA_CODE_INVALID',
    );
    expect(await refusal(await complete(token, other(emailCode), nextCode(app, manager)))).toBe(
      '401 MFA_CODE_INVALID',
    );
    const same = { newPassword: manager.password, confirmPassword: manager.password };
    const code = nextCode(app, manager);
    expect((await json(await complete(token, emailCode, code, same))).reasons).toEqual(['same_as_current']);
    // The app code was not used up by the refusal.
    expect((await complete(token, emailCode, code)).status).toBe(204);
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.to)).toEqual([manager.email]);
    expect((await limits(organization, { limits: {}, reason: 'x' }, manager.cookie)).status).toBe(401);
    expect((await passwordOf(manager)).status).toBe(401);
    manager.password = next;
    manager.cookie = (await signInStaff(app, manager)).headers.get('set-cookie')!.split(';')[0]!;
    expect(await refusal(await complete(token, emailCode, nextCode(app, manager)))).toBe(
      '401 MFA_CODE_INVALID',
    );
    expect((await auditOf('staff.password_reset')).length).toBe(1);
  });

  it('EC-251 five wrong attempts end the reset, and a backup code works in place of the app', async () => {
    const token = await begin(manager.email);
    const emailCode = app.codeMailer.last('staff_reset');
    for (let n = 0; n < 5; n++) await complete(token, other(emailCode), nextCode(app, manager));
    expect(await refusal(await complete(token, emailCode, nextCode(app, manager)))).toBe(
      '401 MFA_CODE_INVALID',
    );
    // The address is locked too: no code is sent, with the same answer.
    app.codeMailer.sent.length = 0;
    await begin(manager.email);
    expect(app.codeMailer.sent).toEqual([]);
    app.clock.advance(16 * 60_000);
    const again = await begin(manager.email);
    const third = ['Third', '-', 'Gate', '8', 'Key'].join('');
    const done = await complete(again, app.codeMailer.last('staff_reset'), manager.backupCodes[0]!, {
      method: 'backup_code',
      newPassword: third,
      confirmPassword: third,
    });
    expect(done.status).toBe(204);
    manager.password = third;
    manager.cookie = (await signInStaff(app, manager)).headers.get('set-cookie')!.split(';')[0]!;
  });
});

describe('US-123 the platform owner opens a customer’s knowledge (RULE-130, ADR-028)', () => {
  const start = async (body: Body, person = owner, proof?: string) => {
    const token = proof ?? (await reauthStaff(app, person));
    return call(
      openKnowledge,
      staffRequest('POST', '/admin/knowledge-access', {
        cookie: person.cookie,
        headers: { 'X-Reauth-Token': token },
        body,
      }),
    );
  };
  const grant = async () =>
    (
      await json<{ grantId: string }>(
        await start({ accountId: app.owner.accountId, reason: 'support ticket 12' }),
      )
    ).grantId;
  const at = (path: string, grantId: string, more = '') =>
    staffRequest('GET', `/staff/knowledge/${path}?grantId=${grantId}${more}`, { cookie: owner.cookie });
  const list = (grantId: string, more = '') => call(listKnowledge, at('items', grantId, more));
  const item = (grantId: string, itemId: string) =>
    call(openItem, at(`items/${itemId}`, grantId), { itemId });
  const file = (grantId: string, documentId: string) =>
    call(openFile, at(`documents/${documentId}`, grantId), { documentId });
  const idOf = async (sql: string) => (await app.db.query<{ id: string }>(sql, [app.owner.accountId]))[0]!.id;

  beforeAll(async () => {
    // The test clock ran ahead; the session of the set-up is over.
    owner.cookie = (await signInStaff(app, owner)).headers.get('set-cookie')!.split(';')[0]!;
  });

  it('TC-459 EC-226 with a reason: list, item and file, each in the log before it is shown', async () => {
    const res = await start({ accountId: app.owner.accountId, reason: ' support ticket 12 ' });
    expect(res.status).toBe(201);
    const opened = await json<{ grantId: string }>(res);
    expect(contractErrors('KnowledgeAccessGrant', opened)).toEqual([]);
    const { grantId } = opened;
    const page = await json<{ items: { kind: string; id: string }[]; nextCursor: string | null }>(
      await list(grantId, '&limit=1'),
    );
    expect(contractErrors('StaffKnowledgeList', page)).toEqual([]);
    expect(page.nextCursor).not.toBeNull();
    const all = [...page.items];
    for (let { nextCursor } = page; nextCursor;) {
      const more = await json<typeof page>(await list(grantId, `&limit=1&cursor=${nextCursor}`));
      all.push(...more.items);
      ({ nextCursor } = more);
    }
    expect(new Set(all.map((k) => k.id)).size).toBe(all.length);
    expect(new Set(all.map((k) => k.kind))).toEqual(new Set(['kb_item', 'knowledge_file']));

    const itemId = all.find((k) => k.kind === 'kb_item')!.id;
    const text = await json(await item(grantId, itemId));
    expect(contractErrors('StaffKnowledgeItem', text)).toEqual([]);
    const documentId = all.find((k) => k.kind === 'knowledge_file')!.id;
    const link = await json(await file(grantId, documentId));
    expect(contractErrors('StaffKnowledgeFile', link)).toEqual([]);
    expect(JSON.stringify(link)).not.toContain('storageKey');

    const entries = (await auditLog(app)).filter((e) => e.action.startsWith('knowledge.'));
    expect(new Set(entries.map((e) => e.action))).toEqual(
      new Set(['knowledge.access_start', 'knowledge.list', 'knowledge.item_open', 'knowledge.file_open']),
    );
    for (const e of entries)
      expect(e).toMatchObject({ reason: 'support ticket 12', target_account_id: app.owner.accountId });
  });

  it('TC-459 EC-229 no reason or no fresh confirmation: nothing is opened', async () => {
    const { accountId } = app.owner;
    expect(await refusal(await start({ accountId, reason: '   ' }))).toBe('422 REASON_REQUIRED');
    expect(await refusal(await start({ accountId, reason: 'x' }, owner, 'not-a-proof'))).toBe(
      '403 REAUTH_REQUIRED',
    );
    expect((await newAudit()).filter((e) => e.action === 'knowledge.access_start')).toEqual([]);
  });

  it('TC-460 EC-227 no sub-admin, with whatever permission; the refusal is logged', async () => {
    const email = 'everything@example.test';
    const sub = await setUpStaff(app, email, await invitationLink(app, email, [...STAFF_PERMISSIONS]));
    const before = (await auditOf('permission.refused')).length;
    expect(await refusal(await start({ accountId: app.owner.accountId, reason: 'x' }, sub))).toBe(
      '403 FORBIDDEN',
    );
    const grantId = await grant();
    const asked = await call(
      listKnowledge,
      staffRequest('GET', `/staff/knowledge/items?grantId=${grantId}`, { cookie: sub.cookie }),
    );
    expect(asked.status).toBe(403);
    expect((await auditOf('permission.refused')).length).toBe(before + 2);
    expect(STAFF_PERMISSIONS.filter((p) => /knowledge/.test(p))).toEqual([]);
    // Also not when the app were wrong: the database checks the person, the configured row and the session.
    const [row] = await app.db.query<{ staff_id: string; id: string }>(
      `select x.staff_id, x.id from platform.staff_session x join platform.staff s on s.id = x.staff_id
       where s.email_norm = $1 and not x.enrolment_only`,
      [email],
    );
    await expect(
      app.db.query(`select * from staff_view.start_knowledge_access($1, $2, $3, 'x', null)`, [
        row!.staff_id,
        row!.id,
        app.owner.accountId,
      ]),
    ).rejects.toThrow('FORBIDDEN');
  });

  it('TC-461 EC-228 a chat attachment, a message or a chat is refused and logged', async () => {
    const grantId = await grant();
    const attachment = await idOf(
      `select id from public.document where account_id = $1 and purpose = 'context' limit 1`,
    );
    const thread = await idOf(`select id from public.thread where account_id = $1 limit 1`);
    const message = await idOf(`select id from public.message where account_id = $1 limit 1`);
    const before = (await auditOf('content.refused')).length;
    expect(await refusal(await file(grantId, attachment))).toBe('403 FORBIDDEN');
    expect(await refusal(await file(grantId, message))).toBe('403 FORBIDDEN');
    expect(await refusal(await item(grantId, thread))).toBe('403 FORBIDDEN');
    expect((await auditOf('content.refused')).length).toBe(before + 3);
  });

  it('RULE-130 a grant ends after 15 minutes and works in no other session; without its entry nothing is read', async () => {
    const grantId = await grant();
    const kb = await idOf(
      `select id from public.kb_item where account_id = $1 and trashed_at is null limit 1`,
    );
    expect((await item(grantId, kb)).status).toBe(200);
    const [mine] = await app.db.query<{ staff_id: string; staff_session_id: string }>(
      `select staff_id, staff_session_id from platform.knowledge_grant where id = $1`,
      [grantId],
    );
    await expect(
      app.db.query(`select staff_view.knowledge_read($1, $2, gen_random_uuid(), null, null, 10)`, [
        mine!.staff_id,
        mine!.staff_session_id,
      ]),
    ).rejects.toThrow('FORBIDDEN');
    const here = owner.cookie;
    owner.cookie = (await signInStaff(app, owner)).headers.get('set-cookie')!.split(';')[0]!;
    expect((await item(grantId, kb)).status).toBe(403);
    owner.cookie = here;
    await app.db.query(
      `update platform.knowledge_grant set created_at = now() - interval '16 minutes', expires_at = now() - interval '1 minute'
       where id = $1`,
      [grantId],
    );
    expect((await item(grantId, kb)).status).toBe(403);
  });
});
