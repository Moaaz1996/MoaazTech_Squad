import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as enroll } from '@/app/api/v1/auth/mfa/enroll/route';
import { POST as confirmEnroll } from '@/app/api/v1/auth/mfa/enroll/confirm/route';
import { POST as disable } from '@/app/api/v1/auth/mfa/disable/route';
import { POST as enable } from '@/app/api/v1/auth/mfa/enable/route';
import { POST as confirmEnable } from '@/app/api/v1/auth/mfa/enable/confirm/route';
import { POST as verify } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as reauthenticate } from '@/app/api/v1/auth/reauthenticate/route';
import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { GET as me } from '@/app/api/v1/me/route';
import { POST as deleteEverything } from '@/app/api/v1/privacy/delete-everything/route';
import { POST as realtimeToken } from '@/app/api/v1/realtime/token/route';
import { setContainerForTests } from '@/app/_server/container';
import { slowHash } from '@/lib/crypto/hash';
import { messagesFor } from '@/lib/i18n/messages';

import { contractErrors } from '../support/openapi';
import { secretFromUri, totp } from '../support/totp';
import {
  apiRequest,
  call,
  cookieFrom,
  createTestApp,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  signInOwner,
  type TestApp,
} from './support/app';

/**
 * CR-016 slice A5, optional second factor (ENH-009): US-096, UC-025, FR-112, RULE-088 (with RULE-063, RULE-065,
 * RULE-066), EC-103..EC-106, API-002, API-007, API-008, API-117..API-119. TC-314..TC-318 and the TC-001 re-run
 * with the second factor off and on. TC-317's database half (the `aal2` policies and the column grants) is in
 * tests/integration/second-factor-migration.test.ts and tests/supabase/second-factor.test.ts.
 */

const SECRET = 'test-only-jwt-secret-0123456789abcdef0123';
let app: TestApp;

