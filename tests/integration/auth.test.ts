import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as verify } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as reauthenticate } from '@/app/api/v1/auth/reauthenticate/route';
import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { POST as signOut } from '@/app/api/v1/auth/sign-out/route';
import { GET as me } from '@/app/api/v1/me/route';
import { setContainerForTests } from '@/app/_server/container';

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

/** US-001 Sign in securely — TC-001…TC-005, RULE-065, RULE-066, EC-046. */

let app: TestApp;

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => {
  setContainerForTests(app.container);
});

async function startSignIn(password = OWNER_PASSWORD, email = OWNER_EMAIL, ip?: string) {
  return call(signIn, apiRequest('POST', '/auth/sign-in', { body: { email, password }, csrf: false, ip }));
}

async function activityEvents(): Promise<string[]> {
  const rows = await app.db.query<{ event: string }>(
    `select event from public.activity_log where account_id = $1 order by created_at, id`,
    [app.owner.accountId],
  );
  return rows.map((r) => r.event);
}

async function clearLockState() {
  await app.db.query(`delete from ops.login_attempt`);
  await app.db.query(`delete from ops.auth_lockout`);
}

describe('first sign-in: password + e-mailed code (API-002, API-003; CR-017 RULE-089, RULE-091)', () => {
  it('US-001 TC-001 TC-334 the password e-mails a code (no session, no app set-up asked); the code starts a session', async () => {
    const first = await startSignIn();
    expect(first.status).toBe(200);
    const challenge = (await first.json()) as Record<string, unknown>;
    expect(contractErrors('SignInChallenge', challenge)).toEqual([]);
    // CR-017 Q-8: no forced enrolment; the app is off for a new account, so only the e-mailed code is offered.
    expect(challenge).toMatchObject({
      mfaEnrollmentRequired: false,
      methods: ['email'],
      emailCodeSent: true,
    });
    expect(challenge).not.toHaveProperty('signedIn');
    expect(first.headers.get('set-cookie')).toBeNull(); // no session after the password alone (RULE-089)
    expect(app.codeMailer.sent).toHaveLength(1);

    const wrong = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: { challengeToken: challenge.challengeToken, method: 'email', code: '000000' },
        csrf: false,
      }),
    );
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as { code: string }).code).toBe('MFA_CODE_INVALID');

    const ok = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: {
          challengeToken: challenge.challengeToken,
          method: 'email',
          code: app.codeMailer.last('sign_in'),
        },
        csrf: false,
      }),
    );
    expect(ok.status).toBe(200);
    expect(contractErrors('Session', await ok.clone().json())).toEqual([]);
    const cookie = ok.headers.get('set-cookie') ?? '';
    // TC-205 TD-059: `__Host-` prefix, Secure, Path=/ and no Domain (CR-007 D-3).
    expect(cookie).toMatch(/^__Host-msq_session=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    expect(cookie).not.toMatch(/domain=/i);
    expect((await activityEvents()).sort()).toEqual(['sign_in', 'sign_in_failed']);
    const [row] = await app.db.query<{ metadata: Record<string, unknown> }>(
      `select metadata from public.activity_log where event = 'sign_in' order by created_at desc limit 1`,
    );
    expect(row?.metadata).toEqual({ method: 'email_code' });

    // The challenge is single use.
    const again = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: {
          challengeToken: challenge.challengeToken,
          method: 'email',
          code: app.codeMailer.last('sign_in'),
        },
        csrf: false,
      }),
    );
    expect(again.status).toBe(401);
  });

  it('US-001 CR-017 the removed enrolment endpoints (API-004, API-005) do not exist any more', async () => {
    const { existsSync } = await import('node:fs');
    expect(existsSync('src/app/api/v1/auth/mfa/enroll/route.ts')).toBe(false);
    expect(existsSync('src/app/api/v1/auth/mfa/enroll/confirm/route.ts')).toBe(false);
  });
});

