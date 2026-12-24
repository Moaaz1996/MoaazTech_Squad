import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listAccounts } from '@/app/api/v1/admin/accounts/route';
import { POST as confirmEnrol } from '@/app/api/v1/admin/auth/app/enrol/confirm/route';
import { POST as enrol } from '@/app/api/v1/admin/auth/app/enrol/route';
import { GET as codeStatus, POST as newCodes } from '@/app/api/v1/admin/auth/backup-codes/route';
import { POST as emailCode } from '@/app/api/v1/admin/auth/email-code/route';
import { POST as verify } from '@/app/api/v1/admin/auth/mfa/verify/route';
import { POST as reauthenticate } from '@/app/api/v1/admin/auth/reauthenticate/route';
import { POST as setup } from '@/app/api/v1/admin/auth/setup/route';
import { POST as setupVerify } from '@/app/api/v1/admin/auth/setup/verify/route';
import { POST as signIn } from '@/app/api/v1/admin/auth/sign-in/route';
import { POST as signOut } from '@/app/api/v1/admin/auth/sign-out/route';
import { GET as getStaff } from '@/app/api/v1/admin/me/route';
import { GET as getMe } from '@/app/api/v1/me/route';
import { setContainerForTests } from '@/app/_server/container';
import { STAFF_COOKIE } from '@/lib/cookies';