beforeAll(async () => {
  app = await createTestApp({ SUPABASE_JWT_SECRET: SECRET });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.db.query(`delete from ops.login_attempt`);
  await app.db.query(`delete from ops.auth_lockout`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.settle();
  app.email.reset();
});

// --- helpers -----------------------------------------------------------------------------------------------

type Json = Record<string, unknown>;

function code(): string {
  return totp(app.provider.secretOf(app.owner.userId), app.clock.now());
}

function post(handler: Parameters<typeof call>[0], path: string, cookie: string | undefined, body: unknown) {
  return call(handler, apiRequest('POST', path, { cookie, body }));
}

function startSignIn(password = OWNER_PASSWORD) {
  return call(
    signIn,
    apiRequest('POST', '/auth/sign-in', { body: { email: OWNER_EMAIL, password }, csrf: false }),
  );
}

async function setting(): Promise<boolean> {
  const [row] = await app.db.query<{ second_factor_enabled: boolean }>(
    `select second_factor_enabled from public.app_user where id = $1`,
    [app.owner.userId],
  );
  return row!.second_factor_enabled;
}

async function events(): Promise<string[]> {
  const rows = await app.db.query<{ event: string }>(
    `select event from public.activity_log where account_id = $1 order by created_at, id`,
    [app.owner.accountId],
  );
  return rows.map((r) => r.event);
}

async function eventCount(event: string): Promise<number> {
  return (await events()).filter((e) => e === event).length;
}

async function failures(): Promise<number> {
  return (await app.db.query(`select 1 from ops.login_attempt where not succeeded`)).length;
}

async function recoveryCodeCount(): Promise<number> {
  return (await app.db.query(`select 1 from ops.mfa_recovery_code where user_id = $1`, [app.owner.userId]))
    .length;
}

function verifiedFactors(): number {
  return app.provider.users.get(app.owner.userId)!.factors.filter((f) => f.status === 'verified').length;
}

async function meStatus(cookie: string): Promise<number> {
  return (await call(me, apiRequest('GET', '/me', { cookie }))).status;
}

async function problem(res: Response): Promise<{ code: string; errors?: { field: string }[] }> {
  return (await res.json()) as { code: string; errors?: { field: string }[] };
}

/** Puts the owner back in the default state: second factor on, a verified factor, 10 known-format codes. */
async function resetToOn(): Promise<void> {
  await app.db.query(`update public.app_user set second_factor_enabled = true where id = $1`, [
    app.owner.userId,
  ]);
  const user = app.provider.users.get(app.owner.userId)!;
  user.factors = user.factors.filter((f) => f.status === 'verified');
  if (user.factors.length === 0) app.provider.addVerifiedFactor(app.owner.userId);
  await app.db.query(`update ops.user_session set revoked_at = now() where revoked_at is null`);
}

/** Turns the second factor off through API-117 and returns the session cookie that did it. */
async function turnOff(): Promise<string> {
  await resetToOn();
  const cookie = await signInOwner(app);
  const res = await post(disable, '/auth/mfa/disable', cookie, { password: OWNER_PASSWORD, code: code() });
  expect(res.status).toBe(200);
  return cookie;
}

/** Password-only sign-in (second factor off). */
async function signInWithPassword(): Promise<string> {
  const res = await startSignIn();
  expect(res.status).toBe(200);
  return cookieFrom(res);
}

// --- TC-314 turn off ---------------------------------------------------------------------------------------

describe('TC-314 turn the second factor off (API-117, RULE-088, RULE-063, Q-12, Q-13)', () => {
  it('US-096 TC-314 EC-105 password + current code: factor removed, codes unusable, setting off, alert, activity, other sessions signed out', async () => {
    await resetToOn();
    const current = await signInOwner(app);
    const other = await signInOwner(app);
    // A recovery code the owner kept, and a sign-in challenge opened before the change.
    await app.db.query(`delete from ops.mfa_recovery_code where user_id = $1`, [app.owner.userId]);
    await app.db.query(`insert into ops.mfa_recovery_code (user_id, code_hash) values ($1, $2)`, [
      app.owner.userId,
      await slowHash('WXYZ-2345'),
    ]);
    const openChallenge = ((await (await startSignIn()).json()) as { challengeToken: string }).challengeToken;
    const disabledBefore = await eventCount('mfa_disabled');
    const tokensBefore = app.provider.liveTokens();

    const res = await post(disable, '/auth/mfa/disable', current, { password: OWNER_PASSWORD, code: code() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Json;
    expect(contractErrors('SecondFactorState', body)).toEqual([]);
    expect(body).toEqual({ secondFactorEnabled: false });

    expect(await setting()).toBe(false);
    expect(app.provider.users.get(app.owner.userId)!.factors).toEqual([]); // the provider factor is removed
    expect(app.provider.calls).toContain('unenrollFactor');
    expect(app.provider.liveTokens()).toBe(tokensBefore); // no provider session of the change is kept
    expect(await recoveryCodeCount()).toBe(0);
    const recovery = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: { challengeToken: openChallenge, code: 'WXYZ-2345' },
        csrf: false,
      }),
    );
    expect(recovery.status).toBe(401); // recovery codes unusable
    // The sign-in challenge opened before the change cannot enrol a new factor either (API-004).
    const lateEnrol = await call(
      enroll,
      apiRequest('POST', '/auth/mfa/enroll', { body: { challengeToken: openChallenge }, csrf: false }),
    );
    expect(lateEnrol.status).toBe(401);

    // Q-12 / EC-105: the other session ends, the current one continues.
    expect(await meStatus(other)).toBe(401);
    const profile = await call(me, apiRequest('GET', '/me', { cookie: current }));
    expect(profile.status).toBe(200);
    const meBody = (await profile.json()) as Json;
    expect(contractErrors('Me', meBody)).toEqual([]);
    expect(meBody.secondFactorEnabled).toBe(false);

    // Activity entry (ids and counts only) and the security alert: in-app always, e-mail forced (Q-13).
    expect(await eventCount('mfa_disabled')).toBe(disabledBefore + 1);
    const [entry] = await app.db.query<{ metadata: Json; ip_hash: string | null }>(
      `select metadata, ip_hash from public.activity_log where event = 'mfa_disabled' order by created_at desc limit 1`,
    );
    expect(entry!.metadata).toEqual({ otherSessions: 1, recoveryCodes: 1 });
    expect(entry!.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    // The alert is written in the change's transaction; its e-mail job runs at the next tick (pg_cron, 15 s).
    await app.tick();
    const alerts = await app.db.query<{ title: string; type: string; channels: string[] }>(
      `select n.title, n.type, array(select d.channel from public.notification_delivery d
                                     where d.notification_id = n.id order by d.channel) as channels
       from public.notification n where n.account_id = $1 and n.title like 'Second factor turned off%'`,
      [app.owner.accountId],
    );
    expect(alerts).toEqual([
      {
        title: 'Second factor turned off: your password alone now signs in',
        type: 'system_alert',
        channels: ['email', 'in_app'],
      },
    ]);
    expect(
      app.email.sent
        .filter((s) => s.message.title.startsWith('Second factor'))
        .map((s) => [s.message.title, s.to]),
    ).toEqual([['Second factor turned off: your password alone now signs in', OWNER_EMAIL]]);
  });

  it('US-096 TC-314 Q-13 a recovery code is refused for turning off (400 on code); nothing changes or counts', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    const res = await post(disable, '/auth/mfa/disable', cookie, {
      password: OWNER_PASSWORD,
      code: 'ABCD-2345',
    });
    expect(res.status).toBe(400);
    const p = await problem(res);
    expect(p.code).toBe('VALIDATION_FAILED');
    expect(p.errors?.map((e) => e.field)).toEqual(['code']);
    const missing = await post(disable, '/auth/mfa/disable', cookie, { password: OWNER_PASSWORD });
    expect(missing.status).toBe(400);
    expect(await setting()).toBe(true);
    expect(verifiedFactors()).toBe(1);
    expect(await failures()).toBe(0);
    expect(app.provider.calls.filter((c) => c === 'unenrollFactor')).toHaveLength(1); // only the earlier test
  });

  it('US-096 API-117 answers 409 CONFLICT when the second factor is already off', async () => {
    const cookie = await turnOff();
    const again = await post(disable, '/auth/mfa/disable', cookie, {
      password: OWNER_PASSWORD,
      code: '123456',
    });
    expect(again.status).toBe(409);
    expect((await problem(again)).code).toBe('CONFLICT');
    expect(await failures()).toBe(0);
  });

  it('US-096 API-117 needs a session and the CSRF header', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    const anonymous = await post(disable, '/auth/mfa/disable', undefined, {
      password: OWNER_PASSWORD,
      code: code(),
    });
    expect(anonymous.status).toBe(401);
    const noCsrf = await call(
      disable,
      apiRequest('POST', '/auth/mfa/disable', {
        cookie,
        csrf: false,
        body: { password: OWNER_PASSWORD, code: code() },
      }),
    );
    expect(noCsrf.status).toBe(403);
    expect(await setting()).toBe(true);
  });

  it('US-096 TC-314 the provider refusing to remove the factor changes nothing (503, setting stays on)', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    const other = await signInOwner(app);
    app.provider.failNextUnenroll = true;
    const [disabledBefore, tokensBefore] = [await eventCount('mfa_disabled'), app.provider.liveTokens()];
    const res = await post(disable, '/auth/mfa/disable', cookie, { password: OWNER_PASSWORD, code: code() });
    expect(res.status).toBe(503);
    expect(await setting()).toBe(true);
    expect(verifiedFactors()).toBe(1);
    expect(await meStatus(other)).toBe(200);
    expect(await eventCount('mfa_disabled')).toBe(disabledBefore);
    expect(app.provider.liveTokens()).toBe(tokensBefore); // the provider session of the attempt is signed out
  });

  it('US-096 API-117 5 requests per minute per session, then 429', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    for (let i = 0; i < 5; i += 1) {
      const res = await post(disable, '/auth/mfa/disable', cookie, { password: 'x', code: 'nope' });
      expect(res.status).toBe(400);
    }
    const limited = await post(disable, '/auth/mfa/disable', cookie, { password: 'x', code: 'nope' });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

// --- TC-318 wrong input, e-mail failure --------------------------------------------------------------------

describe('TC-318 wrong password or code, e-mail failure (EC-103, EC-104, RULE-066)', () => {
  it('US-096 TC-318 EC-103 a wrong password or wrong code is refused, counted, and nothing changes', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    const [disabledBefore, tokensBefore] = [await eventCount('mfa_disabled'), app.provider.liveTokens()];
    const badPassword = await post(disable, '/auth/mfa/disable', cookie, { password: 'nope', code: code() });
    expect(badPassword.status).toBe(401);
    expect((await problem(badPassword)).code).toBe('INVALID_CREDENTIALS');
    const good = code();
    const badCode = await post(disable, '/auth/mfa/disable', cookie, {
      password: OWNER_PASSWORD,
      code: good === '000000' ? '111111' : '000000',
    });
    expect(badCode.status).toBe(401);
    expect((await problem(badCode)).code).toBe('MFA_CODE_INVALID');
    expect(await failures()).toBe(2);
    expect(await setting()).toBe(true);
    expect(verifiedFactors()).toBe(1);
    expect(await eventCount('mfa_disabled')).toBe(disabledBefore);
    expect(app.provider.liveTokens()).toBe(tokensBefore);
  });

  it('US-096 TC-318 RULE-066 five wrong codes lock turning off (423), even with the right code', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    for (let i = 0; i < 5; i += 1) {
      app.clock.minutes(1); // a new 60 s rate-limit token each time; after the sign-in's success
      const res = await post(disable, '/auth/mfa/disable', cookie, {
        password: OWNER_PASSWORD,
        code: code() === '000000' ? '111111' : '000000',
      });
      expect(res.status).toBe(401);
    }
    app.clock.minutes(1);
    const locked = await post(disable, '/auth/mfa/disable', cookie, {
      password: OWNER_PASSWORD,
      code: code(),
    });
    expect(locked.status).toBe(423);
    expect((await problem(locked)).code).toBe('AUTH_LOCKED');
    expect(await setting()).toBe(true);
    app.clock.minutes(15);
  });

  it('US-096 TC-318 EC-104 the e-mail provider down: the change stands, the in-app alert and activity exist, the e-mail is retried', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    await app.tick(); // earlier tests' pending deliveries go first
    app.email.reset();
    app.email.fail(1);
    const res = await post(disable, '/auth/mfa/disable', cookie, { password: OWNER_PASSWORD, code: code() });
    expect(res.status).toBe(200);
    await app.tick();
    expect(await setting()).toBe(false);
    expect(await events()).toContain('mfa_disabled');
    expect(app.email.attempts).toHaveLength(1);
    expect(app.email.sent).toHaveLength(0); // the first attempt failed
    const deliveries = async () =>
      app.db.query<{ channel: string; status: string }>(
        `select d.channel, d.status from public.notification_delivery d join public.notification n on n.id = d.notification_id
         where n.account_id = $1 and n.title like 'Second factor turned off%' order by n.created_at desc, d.channel limit 2`,
        [app.owner.accountId],
      );
    expect(await deliveries()).toEqual([
      { channel: 'email', status: 'retrying' },
      { channel: 'in_app', status: 'sent' },
    ]);
    // RULE-044 retry policy: the next attempt sends it.
    for (const minutes of [1, 4]) {
      app.clock.minutes(minutes);
      await app.tick();
    }
    expect(
      app.email.sent.map((s) => s.message.title).filter((title) => title.startsWith('Second factor')),
    ).toEqual(['Second factor turned off: your password alone now signs in']);
  });
});