describe('sign-in with password and TOTP (API-002, API-003)', () => {
  beforeEach(clearLockState);

  it('US-001 TC-001 TC-332 signs in with password + authenticator app code and records the sign-in', async () => {
    app.clock.minutes(1); // a later entry than the first test's sign-in
    const cookie = await signInOwner(app);
    const profile = await call(me, apiRequest('GET', '/me', { cookie }));
    expect(profile.status).toBe(200);
    const body = await profile.json();
    expect(contractErrors('Me', body)).toEqual([]);
    expect(body).toMatchObject({ email: OWNER_EMAIL, role: 'owner', timeZone: 'Asia/Riyadh' });
    const rows = await app.db.query<{ metadata: { method: string } }>(
      `select metadata from public.activity_log where event = 'sign_in' order by created_at desc limit 1`,
    );
    expect(rows[0]?.metadata).toEqual({ method: 'totp' });
  });

  it('US-001 the error for an unknown e-mail and a wrong password is identical (API-002)', async () => {
    const unknown = await startSignIn('whatever', 'nobody@example.test');
    const wrong = await startSignIn('wrong password');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    const a = (await unknown.json()) as Record<string, unknown>;
    const b = (await wrong.json()) as Record<string, unknown>;
    expect(a.code).toBe('INVALID_CREDENTIALS');
    expect({ ...a, requestId: undefined }).toEqual({ ...b, requestId: undefined });
  });

  it('US-001 CR-017 Q-7 a recovery code is refused by the contract (six digits only)', async () => {
    const { challengeToken } = (await (await startSignIn()).json()) as { challengeToken: string };
    const res = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', {
        body: { challengeToken, method: 'totp', code: 'ABCD-2345' },
        csrf: false,
      }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('VALIDATION_FAILED');
  });

  it('US-001 TC-326 an expired challenge (over 10 minutes, CR-017 RULE-090) is refused', async () => {
    const { challengeToken } = (await (await startSignIn()).json()) as { challengeToken: string };
    app.clock.minutes(11);
    const code = totp(app.provider.secretOf(app.owner.userId), app.clock.now());
    const res = await call(
      verify,
      apiRequest('POST', '/auth/mfa/verify', { body: { challengeToken, method: 'totp', code }, csrf: false }),
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('MFA_CODE_INVALID');
  });

  it('rejects malformed bodies with VALIDATION_FAILED', async () => {
    const res = await call(
      signIn,
      apiRequest('POST', '/auth/sign-in', { body: { email: 'not-an-email' }, csrf: false }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string; errors: { field: string }[] };
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(body.errors.map((e) => e.field).sort()).toEqual(['email', 'password']);
  });
});

describe('lockout (RULE-066, EC-046)', () => {
  beforeEach(clearLockState);

  it('US-001 TC-005 four failures do not lock; the correct password and code still sign in', async () => {
    for (let i = 0; i < 4; i += 1) expect((await startSignIn('wrong')).status).toBe(401);
    await expect(signInOwner(app)).resolves.toMatch(/^__Host-msq_session=/);
  });

  it('US-001 TC-004 the 5th failure in 15 minutes locks sign-in for 15 minutes and queues the lockout e-mail', async () => {
    await app.db.query(`delete from ops.job`);
    for (let i = 0; i < 4; i += 1) {
      expect((await startSignIn('wrong')).status).toBe(401);
      app.clock.minutes(2); // 5 failures within 10 minutes
    }
    expect((await startSignIn('wrong')).status).toBe(401);

    const locked = await startSignIn(); // correct password
    expect(locked.status).toBe(423);
    const problem = (await locked.json()) as { code: string; rule: string };
    expect(problem).toMatchObject({ code: 'AUTH_LOCKED', rule: 'RULE-066' });
    expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(14 * 60);

    const jobs = await app.db.query<{ kind: string; payload: { userId: string } }>(
      `select kind, payload from ops.job`,
    );
    expect(jobs).toEqual([{ kind: 'email.lockout', payload: { userId: app.owner.userId } }]);
    expect(await activityEvents()).toContain('lockout');

    app.clock.minutes(15);
    await expect(signInOwner(app)).resolves.toMatch(/^__Host-msq_session=/);
  });

  it('US-001 RULE-066 wrong second-factor codes count towards the lockout', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { challengeToken } = (await (await startSignIn()).json()) as { challengeToken: string };
      const res = await call(
        verify,
        apiRequest('POST', '/auth/mfa/verify', {
          body: { challengeToken, method: 'totp', code: '000000' },
          csrf: false,
        }),
      );
      expect(res.status).toBe(401);
    }
    expect((await startSignIn()).status).toBe(423);
  });

  it('failures older than 15 minutes do not count', async () => {
    for (let i = 0; i < 4; i += 1) await startSignIn('wrong');
    app.clock.minutes(16);
    expect((await startSignIn('wrong')).status).toBe(401);
    expect((await startSignIn()).status).toBe(200);
  });
});

