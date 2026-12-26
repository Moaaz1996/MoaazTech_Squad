import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as disable } from '@/app/api/v1/auth/mfa/disable/route';
import { POST as signInEmailCode } from '@/app/api/v1/auth/mfa/email-code/route';
import { POST as enable } from '@/app/api/v1/auth/mfa/enable/route';
import { POST as confirmEnable } from '@/app/api/v1/auth/mfa/enable/confirm/route';
import { POST as verify } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as emailCode } from '@/app/api/v1/auth/email-code/route';
import { POST as reauthenticate } from '@/app/api/v1/auth/reauthenticate/route';
import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { GET as me } from '@/app/api/v1/me/route';
import { POST as deleteEverything } from '@/app/api/v1/privacy/delete-everything/route';
import { DELETE_CATEGORIES } from '@/lib/delete-categories';
import { POST as realtimeToken } from '@/app/api/v1/realtime/token/route';
import { POST as authEmailHook } from '@/app/api/v1/webhooks/auth-email/route';
import { setContainerForTests } from '@/app/_server/container';
import { renderSecurityCodeEmail } from '@/channels/email/resend';
import { svixSign } from '@/lib/crypto/request-signature';
import { messagesFor } from '@/lib/i18n/messages';

import { contractErrors } from '../support/openapi';
import { secretFromUri, totp } from '../support/totp';
import {
  apiRequest,
  call,
  cookieFrom,
  createTestApp,
  ensureAuthenticatorOn,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  reauth,
  signInOwner,
  signInOwnerByEmail,
  type TestApp,
} from './support/app';

/**
 * CR-017 slices B1 and B2 (sign-in security): US-001, US-002, US-096, US-098, UC-025, FR-112, FR-114, RULE-089
 * (password AND a code, always), RULE-090 (e-mailed codes), RULE-091 (authenticator switch), RULE-066 (lockout),
 * EC-103..EC-106, EC-110..EC-119, EC-129, EC-131, EC-143..EC-145, API-002, API-003, API-007, API-008, API-117..
 * API-121, API-123. TC-324..TC-334, TC-336 (server half), TC-337 (application half), TC-338..TC-341, TC-360 and the
 * TC-001 / TC-211 / TC-317 re-runs. The code-secrecy scan (TC-351) is in tests/integration/code-secrecy.test.ts and
 * the migration (TC-335) in tests/integration/sign-in-security-migration.test.ts.
 */

const SECRET = 'test-only-jwt-secret-0123456789abcdef0123';
const HOOK_KEY = Buffer.alloc(32, 9).toString('base64');
const HOOK_SECRET = `v1,whsec_${HOOK_KEY}`;
let app: TestApp;

beforeAll(async () => {
  app = await createTestApp({ SUPABASE_JWT_SECRET: SECRET, SUPABASE_AUTH_HOOK_SECRET: HOOK_SECRET });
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
  app.codeMailer.sent.length = 0;
  app.codeMailer.down = false;
  app.codeMailer.failNext = false;
  app.provider.failNext = null;
  app.email.reset();
  app.clock.minutes(1); // activity entries of different tests never share a timestamp
});

// --- helpers -----------------------------------------------------------------------------------------------

type Json = Record<string, unknown>;

async function appOff(): Promise<void> {
  await app.db.query(`update identity.login set totp_enabled = false where user_id = $1`, [app.owner.userId]);
  app.provider.users.get(app.owner.userId)!.factors = [];
}

async function appOn(): Promise<void> {
  app.provider.users.get(app.owner.userId)!.factors = [];
  await ensureAuthenticatorOn(app);
}

async function setting(): Promise<boolean> {
  const [row] = await app.db.query<{ totp_enabled: boolean }>(
    `select totp_enabled from identity.login where user_id = $1`,
    [app.owner.userId],
  );
  return row!.totp_enabled;
}

function appCode(): string {
  return totp(app.provider.secretOf(app.owner.userId), app.clock.now());
}

function startSignIn(password = OWNER_PASSWORD, ip?: string) {
  return call(
    signIn,
    apiRequest('POST', '/auth/sign-in', { body: { email: OWNER_EMAIL, password }, csrf: false, ip }),
  );
}

async function challenge(ip?: string): Promise<Json & { challengeToken: string }> {
  const res = await startSignIn(OWNER_PASSWORD, ip);
  expect(res.status).toBe(200);
  expect(res.headers.get('set-cookie')).toBeNull();
  return (await res.json()) as Json & { challengeToken: string };
}

function verifyWith(challengeToken: string, method: string, code: string, ip?: string) {
  return call(
    verify,
    apiRequest('POST', '/auth/mfa/verify', { body: { challengeToken, method, code }, csrf: false, ip }),
  );
}

function sendSignInCode(challengeToken: string, ip?: string) {
  return call(
    signInEmailCode,
    apiRequest('POST', '/auth/mfa/email-code', { body: { challengeToken }, csrf: false, ip }),
  );
}

function sendReauthCode(cookie: string) {
  return call(
    emailCode,
    apiRequest('POST', '/auth/email-code', { cookie, body: { purpose: 'reauthenticate' } }),
  );
}

function reauthWith(cookie: string, body: unknown) {
  return call(reauthenticate, apiRequest('POST', '/auth/reauthenticate', { cookie, body }));
}

function post(handler: Parameters<typeof call>[0], path: string, cookie: string | undefined, body?: unknown) {
  return call(handler, apiRequest('POST', path, { cookie, body }));
}