// --- TC-315 sign-in off and on -----------------------------------------------------------------------------

describe('TC-315 sign-in with the second factor off, and on (API-002, RULE-088, RULE-065, RULE-066)', () => {
  it('US-096 TC-315 US-001 TC-001 off: the password alone signs in (signedIn true, session cookie, no challenge)', async () => {
    await turnOff();
    app.clock.minutes(1); // so this sign-in is the latest activity entry
    const tokensBefore = app.provider.liveTokens();
    const res = await startSignIn();
    expect(res.status).toBe(200);
    const body = (await res.json()) as Json;
    expect(contractErrors('SignInChallenge', body)).toEqual([]);
    expect(body).toEqual({ signedIn: true, mfaEnrollmentRequired: false });
    const cookie = cookieFrom(res);
    expect(res.headers.get('set-cookie')).toMatch(
      /^__Host-msq_session=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );
    expect(await meStatus(cookie)).toBe(200);
    const [row] = await app.db.query<{ metadata: { method: string } }>(
      `select metadata from public.activity_log where event = 'sign_in' order by created_at desc, id desc limit 1`,
    );
    expect(row!.metadata.method).toBe('password');
    expect(app.provider.liveTokens()).toBe(tokensBefore); // the provider session is signed out at once
  });

  it('US-096 TC-315 RULE-066 off: five wrong passwords lock sign-in for 15 minutes and queue the lockout e-mail', async () => {
    await turnOff();
    await app.db.query(`delete from ops.job where kind = 'email.lockout'`);
    app.clock.minutes(1); // failures count after the last success (the sign-in of turnOff)
    for (let i = 0; i < 5; i += 1) {
      expect((await startSignIn('wrong password')).status).toBe(401);
      app.clock.minutes(1);
    }
    const locked = await startSignIn(); // correct password, still locked
    expect(locked.status).toBe(423);
    expect(locked.headers.get('set-cookie')).toBeNull();
    const jobs = await app.db.query(`select 1 from ops.job where kind = 'email.lockout'`);
    expect(jobs).toHaveLength(1);
    app.clock.minutes(15);
    expect((await startSignIn()).status).toBe(200);
  });

  it('US-096 TC-315 off: the 10 per minute per IP limit of API-002 still applies', async () => {
    await turnOff();
    const ip = '203.0.113.77';
    for (let i = 0; i < 10; i += 1) {
      const res = await call(
        signIn,
        apiRequest('POST', '/auth/sign-in', {
          body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
          csrf: false,
          ip,
        }),
      );
      expect(res.status).toBe(200);
    }
    const limited = await call(
      signIn,
      apiRequest('POST', '/auth/sign-in', {
        body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
        csrf: false,
        ip,
      }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('set-cookie')).toBeNull();
  });

  it('US-096 TC-315 RULE-065 off: the 60-minute idle timeout and the 12-hour maximum still end the session', async () => {
    await turnOff();
    const idle = await signInWithPassword();
    app.clock.minutes(60);
    expect(await meStatus(idle)).toBe(401);
    const busy = await signInWithPassword();
    for (let i = 0; i < 24; i += 1) {
      app.clock.minutes(30);
      const status = await meStatus(busy);
      expect(status).toBe(i < 23 ? 200 : 401);
    }
  });

  it('US-096 TC-315 US-001 TC-001 on: the password alone is refused a session; the two-step sign-in is unchanged', async () => {
    await resetToOn();
    app.clock.minutes(1); // so this sign-in is the latest activity entry
    const first = await startSignIn();
    expect(first.status).toBe(200);
    expect(first.headers.get('set-cookie')).toBeNull(); // password-only gets no session while the factor is on
    const body = (await first.json()) as Json;
    expect(contractErrors('SignInChallenge', body)).toEqual([]);
    expect(body).toMatchObject({ signedIn: false, mfaEnrollmentRequired: false });
    expect(typeof body.challengeToken).toBe('string');
    const second = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: { challengeToken: body.challengeToken, code: code() },
        csrf: false,
      }),
    );
    expect(second.status).toBe(200);
    const [row] = await app.db.query<{ metadata: { method: string } }>(
      `select metadata from public.activity_log where event = 'sign_in' order by created_at desc, id desc limit 1`,
    );
    expect(row!.metadata.method).toBe('totp');
  });
});

