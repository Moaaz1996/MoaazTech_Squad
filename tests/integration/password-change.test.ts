import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as activityLog } from '@/app/api/v1/activity-log/route';
import { POST as emailCode } from '@/app/api/v1/auth/email-code/route';
import { POST as verify } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as changePassword } from '@/app/api/v1/auth/password/route';
import { POST as confirmChange } from '@/app/api/v1/auth/password/confirm/route';
import { POST as requestReset } from '@/app/api/v1/auth/password-reset/route';
import { POST as resetAppCode } from '@/app/api/v1/auth/password-reset/app-code/route';
import { POST as completeReset } from '@/app/api/v1/auth/password-reset/complete/route';
import { POST as verifyReset } from '@/app/api/v1/auth/password-reset/verify/route';
import { POST as reauthenticate } from '@/app/api/v1/auth/reauthenticate/route';
import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { POST as signOut } from '@/app/api/v1/auth/sign-out/route';
import { GET as me, PATCH as patchMe } from '@/app/api/v1/me/route';
import { GET as notifications } from '@/app/api/v1/notifications/route';
import { GET as settings } from '@/app/api/v1/settings/route';
import { POST as authEmailHook } from '@/app/api/v1/webhooks/auth-email/route';
import { setContainerForTests } from '@/app/_server/container';
import { svixSign } from '@/lib/crypto/request-signature';
import { messagesFor } from '@/lib/i18n/messages';

import { pwnedPasswords } from '../support/fake-upstream';
import { contractErrors } from '../support/openapi';
import { totp } from '../support/totp';
import {
  apiRequest,
  call,
  cookieFrom,
  createTestApp,
  ensureAuthenticatorOn,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  type TestApp,
} from './support/app';

/**
 * CR-017 slice B3: change password (US-099, FR-115, RULE-092, API-122, API-121 `change_password`, API-124), forgot
 * password (US-100, FR-116, UC-027, RULE-095, API-125..API-128) and the forced change of a password shorter than
 * 8 characters (RULE-096, `PASSWORD_CHANGE_REQUIRED`, `Me.passwordChangeRequired`). TC-342..TC-347, TC-352..TC-359;
 * SEC-022, SEC-028, DEV-160. The code-secrecy scan of these routes (TC-351) is in code-secrecy.test.ts.
 * Test passwords are plain words (never key-shaped literals, tests/support/fake-keys.ts convention).
 */

const HOOK_KEY = Buffer.alloc(32, 9).toString('base64');
const NEW_PASSWORD = 'a brand new passphrase';
const OTHER_PASSWORD = 'another fresh passphrase';
let app: TestApp;
/** Start of the current test: activity entries and alerts are counted from here. */
let since: Date;

beforeAll(async () => {
  app = await createTestApp({ SUPABASE_AUTH_HOOK_SECRET: `v1,whsec_${HOOK_KEY}` });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  for (const table of [
    'ops.login_attempt',
    'ops.auth_lockout',
    'ops.rate_limit_bucket',
    'ops.auth_email_code',
    'ops.auth_challenge',
  ]) {
    await app.db.query(`delete from ${table}`);
  }
  await app.db.query(`update ops.user_session set revoked_at = now() where revoked_at is null`);
  await app.db.query(`update ops.job set status = 'cancelled' where status = 'queued'`);
  app.provider.setPassword(app.owner.userId, OWNER_PASSWORD);
  app.codeMailer.sent.length = 0;
  app.codeMailer.down = false;
  app.codeMailer.failNext = false;
  app.provider.failNext = null;
  app.provider.refusePasswords = null;
  pwnedPasswords.down = false;
  app.email.reset();
  await appOff();
  app.clock.minutes(61); // every RULE-090 window and activity timestamp starts fresh
  since = app.clock.now();
});

// --- helpers -----------------------------------------------------------------------------------------------

type Json = Record<string, unknown>;

async function appOff(): Promise<void> {
  await app.db.query(`update public.app_user set totp_enabled = false where id = $1`, [app.owner.userId]);
  app.provider.users.get(app.owner.userId)!.factors = [];
}

async function appOn(): Promise<void> {
  app.provider.users.get(app.owner.userId)!.factors = [];
  await ensureAuthenticatorOn(app);
}

function appCode(): string {
  return totp(app.provider.secretOf(app.owner.userId), app.clock.now());
}

function post(
  handler: Parameters<typeof call>[0],
  path: string,
  body: unknown,
  cookie?: string,
  ip?: string,
) {
  return call(handler, apiRequest('POST', path, { body, cookie, csrf: cookie !== undefined, ip }));
}

function get(handler: Parameters<typeof call>[0], path: string, cookie: string) {
  return call(handler, apiRequest('GET', path, { cookie }));
}

async function problem(res: Response): Promise<Json & { code: string; reasons?: string[] }> {
  return (await res.json()) as Json & { code: string; reasons?: string[] };
}

/** Password + e-mailed code (app off) or app code (app on); returns the session cookie. */
async function signInWith(password = OWNER_PASSWORD): Promise<string> {
  const res = await post(signIn, '/auth/sign-in', { email: OWNER_EMAIL, password });
  expect(res.status).toBe(200);
  const challenge = (await res.json()) as {
    challengeToken: string;
    methods: string[];
    emailCodeSent: boolean;
  };
  const method = challenge.methods.includes('totp') ? 'totp' : 'email';
  const code = method === 'totp' ? appCode() : app.codeMailer.last('sign_in');
  const ok = await post(verify, '/auth/mfa/verify', {
    challengeToken: challenge.challengeToken,
    method,
    code,
  });
  expect(ok.status).toBe(200);
  app.clock.seconds(61); // the next e-mailed sign-in code is allowed (RULE-090)
  return cookieFrom(ok);
}

async function meStatus(cookie: string): Promise<number> {
  return (await get(me, '/me', cookie)).status;
}

function check(cookie: string, newPassword = NEW_PASSWORD, currentPassword = OWNER_PASSWORD) {
  return post(changePassword, '/auth/password', { currentPassword, newPassword }, cookie);
}