describe('sessions (RULE-065)', () => {
  beforeEach(clearLockState);

  it('US-001 TC-003 RULE-065 a session survives 29 idle minutes and ends at 30', async () => {
    const cookie = await signInOwner(app);
    app.clock.minutes(29);
    expect((await call(me, apiRequest('GET', '/me', { cookie }))).status).toBe(200);
    app.clock.minutes(30);
    const res = await call(me, apiRequest('GET', '/me', { cookie }));
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('SESSION_IDLE_TIMEOUT');
    // The session is revoked, not just rejected once.
    expect(
      ((await (await call(me, apiRequest('GET', '/me', { cookie }))).json()) as { code: string }).code,
    ).toBe('UNAUTHENTICATED');
  });

  it('US-001 TC-200 RULE-065 TD-057 a session in daily use ends 12 hours after sign-in (401 UNAUTHENTICATED)', async () => {
    const cookie = await signInOwner(app);
    // Used every 20 minutes, so the 30-minute idle timeout (CR-020 C2) never applies.
    for (let i = 0; i < 35; i += 1) {
      app.clock.minutes(20);
      expect((await call(me, apiRequest('GET', '/me', { cookie }))).status).toBe(200);
    }
    app.clock.minutes(19); // 11:59 after sign-in
    expect((await call(me, apiRequest('GET', '/me', { cookie }))).status).toBe(200);
    app.clock.minutes(1); // exactly 12:00
    const res = await call(me, apiRequest('GET', '/me', { cookie }));
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('UNAUTHENTICATED');
    const [row] = await app.db.query<{ revoked_at: Date | null }>(
      `select revoked_at from ops.user_session order by created_at desc limit 1`,
    );
    expect(row?.revoked_at).not.toBeNull();
    // A new sign-in (password and second factor) gives a fresh 12 hours.
    const fresh = await signInOwner(app);
    expect((await call(me, apiRequest('GET', '/me', { cookie: fresh }))).status).toBe(200);
  });

  it('requests without a session are UNAUTHENTICATED', async () => {
    const res = await call(me, apiRequest('GET', '/me'));
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('UNAUTHENTICATED');
  });

  it('US-001 sign-out revokes the session and clears the cookie (API-006)', async () => {
    const cookie = await signInOwner(app);
    const res = await call(signOut, apiRequest('POST', '/auth/sign-out', { cookie }));
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await call(me, apiRequest('GET', '/me', { cookie }))).status).toBe(401);
    expect(await activityEvents()).toContain('sign_out');
  });

  it('state-changing requests need the CSRF header and the app origin', async () => {
    const cookie = await signInOwner(app);
    const noHeader = await call(signOut, apiRequest('POST', '/auth/sign-out', { cookie, csrf: false }));
    expect(noHeader.status).toBe(403);
    expect(((await noHeader.json()) as { code: string }).code).toBe('CSRF_CHECK_FAILED');
    const foreign = await call(
      signOut,
      apiRequest('POST', '/auth/sign-out', {
        cookie,
        csrf: false,
        headers: { origin: 'https://evil.test', 'x-requested-with': 'msq' },
      }),
    );
    expect(foreign.status).toBe(403);
  });
});

describe('re-authentication (API-007)', () => {
  beforeEach(clearLockState);

  it('US-002 returns a 5-minute token for the correct password and a fresh code', async () => {
    const cookie = await signInOwner(app);
    const code = totp(app.provider.secretOf(app.owner.userId), app.clock.now());
    const res = await call(
      reauthenticate,
      apiRequest('POST', '/auth/reauthenticate', {
        cookie,
        body: { password: OWNER_PASSWORD, method: 'totp', code },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reauthToken: string; expiresAt: string };
    expect(contractErrors('ReauthResponse', body)).toEqual([]);
    expect(new Date(body.expiresAt).getTime() - app.clock.now().getTime()).toBe(5 * 60 * 1000);
  });

  it('US-002 a wrong password or code is refused and counts towards RULE-066', async () => {
    const cookie = await signInOwner(app);
    const badPassword = await call(
      reauthenticate,
      apiRequest('POST', '/auth/reauthenticate', {
        cookie,
        body: { password: 'nope', method: 'totp', code: '123456' },
      }),
    );
    expect(((await badPassword.json()) as { code: string }).code).toBe('INVALID_CREDENTIALS');
    const badCode = await call(
      reauthenticate,
      apiRequest('POST', '/auth/reauthenticate', {
        cookie,
        body: { password: OWNER_PASSWORD, method: 'totp', code: '000000' },
      }),
    );
    expect(((await badCode.json()) as { code: string }).code).toBe('MFA_CODE_INVALID');
    const failures = await app.db.query(`select 1 from ops.login_attempt where not succeeded`);
    expect(failures).toHaveLength(2);
  });
});

describe('rate limits (TD-001)', () => {
  it('sign-in allows 10 requests per minute per IP, then answers 429 with Retry-After', async () => {
    const ip = '203.0.113.99';
    // The unknown e-mail is also locked after 5 failures (423); the IP limit is checked first and applies at 11.
    for (let i = 0; i < 10; i += 1)
      expect([401, 423]).toContain((await startSignIn('wrong', 'nobody@example.test', ip)).status);
    const limited = await startSignIn('wrong', 'nobody@example.test', ip);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    app.clock.minutes(1);
    expect((await startSignIn('wrong', 'nobody@example.test', ip)).status).not.toBe(429);
  });
});