// --- Re-authentication (API-007) ------------------------------------------------------------------------------

describe('re-authentication with the second factor off or on (API-007, RULE-088, RULE-063)', () => {
  it('US-096 RULE-088 off: the password alone gives the 5-minute token; a code sent along is ignored', async () => {
    const cookie = await turnOff();
    const passwordOnly = await post(reauthenticate, '/auth/reauthenticate', cookie, {
      password: OWNER_PASSWORD,
    });
    expect(passwordOnly.status).toBe(200);
    expect(contractErrors('ReauthResponse', await passwordOnly.json())).toEqual([]);
    const withCode = await post(reauthenticate, '/auth/reauthenticate', cookie, {
      password: OWNER_PASSWORD,
      code: '000000',
    });
    expect(withCode.status).toBe(200);
  });

  it('US-096 RULE-066 off: a wrong password is refused and counted', async () => {
    const cookie = await turnOff();
    const res = await post(reauthenticate, '/auth/reauthenticate', cookie, { password: 'nope' });
    expect(res.status).toBe(401);
    expect((await problem(res)).code).toBe('INVALID_CREDENTIALS');
    expect(await failures()).toBe(1);
  });

  it('US-096 RULE-088 on: password-only re-authentication is refused (400 on code), before any password check', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    const calls = app.provider.calls.length;
    const res = await post(reauthenticate, '/auth/reauthenticate', cookie, { password: OWNER_PASSWORD });
    expect(res.status).toBe(400);
    const p = await problem(res);
    expect(p.code).toBe('VALIDATION_FAILED');
    expect(p.errors?.map((e) => e.field)).toEqual(['code']);
    expect(app.provider.calls.length).toBe(calls);
    expect(await failures()).toBe(0);
    const ok = await post(reauthenticate, '/auth/reauthenticate', cookie, {
      password: OWNER_PASSWORD,
      code: code(),
    });
    expect(ok.status).toBe(200);
  });
});