function confirm(
  cookie: string,
  changeToken: string,
  code: string,
  method = 'email',
  newPassword = NEW_PASSWORD,
) {
  return post(confirmChange, '/auth/password/confirm', { changeToken, method, code, newPassword }, cookie);
}

async function startChange(
  cookie: string,
  newPassword = NEW_PASSWORD,
): Promise<Json & { changeToken: string }> {
  const res = await check(cookie, newPassword);
  expect(res.status).toBe(200);
  const body = (await res.json()) as Json & { changeToken: string };
  expect(contractErrors('PasswordChangeChallenge', body)).toEqual([]);
  return body;
}

async function events(): Promise<string[]> {
  const rows = await app.db.query<{ event: string }>(
    `select event from public.activity_log where account_id = $1 and created_at >= $2 order by created_at, id`,
    [app.owner.accountId, since],
  );
  return rows.map((r) => r.event);
}

async function eventCount(event: string): Promise<number> {
  return (await events()).filter((e) => e === event).length;
}

async function failures(): Promise<number> {
  return (await app.db.query(`select 1 from ops.login_attempt where not succeeded`)).length;
}

async function alertCount(template: string): Promise<number> {
  const title = (messagesFor('en').notificationTemplates as Record<string, { title: string }>)[template]!
    .title;
  return (
    await app.db.query(
      `select 1 from public.notification where account_id = $1 and title = $2 and created_at >= $3`,
      [app.owner.accountId, title, since],
    )
  ).length;
}

async function liveSessions(): Promise<number> {
  return (
    await app.db.query(`select 1 from ops.user_session where user_id = $1 and revoked_at is null`, [
      app.owner.userId,
    ])
  ).length;
}

function canSignIn(password: string) {
  return post(signIn, '/auth/sign-in', { email: OWNER_EMAIL, password }).then((r) => r.status);
}

function askReset(email = OWNER_EMAIL, ip?: string) {
  return post(requestReset, '/auth/password-reset', { email }, undefined, ip);
}

async function resetToken(): Promise<{ resetToken: string; appCodeRequired: boolean }> {
  expect((await askReset()).status).toBe(202);
  await app.settle();
  const res = await post(verifyReset, '/auth/password-reset/verify', {
    email: OWNER_EMAIL,
    code: app.codeMailer.last('password_reset'),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { resetToken: string; appCodeRequired: boolean };
  expect(contractErrors('PasswordResetChallenge', body)).toEqual([]);
  return body;
}

function complete(token: string, newPassword = NEW_PASSWORD) {
  return post(completeReset, '/auth/password-reset/complete', { resetToken: token, newPassword });
}

function hook(actionType: string) {
  const body = JSON.stringify({
    user: { id: app.owner.userId, email: OWNER_EMAIL },
    email_data: { email_action_type: actionType, site_url: 'https://msq.test' },
  });
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const ts = String(Math.floor(app.clock.now().getTime() / 1000));
  return call(
    authEmailHook,
    new Request('https://msq.test/api/v1/webhooks/auth-email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'webhook-id': id,
        'webhook-timestamp': ts,
        'webhook-signature': `v1,${svixSign(`whsec_${HOOK_KEY}`, id, ts, body)}`,
      },
      body,
    }),
  );
}

// --- Change password -----------------------------------------------------------------------------------------

describe('TC-342 change password in the owner order; every session ends (API-122, API-124; RULE-092)', () => {
  it('US-099 TC-342 app off: checks, then the e-mailed code; every session (this one too) ends; old password refused, new works; alert and activity; Telegram stays', async () => {
    await app.db.query(
      `insert into public.channel_link (account_id, channel, external_user_id) values ($1, 'telegram', '4242')
       on conflict do nothing`,
      [app.owner.accountId],
    );
    const other = await signInWith();
    const cookie = await signInWith();
    const grant = await (async () => {
      expect((await post(emailCode, '/auth/email-code', { purpose: 'reauthenticate' }, cookie)).status).toBe(
        200,
      );
      const res = await post(
        reauthenticate,
        '/auth/reauthenticate',
        { password: OWNER_PASSWORD, method: 'email', code: app.codeMailer.last('reauthenticate') },
        cookie,
      );
      expect(res.status).toBe(200);
      return ((await res.json()) as { reauthToken: string }).reauthToken;
    })();
    app.clock.seconds(61);

    const started = await startChange(cookie);
    expect(started).toMatchObject({ methods: ['email'], emailCodeSent: true, emailHint: 'o***@e***.test' });
    expect(started).not.toHaveProperty('code');
    const mail = app.codeMailer.sent.at(-1)!;
    expect(mail.purpose).toBe('change_password');
    // Nothing changed yet (EC-141).
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);

    const res = await confirm(cookie, started.changeToken, mail.code);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ signedOut: true });
    expect(contractErrors('PasswordChanged', body)).toEqual([]);
    expect(res.headers.get('set-cookie')).toMatch(/Max-Age=0/);

    expect(await meStatus(cookie)).toBe(401);
    expect(await meStatus(other)).toBe(401);
    expect(await liveSessions()).toBe(0);
    expect(
      await app.db.query(
        `select 1 from ops.reauth_grant g join ops.user_session s on s.id = g.session_id
                          where s.user_id = $1`,
        [app.owner.userId],
      ),
    ).toEqual([]);
    expect(grant).toBeTruthy();
    expect(await canSignIn(OWNER_PASSWORD)).toBe(401);
    expect(await canSignIn(NEW_PASSWORD)).toBe(200);
    expect(await eventCount('password_changed')).toBe(1);
    expect(await alertCount('passwordChanged')).toBe(1);
    await app.tick();
    expect(
      app.email.sent.some(
        (m) => m.message.title === messagesFor('en').notificationTemplates.passwordChanged.title,
      ),
    ).toBe(true);
    // Telegram links are not sessions (Q-16).
    expect(
      await app.db.query(`select 1 from public.channel_link where account_id = $1 and status = 'active'`, [
        app.owner.accountId,
      ]),
    ).toHaveLength(1);
    // The retried revocation job is not needed and was cancelled (EC-124).
    expect(
      await app.db.query(`select 1 from ops.job where kind = 'auth.revoke_sessions' and status = 'queued'`),
    ).toEqual([]);
    await app.db.query(`delete from public.channel_link where account_id = $1`, [app.owner.accountId]);
  });

  it('US-099 TC-342 app on: no e-mail until the owner chooses; "Use my app" and "E-mail me a code" (API-121) both confirm', async () => {
    await appOn();
    for (const method of ['totp', 'email'] as const) {
      app.provider.setPassword(app.owner.userId, OWNER_PASSWORD);
      const cookie = await signInWith();
      const before = app.codeMailer.sent.length;
      const started = await startChange(cookie);
      expect(started).toMatchObject({ methods: ['totp', 'email'], emailCodeSent: false });
      expect(app.codeMailer.sent.length).toBe(before);
      let code = appCode();
      if (method === 'email') {
        const sent = await post(
          emailCode,
          '/auth/email-code',
          { purpose: 'change_password', changeToken: started.changeToken },
          cookie,
        );
        expect(sent.status).toBe(200);
        expect(contractErrors('EmailCodeSent', await sent.json())).toEqual([]);
        code = app.codeMailer.last('change_password');
      }
      expect((await confirm(cookie, started.changeToken, code, method)).status).toBe(200);
      expect(app.provider.passwordOf(app.owner.userId)).toBe(NEW_PASSWORD);
      app.clock.minutes(2);
    }
  });

  it('US-099 TC-342 API-121 change_password without an open attempt of this session is 409; a sign-in code does not confirm a change (TC-330)', async () => {
    const cookie = await signInWith();
    expect((await post(emailCode, '/auth/email-code', { purpose: 'change_password' }, cookie)).status).toBe(
      409,
    );
    const started = await startChange(cookie);
    const other = await signInWith();
    expect(
      (
        await post(
          emailCode,
          '/auth/email-code',
          { purpose: 'change_password', changeToken: started.changeToken },
          other,
        )
      ).status,
    ).toBe(409);
    // Another session cannot confirm this attempt.
    expect((await confirm(other, started.changeToken, app.codeMailer.last('change_password'))).status).toBe(
      409,
    );
    // The sign-in code of the second session is not a change-password code.
    expect((await confirm(cookie, started.changeToken, app.codeMailer.last('sign_in'))).status).toBe(401);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
  });
});