async function problem(
  res: Response,
): Promise<{ code: string; rule?: string; errors?: { field: string }[] }> {
  return (await res.json()) as { code: string; rule?: string; errors?: { field: string }[] };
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

async function lastMetadata(event: string): Promise<Json | undefined> {
  const [row] = await app.db.query<{ metadata: Json }>(
    `select metadata from public.activity_log where account_id = $1 and event = $2
     order by created_at desc, id desc limit 1`,
    [app.owner.accountId, event],
  );
  return row?.metadata;
}

async function failures(): Promise<number> {
  return (await app.db.query(`select 1 from ops.login_attempt where not succeeded`)).length;
}

async function alertCount(template: string): Promise<number> {
  const title = (messagesFor('en').notificationTemplates as Record<string, { title: string }>)[template]!
    .title;
  return (
    await app.db.query(`select 1 from public.notification where account_id = $1 and title = $2`, [
      app.owner.accountId,
      title,
    ])
  ).length;
}

async function notificationCount(): Promise<number> {
  return (
    await app.db.query(`select 1 from public.notification where account_id = $1`, [app.owner.accountId])
  ).length;
}

function verifiedFactors(): number {
  return app.provider.factorsOf(app.owner.userId).filter((f) => f.status === 'verified').length;
}

async function meStatus(cookie: string): Promise<number> {
  return (await call(me, apiRequest('GET', '/me', { cookie }))).status;
}

async function startEnable(cookie: string) {
  const res = await post(enable, '/auth/mfa/enable', cookie);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { challengeToken: string; factorId: string; otpauthUri: string };
  expect(contractErrors('MfaEnableStart', body)).toEqual([]);
  return body;
}

function confirm(cookie: string, started: { challengeToken: string; factorId: string }, code: string) {
  return post(confirmEnable, '/auth/mfa/enable/confirm', cookie, {
    challengeToken: started.challengeToken,
    factorId: started.factorId,
    code,
  });
}

function hook(payload: unknown, options: { secret?: string; ts?: Date; id?: string } = {}) {
  const body = JSON.stringify(payload);
  const id = options.id ?? `msg_${Math.random().toString(36).slice(2)}`;
  const ts = String(Math.floor((options.ts ?? app.clock.now()).getTime() / 1000));
  const signature = svixSign(options.secret ?? `whsec_${HOOK_KEY}`, id, ts, body);
  return call(
    authEmailHook,
    new Request('https://msq.test/api/v1/webhooks/auth-email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'webhook-id': id,
        'webhook-timestamp': ts,
        'webhook-signature': `v1,${signature}`,
      },
      body,
    }),
  );
}

function hookPayload(actionType: string, userId: string | undefined = app.owner.userId): Json {
  return {
    user: { id: userId, email: OWNER_EMAIL },
    email_data: {
      token: '305805',
      // Made-up hash built from parts so secret scanners do not flag it (tests/support/fake-keys.ts convention).
      token_hash: 'ab12'.repeat(14),
      redirect_to: 'https://msq.test',
      email_action_type: actionType,
      site_url: 'https://msq.test',
      token_new: '',
      token_hash_new: '',
    },
  };
}

// --- B1: sign-in with the e-mailed code (app off) ----------------------------------------------------------