// --- TC-316 turn on ------------------------------------------------------------------------------------------

async function startEnable(cookie: string) {
  const res = await post(enable, '/auth/mfa/enable', cookie, { password: OWNER_PASSWORD });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { challengeToken: string; factorId: string; otpauthUri: string };
  expect(contractErrors('MfaEnableStart', body)).toEqual([]);
  return body;
}

describe('TC-316 turn the second factor on again (API-118, API-119, EC-106)', () => {
  it('US-096 TC-316 password, QR, first code: 10 new recovery codes once (hashed), setting on, activity, other sessions signed out', async () => {
    const current = await turnOff();
    const other = await signInWithPassword();
    const tokensBefore = app.provider.liveTokens();
    const started = await startEnable(current);
    expect(started.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    expect(await setting()).toBe(false); // nothing changes before the first code (EC-106)

    const first = totp(secretFromUri(started.otpauthUri), app.clock.now());
    const res = await post(confirmEnable, '/auth/mfa/enable/confirm', current, {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: first,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { recoveryCodes: string[] };
    expect(contractErrors('MfaEnableConfirmResponse', body)).toEqual([]);
    expect(body.recoveryCodes).toHaveLength(10);
    expect(new Set(body.recoveryCodes).size).toBe(10);
    for (const c of body.recoveryCodes) expect(c).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const stored = await app.db.query<{ code_hash: string }>(
      `select code_hash from ops.mfa_recovery_code where user_id = $1`,
      [app.owner.userId],
    );
    expect(stored).toHaveLength(10);
    expect(stored.every((r) => r.code_hash.startsWith('scrypt$'))).toBe(true);
    expect(stored.some((r) => body.recoveryCodes.some((c) => r.code_hash.includes(c)))).toBe(false);

    expect(await setting()).toBe(true);
    expect(verifiedFactors()).toBe(1);
    expect(await meStatus(other)).toBe(401);
    expect(await meStatus(current)).toBe(200);
    const [entry] = await app.db.query<{ metadata: Json }>(
      `select metadata from public.activity_log where event = 'mfa_enrolled' order by created_at desc limit 1`,
    );
    expect(entry!.metadata).toEqual({ otherSessions: 1 });
    expect(app.provider.liveTokens()).toBe(tokensBefore); // the enrolment's provider session is signed out

    // The codes are shown once: the challenge cannot be used again.
    const again = await post(confirmEnable, '/auth/mfa/enable/confirm', current, {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: first,
    });
    expect(again.status).toBe(401);

    // TC-001 re-run with the factor back on: password, then the code.
    const signInRes = await startSignIn();
    expect(signInRes.headers.get('set-cookie')).toBeNull();
    expect(((await signInRes.json()) as Json).signedIn).toBe(false);
    await expect(signInOwner(app)).resolves.toMatch(/^__Host-msq_session=/);
    // A new recovery code signs in once.
    const { challengeToken } = (await (await startSignIn()).json()) as { challengeToken: string };
    const withRecovery = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: { challengeToken, code: body.recoveryCodes[0] },
        csrf: false,
      }),
    );
    expect(withRecovery.status).toBe(200);
  });

  it('US-096 TC-316 EC-106 an abandoned attempt leaves the setting off; starting again replaces the unfinished factor', async () => {
    const cookie = await turnOff();
    const first = await startEnable(cookie);
    expect(await setting()).toBe(false);
    expect(await recoveryCodeCount()).toBe(0);
    // Password-only sign-in still works (still off).
    expect(((await (await startSignIn()).json()) as Json).signedIn).toBe(true);
    const second = await startEnable(cookie);
    expect(second.factorId).not.toBe(first.factorId);
    const factors = app.provider.users.get(app.owner.userId)!.factors;
    expect(factors.map((f) => [f.id, f.status])).toEqual([[second.factorId, 'unverified']]);
    // The first (abandoned) challenge no longer works.
    const stale = await post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
      challengeToken: first.challengeToken,
      factorId: first.factorId,
      code: totp(secretFromUri(first.otpauthUri), app.clock.now()),
    });
    expect(stale.status).toBe(401);
    expect(await setting()).toBe(false);
    // An expired challenge (over 5 minutes) is refused too.
    app.clock.minutes(6);
    const late = await post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
      challengeToken: second.challengeToken,
      factorId: second.factorId,
      code: totp(secretFromUri(second.otpauthUri), app.clock.now()),
    });
    expect(late.status).toBe(401);
    expect(await setting()).toBe(false);
  });

  it('US-096 EC-103 API-118 wrong password: 401 counted; API-119 wrong code: 401 counted; setting stays off', async () => {
    const cookie = await turnOff();
    const badPassword = await post(enable, '/auth/mfa/enable', cookie, { password: 'nope' });
    expect(badPassword.status).toBe(401);
    expect((await problem(badPassword)).code).toBe('INVALID_CREDENTIALS');
    const started = await startEnable(cookie);
    const right = totp(secretFromUri(started.otpauthUri), app.clock.now());
    const badCode = await post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: right === '000000' ? '111111' : '000000',
    });
    expect(badCode.status).toBe(401);
    expect((await problem(badCode)).code).toBe('MFA_CODE_INVALID');
    expect(await failures()).toBe(2);
    expect(await setting()).toBe(false);
    // A factor id other than the one of the challenge is refused (and counted).
    const otherFactor = await post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
      challengeToken: started.challengeToken,
      factorId: '00000000-0000-4000-8000-000000000000',
      code: right,
    });
    expect(otherFactor.status).toBe(401);
  });

  it('US-096 API-118 answers 409 CONFLICT while the second factor is on', async () => {
    await resetToOn();
    const cookie = await signInOwner(app);
    const res = await post(enable, '/auth/mfa/enable', cookie, { password: OWNER_PASSWORD });
    expect(res.status).toBe(409);
    expect(await failures()).toBe(0);
  });

  it('US-096 the enable challenge belongs to its session: another session, API-003 and API-005 cannot use it; a sign-in challenge cannot turn it on', async () => {
    const cookie = await turnOff();
    const otherSession = await signInWithPassword();
    const started = await startEnable(cookie);
    const first = totp(secretFromUri(started.otpauthUri), app.clock.now());
    const fromOther = await post(confirmEnable, '/auth/mfa/enable/confirm', otherSession, {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: first,
    });
    expect(fromOther.status).toBe(401);
    const viaEnrollConfirm = await call(
      confirmEnroll,
      apiRequest('POST', '/auth/mfa/enroll/confirm', {
        body: { challengeToken: started.challengeToken, factorId: started.factorId, code: first },
        csrf: false,
      }),
    );
    expect(viaEnrollConfirm.status).toBe(401);
    expect(viaEnrollConfirm.headers.get('set-cookie')).toBeNull();
    const viaEnroll = await call(
      enroll,
      apiRequest('POST', '/auth/mfa/enroll', {
        body: { challengeToken: started.challengeToken },
        csrf: false,
      }),
    );
    expect(viaEnroll.status).toBe(401);
    const viaVerify = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: { challengeToken: started.challengeToken, code: first },
        csrf: false,
      }),
    );
    expect(viaVerify.status).toBe(401);
    expect(await setting()).toBe(false);

    // A sign-in challenge (factor on) cannot be used for API-119.
    await resetToOn();
    const onCookie = await signInOwner(app);
    const signInChallenge = ((await (await startSignIn()).json()) as { challengeToken: string })
      .challengeToken;
    const res = await post(confirmEnable, '/auth/mfa/enable/confirm', onCookie, {
      challengeToken: signInChallenge,
      factorId: app.provider.users.get(app.owner.userId)!.factors[0]!.id,
      code: code(),
    });
    expect(res.status).toBe(401);
  });
});