describe('TC-343 policy at the check step, before any code (RULE-092, RULE-096; EC-120, EC-121)', () => {
  it('US-099 TC-343 7 refused, 8 and 64 accepted, 65 refused; same as current, leaked, every reason at once; never counted, no code sent', async () => {
    const cookie = await signInWith();
    const cases: [string, string[]][] = [
      ['seven77', ['too_short']],
      ['x'.repeat(65), ['too_long']],
      [OWNER_PASSWORD, ['same_as_current']],
      ['password123', ['found_in_breach']],
      ['qwerty7', ['too_short']],
    ];
    const sent = app.codeMailer.sent.length;
    for (const [password, reasons] of cases) {
      const res = await check(cookie, password);
      expect(res.status, password).toBe(422);
      const p = await problem(res);
      expect(p.code).toBe('PASSWORD_TOO_WEAK');
      expect(p.reasons).toEqual(reasons);
      expect(contractErrors('Problem', p)).toEqual([]);
      expect(JSON.stringify(p)).not.toContain(password);
      app.clock.seconds(13); // stays under the per-session limit (5 per minute)
    }
    // Leaked and too short at once: both reasons.
    pwnedPasswords.leaked.push('abc12');
    expect((await problem(await check(cookie, 'abc12'))).reasons).toEqual(['too_short', 'found_in_breach']);
    pwnedPasswords.leaked.pop();
    expect(app.codeMailer.sent.length).toBe(sent);
    expect(await failures()).toBe(0);
    expect(await app.db.query(`select 1 from ops.auth_challenge where purpose = 'password_change'`)).toEqual(
      [],
    );

    for (const ok of ['eightch8', 'y'.repeat(64), 'كلمة سر عربية', 'ابتثجحخد']) {
      const res = await check(cookie, ok);
      expect(res.status, ok).toBe(200);
      app.clock.seconds(61);
    }
  });

  it('US-099 TC-343 Q-17 the leaked-password list unreachable: accepted with a warning and a log line without the password', async () => {
    const cookie = await signInWith();
    pwnedPasswords.down = true;
    const started = await startChange(cookie);
    expect(started.warnings).toEqual(['leaked_password_check_unavailable']);
    // Only the 5-character prefix of the SHA-1 left the server (k-anonymity).
    expect(pwnedPasswords.requests.every((p) => /^[0-9A-F]{5}$/.test(p))).toBe(true);
  });

  it('US-099 TC-343 Arabic letters count once each after NFC: 8 Arabic letters are 8 characters', async () => {
    const cookie = await signInWith();
    expect((await check(cookie, 'سبعةحرف')).status).toBe(422); // 7 letters
    expect((await check(cookie, 'ثمانيةح')).status).toBe(422);
    expect((await check(cookie, 'ثمانيةحر')).status).toBe(200); // 8 letters
  });
});

describe('TC-344 wrong current password or code (RULE-092, RULE-066; EC-122)', () => {
  it('US-099 TC-344 a wrong current password is refused, counted, and no code is sent; a wrong code is refused and counted; 5 failures lock', async () => {
    const cookie = await signInWith();
    const sent = app.codeMailer.sent.length;
    const wrong = await check(cookie, NEW_PASSWORD, 'not my password');
    expect(wrong.status).toBe(401);
    expect((await problem(wrong)).code).toBe('INVALID_CREDENTIALS');
    expect(app.codeMailer.sent.length).toBe(sent);
    expect(await failures()).toBe(1);

    const started = await startChange(cookie);
    for (let i = 0; i < 3; i += 1) {
      const res = await confirm(cookie, started.changeToken, '000000');
      expect(res.status).toBe(401);
      expect((await problem(res)).code).toBe('MFA_CODE_INVALID');
    }
    expect(await failures()).toBe(4);
    app.clock.seconds(61); // the per-session limit of API-122 / API-124 (5 per minute) is not what is tested here
    expect((await check(cookie, NEW_PASSWORD, 'still not it')).status).toBe(401);
    // Fifth failure: locked; nothing more is checked or sent.
    const locked = await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'));
    expect(locked.status).toBe(423);
    expect((await check(cookie)).status).toBe(423);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
    expect(await eventCount('lockout')).toBeGreaterThan(0);
  });
});