import { contractErrors } from '../support/openapi';
import { totp } from '../support/totp';
import {
  apiRequest,
  call,
  createTestApp,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  signInOwner,
  type TestApp,
} from './support/app';
import {
  auditLog,
  enrolApp,
  invitationLink,
  nextCode,
  ownerLink,
  passwordOf,
  PLATFORM_OWNER_EMAIL,
  PLATFORM_OWNER_ID,
  reauthStaff,
  setUpOwner,
  setUpPassword,
  setUpStaff,
  signInStaff,
  STAFF_ENV,
  STAFF_PASSWORD,
  staffCookieFrom,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-020 C3 (ADR-038 §3, §3a, ADR-042): the staff identity has its own password, app and backup codes. */

type Body = Record<string, unknown>;
const json = async (res: Response) => (await res.json()) as Body;
/** Status and problem code, the part every refusal is compared on. */
const refusal = async (res: Response) => `${res.status} ${(await json(res)).code as string}`;
const post = (
  handler: Parameters<typeof call>[0],
  path: string,
  body?: unknown,
  cookie?: string,
  headers = {},
) => call(handler, staffRequest('POST', `/admin/auth${path}`, { body, cookie, headers }));
const accounts = (cookie?: string) => call(listAccounts, staffRequest('GET', '/admin/accounts', { cookie }));
const me = (cookie?: string) => call(getStaff, staffRequest('GET', '/admin/me', { cookie }));

let app: TestApp;
let owner: StaffPerson;

beforeAll(async () => {
  app = await createTestApp(STAFF_ENV);
  owner = await setUpOwner(app);
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  await app.db.query('delete from platform.staff_lockout');
  app.codeMailer.sent.length = 0;
  app.codeMailer.service.length = 0;
});

/** A fresh normal session of the owner. */
async function session(): Promise<StaffPerson> {
  return { ...owner, cookie: staffCookieFrom(await signInStaff(app, owner)) };
}

describe('US-130 US-131 first set-up from a one-time link (API-214, API-200, API-215, API-216, API-217)', () => {
  it('TC-477 link, password twice, e-mailed code, app: only then the portal opens', async () => {
    const email = 'sub.admin@example.test';
    const setupToken = await invitationLink(app, email, ['accounts.view']);
    const start = (newPassword: string, confirmPassword = newPassword) =>
      post(setup, '/setup', { setupToken, newPassword, confirmPassword });

    // Two different passwords, or a weak one: refused, no code sent, the link still works.
    const mismatch = await start(STAFF_PASSWORD, `${STAFF_PASSWORD}x`);
    expect(mismatch.status).toBe(422);
    expect(await json(mismatch)).toMatchObject({ code: 'PASSWORD_TOO_WEAK', reasons: ['confirm_mismatch'] });
    expect((await start('short')).status).toBe(422);
    expect(app.codeMailer.sent).toEqual([]);

    const started = await start(STAFF_PASSWORD);
    expect(started.status).toBe(202);
    expect(started.headers.get('cache-control')).toContain('no-store');
    const challenge = await json(started);
    expect(contractErrors('StaffSetupChallenge', challenge)).toEqual([]);
    expect(JSON.stringify(challenge)).not.toContain(email);
    expect(app.codeMailer.sent).toMatchObject([{ to: email, purpose: 'staff_setup' }]);

    // A wrong code, and the right code with another password than the one typed first.
    const finish = (code: string, newPassword = STAFF_PASSWORD) =>
      post(setupVerify, '/setup/verify', {
        setupChallengeToken: challenge.setupChallengeToken,
        code,
        newPassword,
      });
    const code = app.codeMailer.last('staff_setup');
    expect(await refusal(await finish(code === '000000' ? '111111' : '000000'))).toBe('401 MFA_CODE_INVALID');
    expect(await refusal(await finish(code, `${STAFF_PASSWORD}9`))).toBe('409 CONFLICT');
    const done = await finish(code);
    expect(done.status).toBe(201);
    const body = await json(done);
    expect(contractErrors('StaffSession', body)).toEqual([]);
    expect(body).toMatchObject({ email, role: 'account_manager', enrolmentOnly: true });
    expect(await refusal(await finish(code))).toBe('401 MFA_CODE_INVALID'); // once

    // The session of the set-up opens nothing but the set-up (RULE-134).
    const cookie = staffCookieFrom(done);
    expect(await refusal(await accounts(cookie))).toBe('403 AUTHENTICATOR_APP_REQUIRED');
    expect(
      await refusal(await call(codeStatus, staffRequest('GET', '/admin/auth/backup-codes', { cookie }))),
    ).toBe('403 AUTHENTICATOR_APP_REQUIRED');
    expect((await me(cookie)).status).toBe(200);

    const { response, backupCodes, body: signedIn } = await enrolApp(app, cookie);
    expect(contractErrors('StaffSession', signedIn)).toEqual([]);
    expect(backupCodes).toHaveLength(10);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect((await accounts(staffCookieFrom(response))).status).toBe(200);
    expect((await me(cookie)).status).toBe(401); // the set-up session is over
    const [stored] = await app.db.query<{ n: number; sets: number; plain: number }>(
      `select count(*)::int as n, count(distinct b.set_id)::int as sets,
              count(*) filter (where b.code_hash !~ '^[0-9a-f]{64}$')::int as plain
       from platform.staff_backup_code b join platform.staff s on s.id = b.staff_id where s.email_norm = $1`,
      [email],
    );
    expect(stored).toEqual({ n: 10, sets: 1, plain: 0 }); // TC-486
  });

  it('TC-481 EC-240 a used, replaced or expired link and an unknown one get the same answer', async () => {
    const start = (setupToken: string) =>
      post(setup, '/setup', { setupToken, newPassword: STAFF_PASSWORD, confirmPassword: STAFF_PASSWORD });
    const email = 'late@example.test';
    const used = await invitationLink(app, email, []);
    expect((await start(used)).status).toBe(202);
    const expired = await invitationLink(app, email, []);
    await app.db.query(
      `update platform.staff_invitation set created_at = $2::timestamptz - interval '24 hours', expires_at = $2
       where email_norm = $1 and used_at is null`,
      [email, app.clock.now()],
    );
    const answers = await Promise.all(
      [used, expired, 'x'.repeat(40)].map(async (token) => json(await start(token))),
    );
    expect(answers.map((a) => a.code)).toEqual(Array(3).fill('INVITATION_INVALID'));
    expect(new Set(answers.map(({ title, status }) => `${status as number} ${title as string}`)).size).toBe(
      1,
    );
    expect(await container().linkWorks(expired)).toBe(false);
  });

  it('US-130 a code that cannot be sent leaves the link usable; five wrong codes end the attempt', async () => {
    const setupToken = await invitationLink(app, 'retry@example.test', []);
    const body = { setupToken, newPassword: STAFF_PASSWORD, confirmPassword: STAFF_PASSWORD };
    app.codeMailer.failNext = true;
    expect(await refusal(await post(setup, '/setup', body))).toBe('503 EMAIL_CODE_NOT_SENT');
    const { setupChallengeToken } = await json(await post(setup, '/setup', body));
    // A new code: not before 60 seconds, then the first one stops working.
    const resend = () => post(emailCode, '/email-code', { purpose: 'staff_setup', setupChallengeToken });
    expect((await resend()).status).toBe(202);
    expect(app.codeMailer.sent).toHaveLength(1);
    app.clock.seconds(61);
    const first = app.codeMailer.last('staff_setup');
    expect(contractErrors('EmailCodeSent', await json(await resend()))).toEqual([]);
    expect(app.codeMailer.sent).toHaveLength(2);
    const second = app.codeMailer.last('staff_setup');
    const finish = (code: string) =>
      post(setupVerify, '/setup/verify', { setupChallengeToken, code, newPassword: STAFF_PASSWORD });
    const wrong = ['000000', '111111', '222222', '333333', '444444', '555555'].filter(
      (c) => c !== second && c !== first,
    );
    if (first !== second) expect((await finish(first)).status).toBe(401);
    for (const code of wrong.slice(0, 5)) expect((await finish(code)).status).toBe(401);
    expect((await finish(second)).status).toBe(401);
  });

  it('TC-482 EC-241 a set-up left before the app: the password alone gives no session', async () => {
    const email = 'halfway@example.test';
    const cookie = await setUpPassword(app, await invitationLink(app, email, []));
    app.clock.minutes(31);
    expect((await me(cookie)).status).toBe(401);
    expect(await refusal(await passwordOf({ email, password: STAFF_PASSWORD }))).toBe(
      '403 AUTHENTICATOR_APP_REQUIRED',
    );
  });

  it('US-130 a set-up code of the app is refused five times at most, and a backup code never confirms an app', async () => {
    const cookie = await setUpPassword(app, await invitationLink(app, 'app@example.test', []));
    const { factorId } = await json(await post(enrol, '/app/enrol', undefined, cookie));
    const confirm = (code: string) => post(confirmEnrol, '/app/enrol/confirm', { factorId, code }, cookie);
    expect((await confirm('7K3QF-9XZ2M')).status).toBe(400); // TC-488 step 4
    await app.db.query('delete from ops.rate_limit_bucket');
    for (let i = 0; i < 5; i++) {
      await app.db.query('delete from ops.rate_limit_bucket');
      expect((await confirm('000000')).status).toBe(401);
    }
    expect(await refusal(await confirm('000000'))).toBe('409 CONFLICT');
  });
});

describe('US-128 staff sign-in (API-198, API-199, API-202, API-203)', () => {
  it('TC-472 TC-480 password, then the app code; nothing is e-mailed and no other method exists', async () => {
    const first = await passwordOf(owner);
    const challenge = await json(first);
    expect(contractErrors('SignInChallenge', challenge)).toEqual([]);
    expect(challenge).toMatchObject({ methods: ['totp'], emailCodeSent: false });
    expect(first.headers.get('set-cookie')).toBeNull();
    const { challengeToken } = challenge;
    const code = nextCode(app, owner);
    expect((await post(verify, '/mfa/verify', { challengeToken, method: 'email', code })).status).toBe(400);
    const res = await post(verify, '/mfa/verify', { challengeToken, method: 'totp', code });
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toContain(`${STAFF_COOKIE}=`);
    for (const flag of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Strict']) expect(cookie).toContain(flag);
    expect(cookie).not.toContain('Domain');
    expect(await json(res)).toMatchObject({
      staffId: PLATFORM_OWNER_ID,
      role: 'platform_owner',
      idleTimeoutSeconds: 1800,
      enrolmentOnly: false,
    });
    expect(app.codeMailer.sent).toEqual([]);
    for (const purpose of ['sign_in', 'reauthenticate'])
      expect(
        (await post(emailCode, '/email-code', { purpose, setupChallengeToken: 'x'.repeat(40) })).status,
      ).toBe(400);
  });

  it('TC-472 SEC-080 a customer, an unknown address and a wrong password get one answer after the same time', async () => {
    const people = [
      { email: OWNER_EMAIL, password: OWNER_PASSWORD }, // the right password of a customer login
      { email: 'nobody@example.test', password: STAFF_PASSWORD },
      { email: owner.email, password: `${STAFF_PASSWORD}x` },
    ];
    const bodies: string[] = [];
    for (const person of people) {
      const started = app.sleeps.length;
      const res = await passwordOf(person);
      expect(res.status).toBe(401);
      bodies.push(JSON.stringify({ ...(await json(res)), requestId: null, instance: null }));
      expect(app.sleeps.length).toBe(started + 1);
    }
    expect(new Set(bodies).size).toBe(1);
    // The other way round: the staff password opens no customer account, and no customer counter moved.
    const [customer] = await app.db.query<{ n: number }>(`select count(*)::int as n from ops.login_attempt`);
    expect(customer!.n).toBe(0);
  });

  it('RULE-066 five failures lock the address for 15 minutes, staff or not; only staff get the alert', async () => {
    for (const email of [owner.email, 'nobody@example.test']) {
      const wrong = { email, password: 'wrong' };
      for (let i = 0; i < 5; i++) expect((await passwordOf(wrong)).status).toBe(401);
      const locked = await passwordOf({ email, password: STAFF_PASSWORD });
      expect(await refusal(locked)).toBe('423 AUTH_LOCKED');
      await app.db.query('delete from ops.rate_limit_bucket');
    }
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.to)).toEqual([owner.email]);
    app.clock.minutes(16);
    expect((await signInStaff(app, owner)).status).toBe(200);
  });

  it('SEC-086 a code works once, and only one of two requests at the same time gets in', async () => {
    const challenge = async () => (await json(await passwordOf(owner))).challengeToken;
    const [one, two] = [await challenge(), await challenge()];
    const code = nextCode(app, owner);
    const answers = await Promise.all(
      [one, two].map((challengeToken) =>
        post(verify, '/mfa/verify', { challengeToken, method: 'totp', code }),
      ),
    );
    expect(answers.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('SEC-066 requests without the portal header or from another site are refused before anything else', async () => {
    const body = { email: owner.email, password: owner.password };
    const plain = await call(signIn, staffRequest('POST', '/admin/auth/sign-in', { body, csrf: false }));
    expect(await refusal(plain)).toBe('403 CSRF_CHECK_FAILED');
    const { cookie } = await session();
    const foreign = staffRequest('POST', '/admin/auth/sign-out', {
      cookie,
      headers: { 'sec-fetch-site': 'same-site' },
    });
    expect((await call(signOut, foreign)).status).toBe(403);
    expect((await me(cookie)).status).toBe(200);
  });

  it('TC-474 EC-236 the customer session and the staff session do not open each other', async () => {
    const customer = await signInOwner(app);
    expect((await accounts(customer)).status).toBe(401);
    const { cookie } = await session();
    expect((await call(getMe, apiRequest('GET', '/me', { cookie }))).status).toBe(401);
    // Signing out of one leaves the other.
    expect((await post(signOut, '/sign-out', undefined, `${customer}; ${cookie}`)).status).toBe(204);
    expect((await me(cookie)).status).toBe(401);
    expect((await call(getMe, apiRequest('GET', '/me', { cookie: customer }))).status).toBe(200);
  });

  it('TC-473 the session ends after 30 minutes without a request and after 2 hours in any case', async () => {
    const { cookie } = await session();
    app.clock.minutes(29);
    expect((await accounts(cookie)).status).toBe(200);
    app.clock.minutes(29);
    expect((await me(cookie)).status).toBe(200); // the page asks by itself: not an action of the person
    app.clock.minutes(1);
    expect(await refusal(await accounts(cookie))).toBe('401 SESSION_IDLE_TIMEOUT');
    expect(await refusal(await accounts(cookie))).toBe('401 UNAUTHENTICATED');

    const long = (await session()).cookie;
    for (let i = 0; i < 4; i++) {
      app.clock.minutes(29);
      expect((await accounts(long)).status).toBe(200);
    }
    app.clock.minutes(4);
    expect(await refusal(await accounts(long))).toBe('401 UNAUTHENTICATED');
  });
});

describe('US-133 US-134 backup codes and a new app (API-201, API-216, API-217, API-221, API-222)', () => {
  it('TC-487 TC-488 a backup code signs in once, as typed, with an alert and an audit entry', async () => {
    const code = owner.backupCodes[0]!;
    const res = await signInStaff(app, owner, {
      method: 'backup_code',
      code: code.toLowerCase().replace('-', ''),
    });
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ signedInWithBackupCode: true });
    const cookie = staffCookieFrom(res);
    const status = await json(
      await call(codeStatus, staffRequest('GET', '/admin/auth/backup-codes', { cookie })),
    );
    expect(contractErrors('BackupCodeStatus', status)).toEqual([]);
    expect(status).toMatchObject({ remaining: 9, total: 10, lowWarning: false });
    await app.settle();
    expect(app.codeMailer.service).toHaveLength(1);
    expect(JSON.stringify(app.codeMailer.service)).not.toContain(code);
    expect((await auditLog(app)).map((e) => e.action)).toContain('staff.backup_code_used');
    expect(await refusal(await signInStaff(app, owner, { method: 'backup_code', code }))).toBe(
      '401 MFA_CODE_INVALID',
    );
    // Two sign-ins at once with one unused code: exactly one gets in.
    const step = { method: 'backup_code' as const, code: owner.backupCodes[1]! };
    const both = await Promise.all([signInStaff(app, owner, step), signInStaff(app, owner, step)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('TC-489 new codes need password and code again; the old set stops at once', async () => {
    const person = await session();
    const make = (headers = {}) => post(newCodes, '/backup-codes', undefined, person.cookie, headers);
    expect(await refusal(await make())).toBe('403 REAUTH_REQUIRED');
    const wrong = await post(
      reauthenticate,
      '/reauthenticate',
      { password: 'wrong', method: 'totp', code: nextCode(app, owner) },
      person.cookie,
    );
    expect(await refusal(wrong)).toBe('401 INVALID_CREDENTIALS');
    const token = await reauthStaff(app, person);
    const res = await make({ 'x-reauth-token': token });
    expect(res.status).toBe(200);
    const set = await json(res);
    expect(contractErrors('BackupCodeSet', set)).toEqual([]);
    const old = owner.backupCodes[5]!;
    owner.backupCodes = set.codes as string[];
    expect((await signInStaff(app, owner, { method: 'backup_code', code: old })).status).toBe(401);
    app.clock.minutes(6);
    expect(await refusal(await make({ 'x-reauth-token': token }))).toBe('403 REAUTH_REQUIRED'); // five minutes
  });

  it('TC-492 US-134 another app: always a new QR code, new codes, other sessions end, this one stays', async () => {
    const elsewhere = (await session()).cookie;
    const person = await session();
    expect(await refusal(await post(enrol, '/app/enrol', undefined, person.cookie))).toBe(
      '403 REAUTH_REQUIRED',
    );
    const headers = { 'x-reauth-token': await reauthStaff(app, person) };
    const old = owner.secret;
    const { secret, backupCodes } = await enrolApp(app, person.cookie, headers);
    expect(secret).not.toBe(old);
    owner = { ...owner, secret, backupCodes };
    expect((await me(elsewhere)).status).toBe(401);
    expect((await me(person.cookie)).status).toBe(200);
    app.clock.advance(30_000);
    const oldCode = totp(old, app.clock.now());
    expect((await signInStaff(app, owner, { method: 'totp', code: oldCode })).status).toBe(401);
    expect((await signInStaff(app, owner)).status).toBe(200);
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.subject)).toContain(
      'Admin portal: your authenticator app was replaced',
    );
  });
});

describe('RULE-115 RULE-117 RULE-137 the staff records in the database', () => {
  it('EC-241 TC-484 the owner link again: old password, app, codes and sessions are gone at once', async () => {
    const { cookie } = await session();
    const first = await ownerLink(app);
    expect((await me(cookie)).status).toBe(401);
    expect((await passwordOf(owner)).status).toBe(401);
    const second = await ownerLink(app);
    expect(await container().linkWorks(first)).toBe(false);
    owner = await setUpStaff(app, PLATFORM_OWNER_EMAIL, second);
    expect(await json(await me(owner.cookie))).toMatchObject({ staffId: PLATFORM_OWNER_ID });
    const [rows] = await app.db.query<{ n: number }>(
      `select count(*)::int as n from platform.staff where role = 'platform_owner'`,
    );
    expect(rows!.n).toBe(1);
    expect(
      (await auditLog(app)).filter((e) => e.action === 'staff.owner_link').length,
    ).toBeGreaterThanOrEqual(3);
  });

  it('TC-437 EC-206 nobody makes a second platform owner, renames or removes him, also not the sign-in role', async () => {
    const asGlobal = (sql: string) =>
      app.pg.transaction(async (tx) => {
        await tx.exec('set local role msq_global');
        await tx.query(sql);
      });
    for (const sql of [
      `insert into platform.staff (email_norm, role) values ('second@example.test', 'platform_owner')`,
      `update platform.staff set role = 'platform_owner' where role = 'account_manager'`,
      `update platform.staff set email_norm = 'thief@example.test' where role = 'platform_owner'`,
      `update platform.staff set state = 'removed' where role = 'platform_owner'`,
    ])
      await expect(asGlobal(sql), sql).rejects.toThrow(/PLATFORM_OWNER_PROTECTED/);
    await expect(asGlobal(`select * from platform.owner_setup_link('thief@example.test')`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(asGlobal(`delete from platform.staff`)).rejects.toThrow(/permission denied/);
  });

  it('RULE-115 the role in the row alone gives no owner power: the configured id must match', async () => {
    const other = await createTestApp({ PLATFORM_OWNER_STAFF_ID: 'ffffffff-0000-4000-8000-000000000001' });
    try {
      const person = await setUpOwner(other);
      expect(await refusal(await accounts(person.cookie))).toBe('403 FORBIDDEN');
      expect(await auditLog(other)).toContainEqual(
        expect.objectContaining({
          action: 'permission.refused',
          outcome: 'refused',
          after: { permission: 'accounts.view' },
        }),
      );
    } finally {
      await other.close();
      setContainerForTests(app.container);
    }
  });

  it('TC-438 SEC-060 no audit entry can be changed or removed, not even by the owner of the database', async () => {
    for (const sql of [
      `update platform.staff_audit set reason = 'x'`,
      `delete from platform.staff_audit`,
      `truncate platform.staff_audit`,
    ])
      await expect(app.db.query(sql), sql).rejects.toThrow(/STAFF_AUDIT_APPEND_ONLY/);
    // Only entries older than two years leave, with the hourly clean-up.
    await app.db.query(
      `insert into platform.staff_audit (at, action) values (now() - interval '2 years 1 day', 'staff.old'),
         (now() - interval '1 year', 'staff.young')`,
    );
    await app.db.query('select platform.clean_up_staff_records()');
    const left = (await auditLog(app)).map((e) => e.action);
    expect(left).toContain('staff.young');
    expect(left).not.toContain('staff.old');
  });

  it('SEC-055 a removed or changed sub-admin is signed out at once', async () => {
    const email = 'changing@example.test';
    const person = await setUpStaff(
      app,
      email,
      await invitationLink(app, email, ['accounts.view', 'members.view']),
    );
    expect((await accounts(person.cookie)).status).toBe(200);
    await app.db.query(`update platform.staff set permissions = '{members.view}' where email_norm = $1`, [
      email,
    ]);
    expect((await accounts(person.cookie)).status).toBe(401);
    const again = staffCookieFrom(await signInStaff(app, person));
    expect(await refusal(await accounts(again))).toBe('403 FORBIDDEN');
    await app.db.query(`update platform.staff set state = 'removed' where email_norm = $1`, [email]);
    expect((await me(again)).status).toBe(401);
    expect((await passwordOf(person)).status).toBe(401);
  });
});

function container() {
  return app.container.staffAuth;
}