// --- TC-317 (application half) ------------------------------------------------------------------------------

describe('TC-317 the Realtime token and the server session do not depend on the setting (API-044)', () => {
  it('US-096 TC-317 the Realtime token is issued from the app session with role msq_realtime, off and on', async () => {
    for (const off of [true, false]) {
      const cookie = off ? await turnOff() : (await resetToOn(), await signInOwner(app));
      expect(await setting()).toBe(!off);
      const res = await call(realtimeToken, apiRequest('POST', '/realtime/token', { cookie }));
      expect(res.status).toBe(200);
      const { token } = (await res.json()) as { token: string };
      const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')) as Json;
      expect(claims).toMatchObject({ sub: app.owner.userId, role: 'msq_realtime' });
      expect(claims.aal).toBeUndefined();
    }
  });
});

// --- Delete everything (data-model.md §2.9) -----------------------------------------------------------------

describe('delete everything sets the second factor back to on (RULE-062, data-model.md §2.9)', () => {
  it('US-096 RULE-062 after delete everything the setting is on and the next sign-in sets the factor up again', async () => {
    const cookie = await turnOff();
    const grant = await post(reauthenticate, '/auth/reauthenticate', cookie, { password: OWNER_PASSWORD });
    const { reauthToken } = (await grant.json()) as { reauthToken: string };
    const res = await call(
      deleteEverything,
      apiRequest('POST', '/privacy/delete-everything', {
        cookie,
        body: { confirmationPhrase: 'DELETE EVERYTHING' },
        headers: { 'x-reauth-token': reauthToken },
      }),
    );
    expect([200, 202]).toContain(res.status);
    await app.settle();
    expect(await setting()).toBe(true);
    const next = await startSignIn();
    expect(next.headers.get('set-cookie')).toBeNull();
    expect(await next.json()).toMatchObject({ signedIn: false, mfaEnrollmentRequired: true });
  });
});