describe('TC-345 provider and database steps (EC-124, EC-125)', () => {
  it('US-099 TC-345 two confirmations at once: exactly one succeeds', async () => {
    const cookie = await signInWith();
    const started = await startChange(cookie);
    const code = app.codeMailer.last('change_password');
    const updatesBefore = app.provider.calls.filter((c) => c === 'setPasswordAsAdmin').length;
    const results = await Promise.all([
      confirm(cookie, started.changeToken, code),
      confirm(cookie, started.changeToken, code),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.every((s) => s === 200 || s === 401 || s === 409)).toBe(true);
    expect(await eventCount('password_changed')).toBe(1);
    expect(app.provider.calls.filter((c) => c === 'setPasswordAsAdmin').length - updatesBefore).toBe(1);
  });

  it('US-099 TC-345 the provider accepted the password but the session step failed: the retried job ends every session within a minute, once', async () => {
    const other = await signInWith();
    const cookie = await signInWith();
    const started = await startChange(cookie);
    const spy = vi
      .spyOn(app.container.auth, 'finishPasswordChange')
      .mockRejectedValueOnce(new Error('database unavailable'));
    const res = await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'));
    expect(res.status).toBe(200); // the password did change; the owner signs in again
    spy.mockRestore();
    expect(app.provider.passwordOf(app.owner.userId)).toBe(NEW_PASSWORD);
    expect(await meStatus(other)).toBe(200); // not yet
    const [job] = await app.db.query<{ run_at: Date }>(
      `select run_at from ops.job where kind = 'auth.revoke_sessions' and status = 'queued'`,
    );
    expect(job).toBeDefined();
    app.clock.seconds(31);
    await app.tick();
    expect(await meStatus(other)).toBe(401);
    expect(await liveSessions()).toBe(0);
    expect(await eventCount('password_changed')).toBe(1);
    expect(await alertCount('passwordChanged')).toBe(1);
    // A repeat of the job finds the step done (exactly once).
    const [{ id: challengeId }] = (await app.db.query<{ id: string }>(
      `select id from ops.auth_challenge where purpose = 'password_change' order by created_at desc limit 1`,
    )) as [{ id: string }];
    expect(
      await app.container.auth.finishPasswordChange(
        { challengeId, accountId: app.owner.accountId, userId: app.owner.userId, kind: 'password_changed' },
        null,
      ),
    ).toBe(false);
  });

  it('US-099 TC-345 the provider refuses the new password (its own policy): 422, nothing changes, the job is cancelled', async () => {
    const cookie = await signInWith();
    const started = await startChange(cookie);
    app.provider.refusePasswords = { ok: false, reasons: ['found_in_breach'] };
    const res = await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'));
    expect(res.status).toBe(422);
    expect((await problem(res)).reasons).toEqual(['found_in_breach']);
    expect(await meStatus(cookie)).toBe(200);
    expect(await eventCount('password_changed')).toBe(0);
    expect(
      await app.db.query(`select 1 from ops.job where kind = 'auth.revoke_sessions' and status = 'queued'`),
    ).toEqual([]);
  });
});

describe('TC-346 alert texts (RULE-092, RULE-095, RULE-066, RULE-042; SEC-022, Q-20)', () => {
  it('US-099 TC-346 lockout and Telegram linked point to Settings → Security → Change password; changed and reset texts; no switch alert; no code in any alert', () => {
    for (const locale of ['en', 'ar'] as const) {
      const t = messagesFor(locale).notificationTemplates as Record<string, { title: string; body: string }>;
      const change = locale === 'en' ? 'Settings → Security → Change password' : 'الإعدادات';
      expect(t.lockout!.body).toContain(change);
      expect(t.telegramLinked!.body).toContain(change);
      expect(t.passwordChanged!.title).toBeTruthy();
      expect(t.passwordReset!.title).toBeTruthy();
      for (const [key, value] of Object.entries(t)) {
        expect(key).not.toMatch(
          /^(authenticatorOn|authenticatorOff|secondFactorOn|secondFactorOff|mfaEnabled)$/,
        );
        expect(`${value.title} ${value.body}`).not.toMatch(/\{code\}|\{password\}/);
      }
    }
    const en = messagesFor('en').notificationTemplates;
    expect(en.passwordChanged.body).toBe(
      'Your password was changed and every session was signed out. If this was not you, someone has your password and access to your e-mail or authenticator app: reset your password with "Forgot password" and secure your mailbox.',
    );
    expect(en.passwordReset.body).toBe(
      'Your password was reset with a code sent to this address, and every session was signed out. If this was not you, someone can read your e-mail: secure your mailbox, then reset your password again.',
    );
    expect(en.lockout.body).toContain('Someone may be guessing your password');
  });
});

describe('TC-347 password changed outside the app (EC-126; DEV-160, SEC-028)', () => {
  it('US-099 TC-347 DEV-160 the provider notice caused by the app own change raises no "changed outside" alert; one caused by someone else does', async () => {
    const cookie = await signInWith();
    const started = await startChange(cookie);
    expect((await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'))).status).toBe(
      200,
    );
    const outside = await alertCount('passwordChangedOutside');
    expect((await hook('password_changed_notification')).status).toBe(200);
    expect(await alertCount('passwordChangedOutside')).toBe(outside);
    app.clock.minutes(11);
    expect((await hook('password_changed_notification')).status).toBe(200);
    expect(await alertCount('passwordChangedOutside')).toBe(outside + 1);
  });

  it('US-096 TC-347 SEC-028 a factor enrolled while the app own set-up is open raises no alert (the switch stays silent, Q-12)', async () => {
    const cookie = await signInWith();
    const { POST: enable } = await import('@/app/api/v1/auth/mfa/enable/route');
    expect((await post(enable, '/auth/mfa/enable', undefined, cookie)).status).toBe(200);
    const before = await alertCount('authenticatorAddedOutside');
    expect((await hook('mfa_factor_enrolled_notification')).status).toBe(200);
    expect(await alertCount('authenticatorAddedOutside')).toBe(before);
  });

  it('US-099 TC-347 runbook C-14: ending every app session by hand (the statement of the runbook) signs everyone out', async () => {
    const cookie = await signInWith();
    // docs/05-development/runbook-c14-account-recovery.md step 4 (same statement, with the owner's id).
    await app.db.query(
      `update ops.user_session set revoked_at = now() where user_id = $1 and revoked_at is null`,
      [app.owner.userId],
    );
    expect(await meStatus(cookie)).toBe(401);
  });
});

describe('TC-359 change left or altered after the checks (EC-141, EC-142, EC-152)', () => {
  it('US-099 TC-359 the attempt closes 10 minutes after the last code; nothing changes', async () => {
    const cookie = await signInWith();
    const started = await startChange(cookie);
    const code = app.codeMailer.last('change_password');
    app.clock.minutes(10);
    app.clock.seconds(1);
    expect((await confirm(cookie, started.changeToken, code)).status).toBe(409);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
  });

  it('US-099 TC-359 a different new password with the code: refused, start again, not counted', async () => {
    const cookie = await signInWith();
    const started = await startChange(cookie);
    const res = await confirm(
      cookie,
      started.changeToken,
      app.codeMailer.last('change_password'),
      'email',
      OTHER_PASSWORD,
    );
    expect(res.status).toBe(409);
    expect(await failures()).toBe(0);
    // The attempt is closed: even the right password is refused now.
    expect((await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'))).status).toBe(
      409,
    );
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
  });

  it('US-099 TC-359 the code e-mail cannot be sent: 503 EMAIL_CODE_NOT_SENT, the attempt is closed, nothing changes', async () => {
    const cookie = await signInWith();
    app.codeMailer.failNext = true;
    const res = await check(cookie);
    expect(res.status).toBe(503);
    expect((await problem(res)).code).toBe('EMAIL_CODE_NOT_SENT');
    expect(
      await app.db.query(
        `select 1 from ops.auth_challenge where purpose = 'password_change' and used_at is null`,
      ),
    ).toEqual([]);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
  });
});

// --- Forced change (RULE-096) ------------------------------------------------------------------------------

describe('TC-358 a password shorter than 8 forces a change (RULE-096; EC-140)', () => {
  it('US-099 TC-358 the session is marked; every request except API-008, API-006, API-121 change_password, API-122 and API-124 answers 403; after the change the next sign-in is not marked', async () => {
    const short = 'abc12x';
    app.provider.setPassword(app.owner.userId, short);
    const cookie = await signInWith(short);
    const profile = await get(me, '/me', cookie);
    expect(profile.status).toBe(200);
    const body = (await profile.json()) as Json;
    expect(body.passwordChangeRequired).toBe(true);
    expect(contractErrors('Me', body)).toEqual([]);

    for (const res of [
      await get(settings, '/settings', cookie),
      await get(notifications, '/notifications', cookie),
      await get(activityLog, '/activity-log', cookie),
      await call(patchMe, apiRequest('PATCH', '/me', { cookie, body: { displayName: 'X' } })),
      await post(emailCode, '/auth/email-code', { purpose: 'reauthenticate' }, cookie),
    ]) {
      expect(res.status).toBe(403);
      const p = await problem(res);
      expect(p.code).toBe('PASSWORD_CHANGE_REQUIRED');
      expect(contractErrors('Problem', p)).toEqual([]);
    }

    const res = await post(
      changePassword,
      '/auth/password',
      { currentPassword: short, newPassword: NEW_PASSWORD },
      cookie,
    );
    expect(res.status).toBe(200);
    const started = (await res.json()) as { changeToken: string };
    app.clock.seconds(61);
    expect(
      (
        await post(
          emailCode,
          '/auth/email-code',
          { purpose: 'change_password', changeToken: started.changeToken },
          cookie,
        )
      ).status,
    ).toBe(200);
    expect((await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'))).status).toBe(
      200,
    );
    expect(await meStatus(cookie)).toBe(401);

    const fresh = await signInWith(NEW_PASSWORD);
    expect(((await (await get(me, '/me', fresh)).json()) as Json).passwordChangeRequired).toBe(false);
    expect((await get(settings, '/settings', fresh)).status).toBe(200);
    expect((await post(signOut, '/auth/sign-out', undefined, fresh)).status).toBe(204);

    // The length and the password are stored nowhere.
    const columns = await app.db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where column_name like '%length%' and table_schema in ('ops','public')`,
    );
    expect(columns).toEqual([]);
    const dump =
      JSON.stringify(await app.db.query(`select * from ops.user_session`)) +
      JSON.stringify(await app.db.query(`select * from ops.auth_challenge`)) +
      JSON.stringify(await app.db.query(`select * from public.activity_log`));
    expect(dump).not.toContain(short);
    expect(dump).not.toContain(NEW_PASSWORD);
  });

  it('US-099 TC-358 sign-out is allowed while the change is forced; an 8-character Arabic password is not marked', async () => {
    const short = 'qq7';
    app.provider.setPassword(app.owner.userId, short);
    const cookie = await signInWith(short);
    expect((await post(signOut, '/auth/sign-out', undefined, cookie)).status).toBe(204);
    app.provider.setPassword(app.owner.userId, 'ثمانيةحر');
    const arabic = await signInWith('ثمانيةحر');
    expect(((await (await get(me, '/me', arabic)).json()) as Json).passwordChangeRequired).toBe(false);
  });
});

// --- Forgot password ---------------------------------------------------------------------------------------

describe('TC-352 forgot password, app off (API-125, API-126, API-128; RULE-095)', () => {
  it('US-100 TC-352 identical answer, reset code e-mailed, new password, every session ends, sign in with the new password; alert and activity', async () => {
    const cookie = await signInWith();
    const res = await askReset(' Owner@Example.TEST ');
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(contractErrors('PasswordResetAccepted', body)).toEqual([]);
    expect(body).toEqual({ message: messagesFor('en').forgotPassword.sent, codeExpiresInSeconds: 600 });
    await app.settle();
    const mail = app.codeMailer.sent.at(-1)!;
    expect(mail.purpose).toBe('password_reset');

    const verified = await post(verifyReset, '/auth/password-reset/verify', {
      email: OWNER_EMAIL,
      code: mail.code,
    });
    expect(verified.status).toBe(200);
    const token = (await verified.json()) as { resetToken: string; appCodeRequired: boolean };
    expect(token.appCodeRequired).toBe(false);

    const done = await complete(token.resetToken);
    expect(done.status).toBe(200);
    const doneBody = await done.json();
    expect(doneBody).toEqual({ signedOut: true });
    expect(contractErrors('PasswordResetDone', doneBody)).toEqual([]);
    expect(app.provider.calls).toContain('setPasswordAsAdmin');
    expect(await meStatus(cookie)).toBe(401);
    expect(await canSignIn(OWNER_PASSWORD)).toBe(401);
    await signInWith(NEW_PASSWORD);
    expect(await eventCount('password_reset')).toBe(1);
    expect(await alertCount('passwordReset')).toBe(1);
    // The token works once.
    expect((await complete(token.resetToken, OTHER_PASSWORD)).status).toBe(401);
  });
});

describe('TC-353 forgot password with the app on (RULE-095, RULE-091; EC-136)', () => {
  it('US-100 TC-353 the app code is required after the e-mailed code; wrong app code refused and counted; right one completes', async () => {
    await appOn();
    const { resetToken: token, appCodeRequired } = await resetToken();
    expect(appCodeRequired).toBe(true);
    const without = await complete(token);
    expect(without.status).toBe(401);
    expect((await problem(without)).code).toBe('MFA_CODE_INVALID');
    const right = appCode();
    const wrong = await post(resetAppCode, '/auth/password-reset/app-code', {
      resetToken: token,
      code: right === '000000' ? '111111' : '000000',
    });
    expect(wrong.status).toBe(401);
    expect(await failures()).toBe(1);
    const mintsBefore = app.provider.mints;
    const ok = await post(resetAppCode, '/auth/password-reset/app-code', { resetToken: token, code: right });
    expect(ok.status).toBe(204);
    expect(app.provider.mints).toBe(mintsBefore + 1);
    expect((await complete(token)).status).toBe(200);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(NEW_PASSWORD);
  });

  it('US-100 TC-353 app off: the app-code step answers 409', async () => {
    const { resetToken: token } = await resetToken();
    expect(
      (await post(resetAppCode, '/auth/password-reset/app-code', { resetToken: token, code: '123456' }))
        .status,
    ).toBe(409);
  });
});

describe('TC-354 no account enumeration (RULE-095; EC-133)', () => {
  it('US-100 TC-354 owner address, unknown address, upper case with spaces and a locked account: same status, body and headers; similar timing', async () => {
    const strip = (r: Response, text: string) => ({
      status: r.status,
      body: text,
      headers: [...r.headers.entries()].filter(([k]) => k !== 'x-request-id').sort(),
    });
    const owner = await askReset(OWNER_EMAIL);
    const shapes = [strip(owner, await owner.text())];
    for (const email of ['nobody@example.test', '  OWNER@EXAMPLE.TEST  ']) {
      const r = await askReset(email);
      shapes.push(strip(r, await r.text()));
    }
    for (const s of shapes) expect(s).toEqual(shapes[0]);

    // Timing over 20 requests each (the work runs after the answer).
    const median = async (email: string) => {
      const times: number[] = [];
      for (let i = 0; i < 20; i += 1) {
        const t0 = performance.now();
        await askReset(email, `203.0.113.${i + 1}`);
        times.push(performance.now() - t0);
        await app.settle();
      }
      times.sort((a, b) => a - b);
      return times[10]!;
    };
    const known = await median(OWNER_EMAIL);
    const unknown = await median('nobody@example.test');
    expect(Math.abs(known - unknown)).toBeLessThan(100);

    // A wrong code for an unknown address and for the owner's address: the same error.
    const a = await post(verifyReset, '/auth/password-reset/verify', {
      email: 'nobody@example.test',
      code: '000000',
    });
    const b = await post(verifyReset, '/auth/password-reset/verify', { email: OWNER_EMAIL, code: '000000' });
    const pa = await problem(a);
    const pb = await problem(b);
    expect([a.status, pa.code, pa.title]).toEqual([b.status, pb.code, pb.title]);
  });

  it('US-100 TC-354 a locked account gets the same answer, no e-mail, and its codes are refused (never 423)', async () => {
    expect((await askReset()).status).toBe(202);
    await app.settle();
    const code = app.codeMailer.last('password_reset');
    // Lock the account with five wrong sign-in passwords.
    for (let i = 0; i < 5; i += 1) await canSignIn('wrong password');
    const sent = app.codeMailer.sent.length;
    app.clock.seconds(61);
    const res = await askReset();
    expect(res.status).toBe(202);
    await app.settle();
    expect(app.codeMailer.sent.length).toBe(sent);
    const v = await post(verifyReset, '/auth/password-reset/verify', { email: OWNER_EMAIL, code });
    expect(v.status).toBe(401);
    expect((await problem(v)).code).toBe('MFA_CODE_INVALID');
  });
});

describe('TC-355 reset limits (RULE-095, RULE-090, RULE-066; EC-134, EC-135, EC-152)', () => {
  it('US-100 TC-355 a second request within 60 s and the 6th within 60 minutes send nothing; the answer stays the same', async () => {
    for (let i = 0; i < 7; i += 1) {
      expect((await askReset(OWNER_EMAIL, `192.0.2.${i + 1}`)).status).toBe(202);
      await app.settle();
      app.clock.seconds(i === 0 ? 30 : 61); // 2nd request 30 s after the 1st
    }
    // Sent: 1st, then 3rd..6th (61 s apart) = 5 in the hour; the 2nd (30 s) and the 7th (6th in the hour) refused.
    expect(app.codeMailer.sent.filter((m) => m.purpose === 'password_reset')).toHaveLength(5);
  });

  it('US-100 TC-355 the per-IP limit answers 429 for any address', async () => {
    for (let i = 0; i < 10; i += 1)
      expect((await askReset(`a${i}@example.test`, '192.0.2.200')).status).toBe(202);
    expect((await askReset(OWNER_EMAIL, '192.0.2.200')).status).toBe(429);
    expect((await askReset('x@example.test', '192.0.2.200')).status).toBe(429);
  });

  it('US-100 TC-355 five wrong reset codes end the code and lock sign-in; the mail service down gives the same answer', async () => {
    expect((await askReset()).status).toBe(202);
    await app.settle();
    const code = app.codeMailer.last('password_reset');
    for (let i = 0; i < 5; i += 1) {
      const wrong = code === '000000' ? '111111' : '000000';
      expect(
        (await post(verifyReset, '/auth/password-reset/verify', { email: OWNER_EMAIL, code: wrong })).status,
      ).toBe(401);
    }
    expect(await canSignIn(OWNER_PASSWORD)).toBe(423);
    expect(
      (await post(verifyReset, '/auth/password-reset/verify', { email: OWNER_EMAIL, code })).status,
    ).toBe(401);

    await app.db.query(`delete from ops.auth_lockout`);
    await app.db.query(`delete from ops.login_attempt`);
    app.clock.minutes(2);
    app.codeMailer.down = true;
    const res = await askReset();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({
      message: messagesFor('en').forgotPassword.sent,
      codeExpiresInSeconds: 600,
    });
    await app.settle();
  });
});

describe('TC-356 reset timing (RULE-095; EC-137)', () => {
  it('US-100 TC-356 a reset code at 10 minutes is refused', async () => {
    expect((await askReset()).status).toBe(202);
    await app.settle();
    app.clock.minutes(10);
    const res = await post(verifyReset, '/auth/password-reset/verify', {
      email: OWNER_EMAIL,
      code: app.codeMailer.last('password_reset'),
    });
    expect(res.status).toBe(401);
  });

  it('US-100 TC-356 the new password more than 10 minutes after the code: start again', async () => {
    const { resetToken: token } = await resetToken();
    app.clock.minutes(10);
    app.clock.seconds(1);
    expect((await complete(token)).status).toBe(401);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
  });

  it('US-100 TC-356 a newer reset ends the older reset token', async () => {
    const { resetToken: first } = await resetToken();
    app.clock.seconds(61);
    expect((await askReset()).status).toBe(202);
    await app.settle();
    expect((await complete(first)).status).toBe(401);
  });
});

describe('TC-357 reset policy and effects (RULE-095, RULE-092; EC-138, EC-139)', () => {
  it('US-100 TC-357 7 and 65 characters, leaked and the current password: refused with the reason, not counted; the reset stays usable', async () => {
    const { resetToken: token } = await resetToken();
    for (const [password, reason] of [
      ['seven77', 'too_short'],
      ['z'.repeat(65), 'too_long'],
      ['password123', 'found_in_breach'],
      [OWNER_PASSWORD, 'same_as_current'],
    ] as const) {
      const res = await complete(token, password);
      expect(res.status, password).toBe(422);
      expect((await problem(res)).reasons).toEqual([reason]);
    }
    expect(await failures()).toBe(0);
    expect((await complete(token)).status).toBe(200);
  });

  it('US-100 TC-357 success ends every session, removes re-authentication grants and closes an open change-password attempt', async () => {
    const cookie = await signInWith();
    const started = await startChange(cookie);
    const changeCode = app.codeMailer.last('change_password');
    app.clock.seconds(61);
    const { resetToken: token } = await resetToken();
    expect((await complete(token)).status).toBe(200);
    expect(await liveSessions()).toBe(0);
    expect(await app.db.query(`select 1 from ops.reauth_grant`)).toEqual([]);
    expect(await app.db.query(`select 1 from ops.auth_challenge where used_at is null`)).toEqual([]);
    expect(started.changeToken).toBeTruthy();
    expect(changeCode).toMatch(/^[0-9]{6}$/);
  });
});

// --- CR-017 B3 phase 07 security review (docs/07-security/security-review.md §10) -------------------------------

/**
 * Holds every read of the RULE-066 lockout row until `total` requests have read it, then lets them go on in arrival
 * order: the worst interleaving of a real database, where parallel requests all pass the lockout check before any
 * failure is written.
 */
async function withLockoutReadsHeld<T>(total: number, run: () => Promise<T>): Promise<T> {
  const original = app.db.query.bind(app.db);
  const waiting: (() => void)[] = [];
  const releaseAll = () => {
    const queue = waiting.splice(0);
    const next = () => {
      const go = queue.shift();
      if (!go) return;
      go();
      setTimeout(next, 25);
    };
    next();
  };
  const timeout = setTimeout(releaseAll, 3000);
  app.db.query = (async (text: string, params?: readonly unknown[]) => {
    const rows = await original(text, params);
    if (/select locked_until from ops\.auth_lockout/.test(text)) {
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
        if (waiting.length >= total) releaseAll();
      });
    }
    return rows;
  }) as typeof app.db.query;
  try {
    return await run();
  } finally {
    clearTimeout(timeout);
    app.db.query = original;
  }
}

describe('CR-017 B3 security review: SEC-031..SEC-034', () => {
  it('SEC-031 app on and "E-mail me a code": the password really changes (admin update; PUT /user would need AAL2), every session ends, one alert', async () => {
    await appOn();
    const other = await signInWith();
    const cookie = await signInWith();
    const started = await startChange(cookie);
    const sent = await post(
      emailCode,
      '/auth/email-code',
      { purpose: 'change_password', changeToken: started.changeToken },
      cookie,
    );
    expect(sent.status).toBe(200);
    const res = await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'));
    expect(res.status).toBe(200);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(NEW_PASSWORD);
    expect(await meStatus(other)).toBe(401);
    expect(await liveSessions()).toBe(0);
    expect(await alertCount('passwordChanged')).toBe(1);
    // With the app on the provider session of the check is kept for "Use my app" only and is signed out at the end.
    expect(app.provider.liveTokens()).toBe(0);
  });

  it('SEC-031 a definite provider refusal (not a policy reason) is "not changed": 503 start again, no session ends, no alert, the job is cancelled', async () => {
    const other = await signInWith();
    const cookie = await signInWith();
    const started = await startChange(cookie);
    app.provider.refusePasswords = { ok: false, reasons: [] };
    const res = await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'));
    expect(res.status).toBe(503);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
    expect(await meStatus(cookie)).toBe(200);
    expect(await meStatus(other)).toBe(200);
    expect(await eventCount('password_changed')).toBe(0);
    expect(await alertCount('passwordChanged')).toBe(0);
    expect(
      await app.db.query(`select 1 from ops.job where kind = 'auth.revoke_sessions' and status = 'queued'`),
    ).toEqual([]);
    app.clock.seconds(31);
    await app.tick();
    expect(await meStatus(other)).toBe(200);
    // DEV-160: the app did not set the password, so a provider notice now is "changed outside the app".
    expect((await hook('password_changed_notification')).status).toBe(200);
    expect(await alertCount('passwordChangedOutside')).toBe(1);
  });

  it('DEV-170 no answer from the provider counts as a refusal (owner decision 2026-12-16): 503 try again, no session ends, no alert, the job is cancelled', async () => {
    const other = await signInWith();
    const cookie = await signInWith();
    const started = await startChange(cookie);
    app.provider.failNext = 'password';
    const res = await confirm(cookie, started.changeToken, app.codeMailer.last('change_password'));
    expect(res.status).toBe(503);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
    expect(await meStatus(cookie)).toBe(200);
    expect(await meStatus(other)).toBe(200);
    expect(await eventCount('password_changed')).toBe(0);
    expect(await alertCount('passwordChanged')).toBe(0);
    expect(
      await app.db.query(`select 1 from ops.job where kind = 'auth.revoke_sessions' and status = 'queued'`),
    ).toEqual([]);
    app.clock.seconds(31);
    await app.tick();
    expect(await meStatus(other)).toBe(200);
    expect(await alertCount('passwordChanged')).toBe(0);
  });

  it('SEC-031 TD-070 app off: the provider session of the check is signed out at once and nothing of it is stored', async () => {
    const cookie = await signInWith();
    await startChange(cookie);
    expect(app.provider.liveTokens()).toBe(0);
  });

  it('SEC-032 a new password over 72 bytes (37 Arabic letters) is too_long at the check step; no code is sent', async () => {
    const cookie = await signInWith();
    const before = app.codeMailer.sent.length;
    const res = await check(cookie, 'ب'.repeat(37));
    expect(res.status).toBe(422);
    expect((await problem(res)).reasons).toEqual(['too_long']);
    expect(app.codeMailer.sent.length).toBe(before);
    expect((await startChange(cookie, 'ب'.repeat(36))).changeToken).toBeTruthy();
  });

  it('SEC-033 parallel app codes at the reset (API-127): at most 5 are compared per reset, even when all pass the lockout check together', async () => {
    await appOn();
    const { resetToken: token } = await resetToken();
    const right = appCode();
    const wrong = right === '000000' ? '111111' : '000000';
    const verifiesBefore = app.provider.calls.filter((c) => c === 'verifyTotp').length;
    const total = 12;
    const codes = [...Array.from({ length: total - 1 }, () => wrong), right];
    const results = await withLockoutReadsHeld(total, () =>
      Promise.all(
        codes.map((code, i) =>
          post(
            resetAppCode,
            '/auth/password-reset/app-code',
            { resetToken: token, code },
            undefined,
            `198.51.100.${i + 10}`,
          ),
        ),
      ),
    );
    expect(results.map((r) => r.status)).not.toContain(204);
    expect(app.provider.calls.filter((c) => c === 'verifyTotp').length - verifiesBefore).toBeLessThanOrEqual(
      5,
    );
    expect((await complete(token)).status).toBe(401);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
  });

  it('SEC-033 SEC-030 parallel app codes at sign-in (API-003): at most 5 per sign-in attempt; nothing signs in', async () => {
    await appOn();
    const res = await post(signIn, '/auth/sign-in', { email: OWNER_EMAIL, password: OWNER_PASSWORD });
    const { challengeToken } = (await res.json()) as { challengeToken: string };
    const right = appCode();
    const wrong = right === '000000' ? '111111' : '000000';
    const verifiesBefore = app.provider.calls.filter((c) => c === 'verifyTotp').length;
    const total = 12;
    const codes = [...Array.from({ length: total - 1 }, () => wrong), right];
    const results = await withLockoutReadsHeld(total, () =>
      Promise.all(
        codes.map((code, i) =>
          post(
            verify,
            '/auth/mfa/verify',
            { challengeToken, method: 'totp', code },
            undefined,
            `198.51.100.${i + 40}`,
          ),
        ),
      ),
    );
    expect(results.map((r) => r.status)).not.toContain(200);
    expect(app.provider.calls.filter((c) => c === 'verifyTotp').length - verifiesBefore).toBeLessThanOrEqual(
      5,
    );
    expect(await liveSessions()).toBe(0);
  });

  it('SEC-034 wrong reset codes lock an unknown address exactly like the owner address, so the sign-in answer (423) never tells which one exists', async () => {
    const lockStatus = async (email: string) => {
      expect((await askReset(email)).status).toBe(202);
      await app.settle();
      for (let i = 0; i < 5; i += 1) {
        const r = await post(
          verifyReset,
          '/auth/password-reset/verify',
          { email, code: '000000' },
          undefined,
          `192.0.2.${i + 10}`,
        );
        expect(r.status).toBe(401);
      }
      const signInRes = await post(signIn, '/auth/sign-in', { email, password: 'any old guess' });
      return [signInRes.status, (await problem(signInRes)).code];
    };
    const owner = await lockStatus(OWNER_EMAIL);
    const unknown = await lockStatus('nobody@example.test');
    expect(owner).toEqual([423, 'AUTH_LOCKED']);
    expect(unknown).toEqual(owner);
  });
});