describe('TC-324 sign-in with password + e-mailed code, app off (API-002, API-003; RULE-089, RULE-090)', () => {
  it('US-098 TC-324 the code is e-mailed at once (owner language, 10 minutes, no link, not in the subject) and signs in once', async () => {
    await appOff();
    const answer = await challenge();
    expect(contractErrors('SignInChallenge', answer)).toEqual([]);
    expect(answer).toMatchObject({
      mfaEnrollmentRequired: false,
      methods: ['email'],
      emailCodeSent: true,
      emailHint: 'o***@e***.test',
    });
    expect(answer).not.toHaveProperty('code');
    expect(new Date(answer.codeExpiresAt as string).getTime() - app.clock.now().getTime()).toBe(10 * 60_000);
    expect(new Date(answer.resendAvailableAt as string).getTime() - app.clock.now().getTime()).toBe(60_000);

    expect(app.codeMailer.sent).toHaveLength(1);
    const mail = app.codeMailer.sent[0]!;
    expect(mail).toMatchObject({
      to: OWNER_EMAIL,
      purpose: 'sign_in',
      language: 'en',
      timeZone: 'Asia/Riyadh',
    });
    expect(mail.code).toMatch(/^[0-9]{6}$/);
    const rendered = renderSecurityCodeEmail(mail);
    expect(rendered.subject).not.toContain(mail.code);
    expect(rendered.text).toContain(mail.code);
    expect(rendered.text).toContain('signing in');
    expect(rendered.text + rendered.html).not.toMatch(/https?:\/\//);
    const arabic = renderSecurityCodeEmail({ ...mail, language: 'ar' });
    expect(arabic.subject).toBe(messagesFor('ar').securityCodeEmail.subject.sign_in);
    expect(arabic.html).toContain('dir="rtl"');

    // Only a keyed hash is stored (RULE-094).
    const rows = await app.db.query<{ code_hash: string; purpose: string }>(
      `select code_hash, purpose from ops.auth_email_code where user_id = $1`,
      [app.owner.userId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.code_hash).not.toContain(mail.code);
    expect(rows[0]!.purpose).toBe('sign_in');

    const ok = await verifyWith(answer.challengeToken, 'email', mail.code);
    expect(ok.status).toBe(200);
    const cookie = cookieFrom(ok);
    expect(await meStatus(cookie)).toBe(200);
    expect(await lastMetadata('sign_in')).toEqual({ method: 'email_code' });
    // TC-327: a used code (and its attempt) cannot be used again.
    expect((await verifyWith(answer.challengeToken, 'email', mail.code)).status).toBe(401);
  });

  it('US-098 TC-336 TC-001 the browser sends Western digits; anything else is refused by the contract (no recovery codes)', async () => {
    await appOff();
    const answer = await challenge();
    for (const bad of ['١٢٣٤٥٦', '12345', '1234567', 'ABCD-2345', '12 34 56']) {
      const res = await verifyWith(answer.challengeToken, 'email', bad);
      expect(res.status).toBe(400);
      expect((await problem(res)).code).toBe('VALIDATION_FAILED');
    }
    expect(await failures()).toBe(0); // malformed input never reaches the code check
    expect((await verifyWith(answer.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(
      200,
    );
  });
});

describe('TC-325 the password alone never signs in or re-authenticates (RULE-089, NFR-004)', () => {
  it('US-001 TC-325 app off and on: API-002 gives no session; API-003 and API-007 without a code or method are refused', async () => {
    for (const on of [false, true]) {
      await (on ? appOn() : appOff());
      const answer = await challenge();
      expect(answer).not.toHaveProperty('signedIn');
      for (const body of [
        { challengeToken: answer.challengeToken },
        { challengeToken: answer.challengeToken, method: 'email' },
        { challengeToken: answer.challengeToken, code: '123456' },
        { challengeToken: answer.challengeToken, method: 'password', code: '123456' },
      ]) {
        const res = await call(verify, apiRequest('POST', '/auth/mfa/verify', { body, csrf: false }));
        expect(res.status).toBe(400);
        expect(res.headers.get('set-cookie')).toBeNull();
      }
    }
    const cookie = await signInOwner(app);
    for (const body of [
      { password: OWNER_PASSWORD },
      { password: OWNER_PASSWORD, method: 'email' },
      { password: OWNER_PASSWORD, code: '123456' },
    ]) {
      const res = await reauthWith(cookie, body);
      expect(res.status).toBe(400);
      expect((await problem(res)).code).toBe('VALIDATION_FAILED');
    }
  });

  it('US-001 TC-325 a correct password is never counted as a success: four wrong codes plus a fifth still lock', async () => {
    await appOff();
    for (let i = 0; i < 4; i += 1) {
      const answer = await challenge();
      expect((await verifyWith(answer.challengeToken, 'email', '000000')).status).toBe(401);
      app.clock.seconds(61); // the next password step may e-mail a new code
    }
    const fifth = await challenge();
    expect((await verifyWith(fifth.challengeToken, 'email', '000000')).status).toBe(401);
    expect((await startSignIn()).status).toBe(423);
  });
});

describe('TC-326 time limits (RULE-090, EC-111)', () => {
  it('US-098 TC-326 a code works at 9 min 59 s and is refused at 10 min 00 s', async () => {
    await appOff();
    const a = await challenge();
    app.clock.seconds(9 * 60 + 59);
    expect((await verifyWith(a.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(200);

    app.clock.minutes(2);
    const b = await challenge();
    app.clock.minutes(10);
    const late = await verifyWith(b.challengeToken, 'email', app.codeMailer.last('sign_in'));
    expect(late.status).toBe(401);
    expect((await problem(late)).code).toBe('MFA_CODE_INVALID');
  });

  it('US-098 TC-326 the attempt closes 10 minutes after the last code and at most 30 minutes after the password', async () => {
    await appOff();
    const a = await challenge();
    app.clock.minutes(5);
    expect((await sendSignInCode(a.challengeToken)).status).toBe(200);
    app.clock.minutes(10); // 10 minutes after the newest code
    expect((await verifyWith(a.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(401);

    app.clock.minutes(61); // a fresh 60-minute sending window (RULE-090: at most 5 codes)
    const b = await challenge();
    for (const at of [9, 9, 9]) {
      app.clock.minutes(at); // 9, 18, 27 minutes after the password
      const res = await sendSignInCode(b.challengeToken);
      expect(res.status).toBe(200);
      expect(contractErrors('EmailCodeSent', await res.json())).toEqual([]);
    }
    app.clock.minutes(3); // 30 minutes after the password; the newest code itself would still work for 7 minutes
    expect((await verifyWith(b.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(401);
    const [row] = await app.db.query<{ minutes: number }>(
      `select extract(epoch from expires_at - created_at) / 60 as minutes from ops.auth_challenge
       where purpose = 'sign_in' order by created_at desc limit 1`,
    );
    expect(Number(row!.minutes)).toBe(30);
  });
});

describe('TC-327 / TC-330 one code, one purpose, one attempt (RULE-090, EC-112, EC-114)', () => {
  it('US-098 TC-327 after "Send a new code" the older code is refused and the newest works', async () => {
    await appOff();
    const answer = await challenge();
    const older = app.codeMailer.last('sign_in');
    app.clock.seconds(60);
    expect((await sendSignInCode(answer.challengeToken)).status).toBe(200);
    const newer = app.codeMailer.last('sign_in');
    if (older !== newer) expect((await verifyWith(answer.challengeToken, 'email', older)).status).toBe(401);
    expect((await verifyWith(answer.challengeToken, 'email', newer)).status).toBe(200);
  });

  it('US-098 TC-330 the code of attempt A does not work for attempt B; sign-in and re-authentication codes do not mix', async () => {
    await appOff();
    const a = await challenge();
    const codeA = app.codeMailer.last('sign_in');
    app.clock.seconds(61);
    const b = await challenge();
    const codeB = app.codeMailer.last('sign_in');
    if (codeA !== codeB) expect((await verifyWith(b.challengeToken, 'email', codeA)).status).toBe(401);
    const signed = await verifyWith(b.challengeToken, 'email', codeB);
    expect(signed.status).toBe(200);
    const cookie = cookieFrom(signed);

    // A re-authentication code is refused at sign-in, and a sign-in code at re-authentication.
    expect((await sendReauthCode(cookie)).status).toBe(200);
    const reauthCode = app.codeMailer.last('reauthenticate');
    app.clock.seconds(61);
    const c = await challenge();
    if (reauthCode !== app.codeMailer.last('sign_in')) {
      expect((await verifyWith(c.challengeToken, 'email', reauthCode)).status).toBe(401);
    }
    const signInCode = app.codeMailer.last('sign_in');
    if (signInCode !== reauthCode) {
      const res = await reauthWith(cookie, { password: OWNER_PASSWORD, method: 'email', code: signInCode });
      expect(res.status).toBe(401);
      expect((await problem(res)).code).toBe('MFA_CODE_INVALID');
    }
    expect(
      (await reauthWith(cookie, { password: OWNER_PASSWORD, method: 'email', code: reauthCode })).status,
    ).toBe(200);
    // A's code still belongs to A only (each attempt has its own newest code).
    expect((await verifyWith(a.challengeToken, 'email', codeA)).status).toBe(200);
  });
});

describe('TC-328 / TC-329 wrong codes and sending limits (RULE-090, RULE-066, EC-113, EC-115)', () => {
  it('US-098 TC-328 five wrong codes end the code and lock sign-in; while locked no code is sent or accepted', async () => {
    await appOff();
    const answer = await challenge();
    const right = app.codeMailer.last('sign_in');
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1)
      expect((await verifyWith(answer.challengeToken, 'email', wrong)).status).toBe(401);
    const [row] = await app.db.query<{ attempts: number; superseded_at: Date | null }>(
      `select attempts, superseded_at from ops.auth_email_code where user_id = $1`,
      [app.owner.userId],
    );
    expect(row!.attempts).toBe(5);
    expect(row!.superseded_at).not.toBeNull(); // the code is ended
    const locked = await verifyWith(answer.challengeToken, 'email', right);
    expect(locked.status).toBe(423);
    expect((await problem(locked)).code).toBe('AUTH_LOCKED');
    expect((await startSignIn()).status).toBe(423);
    const sent = app.codeMailer.sent.length;
    app.clock.seconds(61);
    expect((await sendSignInCode(answer.challengeToken)).status).toBe(423);
    expect(app.codeMailer.sent).toHaveLength(sent);
    expect(await eventCount('lockout')).toBeGreaterThan(0);

    // After 15 minutes the ended code still does not work.
    app.clock.minutes(15);
    expect((await verifyWith(answer.challengeToken, 'email', right)).status).toBe(401);
  });

  it('US-098 SEC-027 concurrent guesses: at most 5 entries are checked against one code, even when they all read it at once', async () => {
    await appOff();
    const answer = await challenge();
    const right = app.codeMailer.last('sign_in');
    const wrong = right === '000000' ? '111111' : '000000';
    // Twelve entries arrive together, each from its own IP (the per-IP limit does not stop them), the right code
    // last. On a real database they run in parallel; here every read of the stored code is held until all twelve
    // requests have read it, which is the worst interleaving. RULE-090: only 5 entries may be compared with one
    // code, so the 6th..12th find no usable code and nothing signs in.
    const total = 12;
    const startedAt = app.clock.now();
    const original = app.db.query.bind(app.db);
    const waiting: (() => void)[] = [];
    const releaseAll = () => {
      // The last reader goes on first, one request at a time: the right code's request is the fastest.
      const queue = waiting.splice(0).reverse();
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
      if (/ops\.auth_email_code/.test(text) && /code_hash/.test(text) && !/^\s*insert/i.test(text)) {
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          if (waiting.length >= total) releaseAll();
        });
      }
      return rows;
    }) as typeof app.db.query;
    try {
      const codes = [...Array.from({ length: total - 1 }, () => wrong), right];
      const results = await Promise.all(
        codes.map((code, i) => verifyWith(answer.challengeToken, 'email', code, `203.0.113.${i + 10}`)),
      );
      expect(results.map((r) => r.status)).not.toContain(200);
      for (const res of results) expect(res.headers.get('set-cookie')).toBeNull();
    } finally {
      clearTimeout(timeout);
      app.db.query = original;
    }
    const [row] = await app.db.query<{ attempts: number }>(
      `select attempts from ops.auth_email_code where user_id = $1`,
      [app.owner.userId],
    );
    expect(row!.attempts).toBe(5);
    expect(
      (
        await app.db.query(`select 1 from ops.user_session where user_id = $1 and created_at >= $2`, [
          app.owner.userId,
          startedAt,
        ])
      ).length,
    ).toBe(0);
  });

  it('US-098 TC-329 "Send a new code" at 59 s is refused, at 60 s sent; the 6th code within 60 minutes is refused; none counts as a failure', async () => {
    await appOff();
    const answer = await challenge();
    app.clock.seconds(59);
    const early = await sendSignInCode(answer.challengeToken);
    expect(early.status).toBe(429);
    expect((await problem(early)).code).toBe('RATE_LIMITED');
    expect(early.headers.get('retry-after')).toBe('1');
    app.clock.seconds(1);
    expect((await sendSignInCode(answer.challengeToken)).status).toBe(200);
    for (let i = 0; i < 3; i += 1) {
      app.clock.seconds(60);
      expect((await sendSignInCode(answer.challengeToken)).status).toBe(200);
    }
    expect(app.codeMailer.sent).toHaveLength(5);
    app.clock.seconds(60);
    const sixth = await sendSignInCode(answer.challengeToken);
    expect(sixth.status).toBe(429);
    expect(app.codeMailer.sent).toHaveLength(5);
    // The password step itself says when the next code can be sent instead of failing.
    app.clock.seconds(60);
    const again = await challenge();
    expect(again).toMatchObject({ emailCodeSent: false });
    expect(typeof again.resendAvailableAt).toBe('string');
    expect(await failures()).toBe(0);
  });
});

describe('TC-331 the mail service refuses or times out (RULE-090, NFR-024, EC-110)', () => {
  it('US-098 TC-331 app off: no usable code, 503 EMAIL_CODE_NOT_SENT on resend, never a password-only session', async () => {
    await appOff();
    app.codeMailer.down = true;
    const res = await startSignIn();
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toBeNull();
    const answer = (await res.json()) as Json & { challengeToken: string };
    expect(answer).toMatchObject({ emailCodeSent: false, methods: ['email'] });
    expect(answer.codeExpiresAt).toBeUndefined();
    expect(await app.db.query(`select 1 from ops.auth_email_code`)).toHaveLength(0);

    const resend = await sendSignInCode(answer.challengeToken);
    expect(resend.status).toBe(503);
    expect(await problem(resend)).toMatchObject({ code: 'EMAIL_CODE_NOT_SENT', rule: 'RULE-090' });
    expect(await app.db.query(`select 1 from ops.auth_email_code`)).toHaveLength(0);

    // Back up: a failed send is not counted towards the limits, so the code can be sent at once.
    app.codeMailer.down = false;
    expect((await sendSignInCode(answer.challengeToken)).status).toBe(200);
    expect((await verifyWith(answer.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(
      200,
    );
  });

  it('US-098 TC-331 app on: the e-mail failure is reported and "Use my app" still signs in; re-authentication by e-mail answers 503', async () => {
    await appOn();
    app.codeMailer.down = true;
    const answer = await challenge();
    expect((await sendSignInCode(answer.challengeToken)).status).toBe(503);
    const signed = await verifyWith(answer.challengeToken, 'totp', appCode());
    expect(signed.status).toBe(200);
    const res = await sendReauthCode(cookieFrom(signed));
    expect(res.status).toBe(503);
    expect((await problem(res)).code).toBe('EMAIL_CODE_NOT_SENT');
  });
});

describe('TC-332 app on: the owner chooses (RULE-089, US-098)', () => {
  it('US-098 TC-332 no e-mail until "E-mail me a code"; both methods work; the method can be switched on the code step', async () => {
    await appOn();
    const answer = await challenge();
    expect(answer).toMatchObject({ methods: ['totp', 'email'], emailCodeSent: false });
    expect(app.codeMailer.sent).toHaveLength(0);

    const sent = await sendSignInCode(answer.challengeToken);
    expect(sent.status).toBe(200);
    const body = (await sent.json()) as Json;
    expect(contractErrors('EmailCodeSent', body)).toEqual([]);
    expect(body).toEqual({
      sentTo: 'o***@e***.test',
      expiresAt: expect.any(String),
      resendAvailableAt: expect.any(String),
    });
    expect(app.codeMailer.sent).toHaveLength(1);
    // Switched to the app after asking for an e-mail: the app code signs in.
    const signed = await verifyWith(answer.challengeToken, 'totp', appCode());
    expect(signed.status).toBe(200);
    expect(await lastMetadata('sign_in')).toEqual({ method: 'totp' });

    app.clock.minutes(1);
    const second = await challenge();
    expect((await sendSignInCode(second.challengeToken)).status).toBe(200);
    expect((await verifyWith(second.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(
      200,
    );
    expect(await lastMetadata('sign_in')).toEqual({ method: 'email_code' });
  });

  it('US-098 TC-332 RULE-066 a wrong app code counts; an app code while the app is off is refused without counting', async () => {
    await appOn();
    const a = await challenge();
    expect((await verifyWith(a.challengeToken, 'totp', '000000')).status).toBe(401);
    expect(await failures()).toBe(1);
    await appOff();
    app.clock.seconds(61);
    const b = await challenge();
    const res = await verifyWith(b.challengeToken, 'totp', '123456');
    expect(res.status).toBe(401);
    expect(await failures()).toBe(1);
  });
});

describe('TC-333 re-authentication always needs a code (API-007, API-121; RULE-089)', () => {
  it('US-002 TC-333 app off: "E-mail me a code" (API-121) then password + code; app codes refused without counting', async () => {
    await appOff();
    const cookie = await signInOwnerByEmail(app);
    const sent = await sendReauthCode(cookie);
    expect(sent.status).toBe(200);
    expect(contractErrors('EmailCodeSent', await sent.json())).toEqual([]);
    const mail = app.codeMailer.sent.at(-1)!;
    expect(mail.purpose).toBe('reauthenticate');
    expect(renderSecurityCodeEmail(mail).text).toContain('confirming a sensitive action');

    const totpWhileOff = await reauthWith(cookie, {
      password: OWNER_PASSWORD,
      method: 'totp',
      code: '123456',
    });
    expect(totpWhileOff.status).toBe(401);
    expect(await failures()).toBe(0);

    const wrong = await reauthWith(cookie, {
      password: OWNER_PASSWORD,
      method: 'email',
      code: mail.code === '000000' ? '111111' : '000000',
    });
    expect(wrong.status).toBe(401);
    expect(await failures()).toBe(1);
    const ok = await reauthWith(cookie, { password: OWNER_PASSWORD, method: 'email', code: mail.code });
    expect(ok.status).toBe(200);
    const grant = (await ok.json()) as Json;
    expect(contractErrors('ReauthResponse', grant)).toEqual([]);
    expect(new Date(grant.expiresAt as string).getTime() - app.clock.now().getTime()).toBe(5 * 60_000);
    // Used once.
    expect(
      (await reauthWith(cookie, { password: OWNER_PASSWORD, method: 'email', code: mail.code })).status,
    ).toBe(401);
  });

  it('US-002 TC-333 the code belongs to the session it was sent to; the wrong password is refused before any code check', async () => {
    await appOff();
    const first = await signInOwnerByEmail(app);
    app.clock.seconds(61);
    const second = await signInOwnerByEmail(app);
    app.clock.seconds(61);
    expect((await sendReauthCode(first)).status).toBe(200);
    const code = app.codeMailer.last('reauthenticate');
    expect((await reauthWith(second, { password: OWNER_PASSWORD, method: 'email', code })).status).toBe(401);
    const badPassword = await reauthWith(first, { password: 'nope', method: 'email', code });
    expect((await problem(badPassword)).code).toBe('INVALID_CREDENTIALS');
    expect((await reauthWith(first, { password: OWNER_PASSWORD, method: 'email', code })).status).toBe(200);
  });

  it('US-002 TC-333 app on: the app code and the e-mailed code both work', async () => {
    await appOn();
    const cookie = await signInOwner(app);
    expect(
      (await reauthWith(cookie, { password: OWNER_PASSWORD, method: 'totp', code: appCode() })).status,
    ).toBe(200);
    expect((await sendReauthCode(cookie)).status).toBe(200);
    expect(
      (
        await reauthWith(cookie, {
          password: OWNER_PASSWORD,
          method: 'email',
          code: app.codeMailer.last('reauthenticate'),
        })
      ).status,
    ).toBe(200);
  });

  it('US-099 API-121 change_password is refused until slice B3 builds the change attempt; locked: no code is sent', async () => {
    await appOn();
    const cookie = await signInOwner(app);
    const res = await call(
      emailCode,
      apiRequest('POST', '/auth/email-code', { cookie, body: { purpose: 'change_password' } }),
    );
    expect(res.status).toBe(409);
    expect(app.codeMailer.sent).toHaveLength(0);
    // RULE-066: five wrong passwords at re-authentication lock; while locked no code is e-mailed.
    app.clock.seconds(1); // failures count after the last success (the sign-in above)
    for (let i = 0; i < 5; i += 1) {
      expect((await reauthWith(cookie, { password: 'nope', method: 'email', code: '123456' })).status).toBe(
        401,
      );
    }
    const locked = await sendReauthCode(cookie);
    expect(locked.status).toBe(423);
    expect(app.codeMailer.sent).toHaveLength(0);
  });
});

describe('TC-334 new account (RULE-091, EC-129)', () => {
  it('US-098 TC-334 Me says the app is off; no set-up is asked; the e-mailed code signs in', async () => {
    await appOff();
    const cookie = await signInOwnerByEmail(app);
    const res = await call(me, apiRequest('GET', '/me', { cookie }));
    const body = (await res.json()) as Json;
    expect(contractErrors('Me', body)).toEqual([]);
    expect(body.authenticatorAppEnabled).toBe(false);
    expect(body).not.toHaveProperty('secondFactorEnabled');
  });
});

// --- B1: provider-side bypass and repair (EC-118, EC-119, API-123) ------------------------------------------

describe('TC-337 / TC-341 factors kept in step with the setting (EC-118, EC-119, SEC-019)', () => {
  it('US-001 TC-337 EC-118 a factor enrolled directly at the provider while the app is off is removed at the next sign-in, with an alert', async () => {
    await appOff();
    app.provider.addVerifiedFactor(app.owner.userId);
    const before = await alertCount('authenticatorRemovedOutside');
    const answer = await challenge();
    expect(answer).toMatchObject({ methods: ['email'], emailCodeSent: true });
    expect(verifiedFactors()).toBe(0);
    expect(app.provider.calls).toContain('deleteFactorAsAdmin');
    expect(await lastMetadata('mfa_disabled')).toEqual({ reason: 'provider_factor_removed' });
    expect(await alertCount('authenticatorRemovedOutside')).toBe(before + 1);
    expect(await setting()).toBe(false);
  });

  it('US-096 TC-341 EC-119 the setting on without a verified factor is repaired to off at the next sign-in, with an activity entry and an alert', async () => {
    await appOff();
    await app.db.query(`update identity.login set totp_enabled = true where user_id = $1`, [
      app.owner.userId,
    ]);
    const before = await alertCount('authenticatorRepaired');
    const answer = await challenge();
    expect(answer).toMatchObject({ methods: ['email'], emailCodeSent: true });
    expect(await setting()).toBe(false);
    expect(await lastMetadata('mfa_disabled')).toEqual({ reason: 'no_provider_factor' });
    expect(await alertCount('authenticatorRepaired')).toBe(before + 1);
    expect((await verifyWith(answer.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(
      200,
    );
  });
});

describe('TC-337 API-123 Supabase Send Email Hook (C-15, C-16, SEC-019)', () => {
  it('US-001 TC-337 every e-mail that would let someone in is refused with the hook error object; refusals raise at most one in-app alert per hour', async () => {
    const before = await alertCount('providerAuthEmailRefused');
    for (const type of [
      'magiclink',
      'recovery',
      'signup',
      'invite',
      'email_change',
      'reauthentication',
      'weird',
    ]) {
      const res = await hook(hookPayload(type));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        error: { http_code: 403, message: 'This e-mail is not sent. Sign in through the app.' },
      });
    }
    expect(await alertCount('providerAuthEmailRefused')).toBe(before + 1);
    // In-app only: no e-mail delivery for the refusal alert.
    const [delivery] = await app.db.query<{ channels: string[] }>(
      `select array(select d.channel from public.notification_delivery d where d.notification_id = n.id) as channels
       from public.notification n where n.account_id = $1 order by n.created_at desc limit 1`,
      [app.owner.accountId],
    );
    expect(delivery!.channels).not.toContain('email');
    // Unknown user, missing user, malformed payload: refused too (fail closed).
    expect((await hook(hookPayload('magiclink', '00000000-0000-4000-8000-000000000000'))).status).toBe(403);
    expect((await hook({ email_data: {} })).status).toBe(403);
    expect((await hook('not an object')).status).toBe(403);
    // The payload's own token and hash are never stored.
    const dump = JSON.stringify(await app.db.query(`select * from public.notification`));
    expect(dump).not.toContain('305805');
    expect(dump).not.toContain('7d5b7b1964cf');
  });

  it('US-099 TC-337 SEC-028 notification types are accepted (200 {}); a password change outside the app raises an alert by e-mail; a factor removal raises none, a factor added while the app is off and no set-up is open raises one', async () => {
    const passwordBefore = await alertCount('passwordChangedOutside');
    const res = await hook(hookPayload('password_changed_notification'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    expect(await alertCount('passwordChangedOutside')).toBe(passwordBefore + 1);

    const total = await notificationCount();
    expect((await hook(hookPayload('mfa_factor_unenrolled_notification'))).status).toBe(200);
    expect(await notificationCount()).toBe(total);
    // CR-017 B3 (SEC-028, DEV-159 re-checked): app off and no `authenticator_on` set-up open → a bypass sign.
    const added = await alertCount('authenticatorAddedOutside');
    expect((await hook(hookPayload('mfa_factor_enrolled_notification'))).status).toBe(200);
    expect(await alertCount('authenticatorAddedOutside')).toBe(added + 1);
    expect((await hook(hookPayload('email_changed_notification'))).status).toBe(200);
    expect(await alertCount('providerAccountChanged')).toBeGreaterThan(0);
  });

  it('US-001 TC-337 a wrong or old signature, a wrong secret or a missing header is refused with 401 and changes nothing', async () => {
    const total = await notificationCount();
    expect(
      (await hook(hookPayload('magiclink'), { secret: `whsec_${Buffer.alloc(32, 1).toString('base64')}` }))
        .status,
    ).toBe(401);
    expect(
      (await hook(hookPayload('magiclink'), { ts: new Date(app.clock.now().getTime() - 10 * 60_000) }))
        .status,
    ).toBe(401);
    const unsigned = await call(
      authEmailHook,
      new Request('https://msq.test/api/v1/webhooks/auth-email', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(hookPayload('magiclink')),
      }),
    );
    expect(unsigned.status).toBe(401);
    expect((await problem(unsigned)).code).toBe('WEBHOOK_SIGNATURE_INVALID');
    expect(await notificationCount()).toBe(total);
  });

  it('US-001 TC-337 without SUPABASE_AUTH_HOOK_SECRET every call is refused (401)', async () => {
    const other = await createTestApp();
    try {
      setContainerForTests(other.container);
      expect((await hook(hookPayload('password_changed_notification', other.owner.userId))).status).toBe(401);
    } finally {
      await other.close();
      setContainerForTests(app.container);
    }
  });
});

// --- B2: the authenticator app switch ----------------------------------------------------------------------

describe('TC-338 turn the app on: switch, no password, no code (API-118, API-119; RULE-091, EC-105)', () => {
  it('US-096 TC-338 a new QR code; the first app code turns it on once; no alert; activity mfa_enrolled; other sessions stay', async () => {
    await appOff();
    const other = await signInOwnerByEmail(app);
    app.clock.seconds(61);
    const cookie = await signInOwnerByEmail(app);
    await app.tick();
    app.email.reset();
    const notificationsBefore = await notificationCount();
    const callsBefore = app.provider.calls.length;
    const tokensBefore = app.provider.liveTokens();

    const started = await startEnable(cookie);
    expect(app.provider.calls.slice(callsBefore)).toEqual([
      'listFactorsAsAdmin',
      'mintSession',
      'enrollTotp',
      'signOut',
    ]);
    expect(app.provider.liveTokens()).toBe(tokensBefore); // the minted session is signed out at once
    expect(await setting()).toBe(false); // EC-106: off until the first code

    const ok = await confirm(cookie, started, totp(secretFromUri(started.otpauthUri), app.clock.now()));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as Json;
    expect(contractErrors('AuthenticatorState', body)).toEqual([]);
    expect(Object.keys(body)).toEqual(['authenticatorAppEnabled', 'backupCodes']); // RULE-136, TC-486
    expect(app.provider.liveTokens()).toBe(tokensBefore);
    expect(await setting()).toBe(true);
    expect(verifiedFactors()).toBe(1);
    expect(await lastMetadata('mfa_enrolled')).toEqual({});
    expect(await notificationCount()).toBe(notificationsBefore); // no in-app alert (Q-12)
    await app.tick();
    expect(app.email.sent).toHaveLength(0); // no alert e-mail
    expect(app.codeMailer.sent.filter((m) => m.purpose !== 'sign_in')).toHaveLength(0);
    expect(await meStatus(other)).toBe(200); // no session signed out
    expect(await meStatus(cookie)).toBe(200);
    // The challenge works once.
    expect(
      (await confirm(cookie, started, totp(secretFromUri(started.otpauthUri), app.clock.now()))).status,
    ).toBe(409);
    const profile = (await (await call(me, apiRequest('GET', '/me', { cookie }))).json()) as Json;
    expect(profile.authenticatorAppEnabled).toBe(true);
  });

  it("US-096 TC-338 off then on again gives a different QR code and the first phone's codes stop working", async () => {
    await appOn();
    const firstSecret = app.provider.secretOf(app.owner.userId);
    const cookie = await signInOwner(app);
    expect((await post(disable, '/auth/mfa/disable', cookie)).status).toBe(200);
    const started = await startEnable(cookie);
    const secondSecret = secretFromUri(started.otpauthUri);
    expect(secondSecret).not.toBe(firstSecret);
    expect((await confirm(cookie, started, totp(secondSecret, app.clock.now()))).status).toBe(200);

    const answer = await challenge();
    const oldCode = totp(firstSecret, app.clock.now());
    if (oldCode !== totp(secondSecret, app.clock.now())) {
      expect((await verifyWith(answer.challengeToken, 'totp', oldCode)).status).toBe(401);
    }
    expect(
      (await verifyWith(answer.challengeToken, 'totp', totp(secondSecret, app.clock.now()))).status,
    ).toBe(200);
  });
});

describe('TC-339 turn the app off: switch, no warning, no password, no code (API-117; RULE-091, EC-105, EC-131)', () => {
  it('US-096 TC-339 every verified factor removed; activity mfa_disabled only; other sessions stay; next sign-in by e-mailed code', async () => {
    await appOn();
    app.provider.addVerifiedFactor(app.owner.userId); // a second verified factor (normally never there)
    const other = await signInOwner(app);
    const cookie = await signInOwner(app);
    const open = await challenge(); // a sign-in attempt that offered the app
    await app.tick();
    app.email.reset();
    const notificationsBefore = await notificationCount();

    const res = await post(disable, '/auth/mfa/disable', cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Json;
    expect(contractErrors('AuthenticatorState', body)).toEqual([]);
    expect(body).toEqual({ authenticatorAppEnabled: false });
    expect(await setting()).toBe(false);
    expect(app.provider.factorsOf(app.owner.userId)).toEqual([]);
    expect(await lastMetadata('mfa_disabled')).toEqual({});
    expect(await notificationCount()).toBe(notificationsBefore);
    await app.tick();
    expect(app.email.sent).toHaveLength(0);
    expect(await meStatus(other)).toBe(200);
    expect(await meStatus(cookie)).toBe(200);
    // The open sign-in attempt that offered the app is closed.
    expect((await verifyWith(open.challengeToken, 'totp', '123456')).status).toBe(401);

    app.clock.seconds(61);
    const next = await challenge();
    expect(next).toMatchObject({ methods: ['email'], emailCodeSent: true });
  });

  it('US-096 TC-339 EC-131 lost phone: sign in with the e-mailed code, then switch the app off', async () => {
    await appOn();
    const answer = await challenge();
    expect((await sendSignInCode(answer.challengeToken)).status).toBe(200);
    const signed = await verifyWith(answer.challengeToken, 'email', app.codeMailer.last('sign_in'));
    expect(signed.status).toBe(200);
    expect((await post(disable, '/auth/mfa/disable', cookieFrom(signed))).status).toBe(200);
    expect(await setting()).toBe(false);
  });

  it('US-096 TC-339 the provider refusing to remove a factor changes nothing (503, setting stays on)', async () => {
    await appOn();
    const cookie = await signInOwner(app);
    app.provider.failNext = 'admin';
    const disabledBefore = await eventCount('mfa_disabled');
    const res = await post(disable, '/auth/mfa/disable', cookie);
    expect(res.status).toBe(503);
    expect(await setting()).toBe(true);
    expect(await eventCount('mfa_disabled')).toBe(disabledBefore);
  });
});

describe('TC-340 wrong first codes, abandoned set-ups, two tabs, mail outage (EC-103, EC-104, EC-106, EC-143, EC-144)', () => {
  it('US-096 TC-340 EC-143 a wrong first code is refused and not counted; the 5th cancels the set-up (409) and the app stays off', async () => {
    await appOff();
    const cookie = await signInOwnerByEmail(app);
    const started = await startEnable(cookie);
    const right = totp(secretFromUri(started.otpauthUri), app.clock.now());
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      const res = await confirm(cookie, started, wrong);
      expect(res.status).toBe(401);
      expect((await problem(res)).code).toBe('MFA_CODE_INVALID');
    }
    expect(await failures()).toBe(0);
    const fifth = await confirm(cookie, started, wrong);
    expect(fifth.status).toBe(409);
    expect(await failures()).toBe(0);
    expect(app.provider.factorsOf(app.owner.userId)).toEqual([]); // the unconfirmed factor is removed
    app.clock.minutes(1); // past the 5-per-minute limit of API-119
    expect((await confirm(cookie, started, right)).status).toBe(409);
    expect(await setting()).toBe(false);
    expect(await startSignIn().then((r) => r.status)).toBe(200); // not locked
  });

  it('US-096 TC-340 EC-106 an abandoned set-up stays off; starting again replaces the unfinished factor; a factorId of another set-up is refused', async () => {
    await appOff();
    const cookie = await signInOwnerByEmail(app);
    const first = await startEnable(cookie);
    app.clock.minutes(11); // the set-up expired
    expect(
      (await confirm(cookie, first, totp(secretFromUri(first.otpauthUri), app.clock.now()))).status,
    ).toBe(409);
    expect(await setting()).toBe(false);
    const second = await startEnable(cookie);
    expect(app.provider.factorsOf(app.owner.userId).map((f) => f.id)).toEqual([second.factorId]);
    const swapped = await confirm(
      cookie,
      { challengeToken: second.challengeToken, factorId: first.factorId },
      totp(secretFromUri(second.otpauthUri), app.clock.now()),
    );
    expect(swapped.status).toBe(401);
    expect(
      (await confirm(cookie, second, totp(secretFromUri(second.otpauthUri), app.clock.now()))).status,
    ).toBe(200);
  });

  it('US-096 TC-340 EC-144 the switch in two tabs: one state wins and the other tab gets 409', async () => {
    await appOff();
    const cookie = await signInOwnerByEmail(app);
    const tabA = await startEnable(cookie);
    const tabB = await startEnable(cookie); // replaces tab A's set-up
    expect((await confirm(cookie, tabA, totp(secretFromUri(tabA.otpauthUri), app.clock.now()))).status).toBe(
      409,
    );
    expect((await confirm(cookie, tabB, totp(secretFromUri(tabB.otpauthUri), app.clock.now()))).status).toBe(
      200,
    );
    expect((await post(enable, '/auth/mfa/enable', cookie)).status).toBe(409);
    expect((await post(disable, '/auth/mfa/disable', cookie)).status).toBe(200);
    const again = await post(disable, '/auth/mfa/disable', cookie);
    expect(again.status).toBe(409);
    expect((await problem(again)).code).toBe('CONFLICT');
  });

  it('US-096 TC-340 EC-104 a mail outage has no effect on the switch', async () => {
    await appOn();
    const cookie = await signInOwner(app);
    app.codeMailer.down = true;
    expect((await post(disable, '/auth/mfa/disable', cookie)).status).toBe(200);
    const started = await startEnable(cookie);
    expect(
      (await confirm(cookie, started, totp(secretFromUri(started.otpauthUri), app.clock.now()))).status,
    ).toBe(200);
  });

  it('US-096 the set-up belongs to its session; a sign-in challenge cannot turn it on and a set-up token cannot sign in', async () => {
    await appOff();
    const owner = await signInOwnerByEmail(app);
    app.clock.seconds(61);
    const otherSession = await signInOwnerByEmail(app);
    const started = await startEnable(owner);
    const code = totp(secretFromUri(started.otpauthUri), app.clock.now());
    expect((await confirm(otherSession, started, code)).status).toBe(409);
    expect((await verifyWith(started.challengeToken, 'totp', code)).status).toBe(401);
    app.clock.seconds(61);
    const signInChallenge = await challenge();
    expect(
      (
        await confirm(
          owner,
          { challengeToken: signInChallenge.challengeToken, factorId: started.factorId },
          code,
        )
      ).status,
    ).toBe(409);
    expect(
      (await confirm(owner, started, totp(secretFromUri(started.otpauthUri), app.clock.now()))).status,
    ).toBe(200);
  });

  it('US-096 API-117, API-118 and API-119 need a session and the CSRF header; 5 requests per minute per session', async () => {
    await appOn();
    const cookie = await signInOwner(app);
    expect((await call(disable, apiRequest('POST', '/auth/mfa/disable'))).status).toBe(401);
    expect((await call(enable, apiRequest('POST', '/auth/mfa/enable', { cookie, csrf: false }))).status).toBe(
      403,
    );
    expect(
      (
        await call(
          confirmEnable,
          apiRequest('POST', '/auth/mfa/enable/confirm', { cookie, csrf: false, body: {} }),
        )
      ).status,
    ).toBe(403);
    for (let i = 0; i < 5; i += 1) expect((await post(enable, '/auth/mfa/enable', cookie)).status).toBe(409);
    const limited = await post(enable, '/auth/mfa/enable', cookie);
    expect(limited.status).toBe(429);
  });
});

describe('TC-360 silent switch from an open session (accepted risk R-22, EC-145)', () => {
  it('US-096 TC-360 a second session turns the app on: no e-mail, activity shows it, the next sign-in still offers the e-mailed code; off and on again replaces it', async () => {
    await appOff();
    const owner = await signInOwnerByEmail(app);
    app.clock.seconds(61);
    const intruder = await signInOwnerByEmail(app);
    await app.tick();
    app.email.reset();
    const started = await startEnable(intruder);
    const intruderSecret = secretFromUri(started.otpauthUri);
    expect((await confirm(intruder, started, totp(intruderSecret, app.clock.now()))).status).toBe(200);
    await app.tick();
    expect(app.email.sent).toHaveLength(0);
    expect(await eventCount('mfa_enrolled')).toBeGreaterThan(0);

    app.clock.seconds(61);
    const next = await challenge();
    expect(next.methods).toContain('email');
    expect((await sendSignInCode(next.challengeToken)).status).toBe(200);
    expect((await verifyWith(next.challengeToken, 'email', app.codeMailer.last('sign_in'))).status).toBe(200);

    expect((await post(disable, '/auth/mfa/disable', owner)).status).toBe(200);
    const mine = await startEnable(owner);
    expect((await confirm(owner, mine, totp(secretFromUri(mine.otpauthUri), app.clock.now()))).status).toBe(
      200,
    );
    expect(app.provider.factorsOf(app.owner.userId).map((f) => f.id)).toEqual([mine.factorId]);
  });
});

describe('SEC-020 (kept): a leftover factor is removed before a new set-up (TC-341)', () => {
  it('US-096 TC-341 SEC-020 a verified factor left at the provider while off is removed by API-118', async () => {
    await appOff();
    const cookie = await signInOwnerByEmail(app);
    app.provider.addVerifiedFactor(app.owner.userId);
    const started = await startEnable(cookie);
    expect(app.provider.factorsOf(app.owner.userId).map((f) => [f.id, f.status])).toEqual([
      [started.factorId, 'unverified'],
    ]);
    expect(
      (await confirm(cookie, started, totp(secretFromUri(started.otpauthUri), app.clock.now()))).status,
    ).toBe(200);
    expect(verifiedFactors()).toBe(1);
  });
});

// --- TC-317 (application half), SEC-023, messages ----------------------------------------------------------

describe('TC-317 the Realtime token and the server session do not depend on the setting (API-044)', () => {
  it('US-096 TC-317 the Realtime token is issued from the app session with role msq_realtime, off and on', async () => {
    for (const on of [false, true]) {
      await (on ? appOn() : appOff());
      app.clock.seconds(61);
      const cookie = on ? await signInOwner(app) : await signInOwnerByEmail(app);
      expect(await setting()).toBe(on);
      const res = await call(realtimeToken, apiRequest('POST', '/realtime/token', { cookie }));
      expect(res.status).toBe(200);
      const { token } = (await res.json()) as { token: string };
      const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')) as Json;
      expect(claims).toMatchObject({ sub: app.owner.userId, role: 'msq_realtime' });
      expect(claims.aal).toBeUndefined();
    }
  });
});

describe('SEC-023 delete everything never touches the sign-in settings (RULE-093, TC-349 partial)', () => {
  it('US-056 SEC-023 after delete everything the app stays on with its factor, and sign-in works with the app and by e-mail', async () => {
    await appOn();
    const cookie = await signInOwner(app);
    const reauthToken = await reauth(app, cookie);
    const res = await call(
      deleteEverything,
      apiRequest('POST', '/privacy/delete-everything', {
        cookie,
        body: { confirmationPhrase: 'DELETE EVERYTHING', categories: [...DELETE_CATEGORIES] },
        headers: { 'x-reauth-token': reauthToken },
      }),
    );
    expect([200, 202]).toContain(res.status);
    await app.settle();
    expect(await setting()).toBe(true);
    expect(verifiedFactors()).toBe(1);
    const answer = await challenge();
    expect(answer.methods).toEqual(['totp', 'email']);
    expect((await verifyWith(answer.challengeToken, 'totp', appCode())).status).toBe(200);
  });
});

describe('messages (TC-346 part, SEC-024)', () => {
  it('US-096 TC-346 no alert text exists for the app switch, and no alert mentions recovery codes', () => {
    for (const locale of ['en', 'ar'] as const) {
      const templates = messagesFor(locale).notificationTemplates as Record<string, unknown>;
      expect(Object.keys(templates)).not.toEqual(expect.arrayContaining(['secondFactorOff']));
      expect(Object.keys(templates)).not.toEqual(expect.arrayContaining(['secondFactorOn']));
    }
    expect(JSON.stringify(messagesFor('en'))).not.toMatch(/recovery code/i);
  });

  it('SEC-024 the privacy page says every sign-in needs a password and a one-time code (both languages)', () => {
    expect(messagesFor('en').privacyPage.security).toContain('The password alone never signs in');
    expect(messagesFor('ar').privacyPage.security.length).toBeGreaterThan(40);
    expect(messagesFor('en').privacyPage.security).not.toContain('unless the owner turned');
  });
});