// --- CR-016 A5 security review (docs/07-security/security-review.md §8) --------------------------------------

describe('A5 security review: provider factors follow the setting (SEC-020) and turning on is announced (SEC-021)', () => {
  it('SEC-020 a verified factor left at the provider while off is removed by API-118, so the factor can be turned on again', async () => {
    const cookie = await turnOff();
    // A verified factor the app did not record: an API-119 whose database step failed after the provider verified
    // the code, or a factor enrolled directly at the provider with the password (Supabase Auth is reachable).
    app.provider.addVerifiedFactor(app.owner.userId);
    expect(verifiedFactors()).toBe(1);
    const started = await startEnable(cookie); // GoTrue would refuse the enrolment at AAL1 without the clean-up
    expect(app.provider.calls).toContain('deleteFactorAsAdmin');
    const factors = app.provider.users.get(app.owner.userId)!.factors;
    expect(factors.map((f) => [f.id, f.status])).toEqual([[started.factorId, 'unverified']]);
    const res = await post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: totp(secretFromUri(started.otpauthUri), app.clock.now()),
    });
    expect(res.status).toBe(200);
    expect(await setting()).toBe(true);
    expect(verifiedFactors()).toBe(1); // only the factor set up now
  });

  it('SEC-020 turning off removes every verified factor, not only the one the code was checked against', async () => {
    await resetToOn();
    app.provider.addVerifiedFactor(app.owner.userId); // a second verified factor (normally never there)
    expect(verifiedFactors()).toBe(2);
    const cookie = await signInOwner(app);
    const res = await post(disable, '/auth/mfa/disable', cookie, { password: OWNER_PASSWORD, code: code() });
    expect(res.status).toBe(200);
    expect(await setting()).toBe(false);
    expect(verifiedFactors()).toBe(0);
    expect(app.provider.users.get(app.owner.userId)!.factors).toEqual([]);
  });

  it('SEC-020 confirming API-119 ends every other open challenge of the person', async () => {
    const cookie = await turnOff();
    await startEnable(cookie); // an earlier attempt in the same session, left open
    const started = await startEnable(cookie);
    const res = await post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: totp(secretFromUri(started.otpauthUri), app.clock.now()),
    });
    expect(res.status).toBe(200);
    const open = await app.db.query(
      `select 1 from ops.auth_challenge where user_id = $1 and used_at is null`,
      [app.owner.userId],
    );
    expect(open).toHaveLength(0);
  });

  it('SEC-021 ASVS 2.2.3 turning the factor on sends the security alert in-app and by e-mail', async () => {
    const cookie = await turnOff();
    await app.tick();
    app.email.reset();
    const started = await startEnable(cookie);
    const res = await post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: totp(secretFromUri(started.otpauthUri), app.clock.now()),
    });
    expect(res.status).toBe(200);
    await app.tick();
    const alerts = await app.db.query<{ title: string; type: string; channels: string[] }>(
      `select n.title, n.type, array(select d.channel from public.notification_delivery d
                                     where d.notification_id = n.id order by d.channel) as channels
       from public.notification n where n.account_id = $1 and n.title like 'Second factor turned on%'
       order by n.created_at desc limit 1`,
      [app.owner.accountId],
    );
    expect(alerts).toEqual([
      {
        title: 'Second factor turned on with a new authenticator app',
        type: 'system_alert',
        channels: ['email', 'in_app'],
      },
    ]);
    expect(
      app.email.sent
        .filter((s) => s.message.title.startsWith('Second factor turned on'))
        .map((s) => [s.message.title, s.to]),
    ).toEqual([['Second factor turned on with a new authenticator app', OWNER_EMAIL]]);
    // The alert carries no code, secret or recovery code.
    const sent = JSON.stringify(app.email.sent);
    expect(sent).not.toContain(secretFromUri(started.otpauthUri));
    for (const c of ((await res.json()) as { recoveryCodes: string[] }).recoveryCodes) {
      expect(sent).not.toContain(c);
    }
  });

  it('SEC-024 the privacy page no longer says that sign-in always needs a code (both languages)', () => {
    expect(messagesFor('en').privacyPage.security).toContain('unless the owner turned the second factor off');
    expect(messagesFor('ar').privacyPage.security).toContain('إلا إذا أوقف المالك العامل الثاني');
  });
});
