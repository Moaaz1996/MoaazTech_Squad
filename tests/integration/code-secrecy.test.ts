import { Writable } from 'node:stream';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { POST as disable } from '@/app/api/v1/auth/mfa/disable/route';
import { POST as signInEmailCode } from '@/app/api/v1/auth/mfa/email-code/route';
import { POST as enable } from '@/app/api/v1/auth/mfa/enable/route';
import { POST as confirmEnable } from '@/app/api/v1/auth/mfa/enable/confirm/route';
import { POST as verify } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as emailCode } from '@/app/api/v1/auth/email-code/route';
import { POST as reauthenticate } from '@/app/api/v1/auth/reauthenticate/route';
import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { GET as activityLog } from '@/app/api/v1/activity-log/route';
import { POST as changePassword } from '@/app/api/v1/auth/password/route';
import { POST as confirmChange } from '@/app/api/v1/auth/password/confirm/route';
import { POST as saveStatus } from '@/app/api/v1/auth/password/save-status/route';
import { POST as requestReset } from '@/app/api/v1/auth/password-reset/route';
import { POST as resetAppCode } from '@/app/api/v1/auth/password-reset/app-code/route';
import { POST as completeReset } from '@/app/api/v1/auth/password-reset/complete/route';
import { POST as verifyReset } from '@/app/api/v1/auth/password-reset/verify/route';
import { GET as me } from '@/app/api/v1/me/route';
import { setContainerForTests } from '@/app/_server/container';
import { createLogger, logger } from '@/lib/logger';

import { secretFromUri, totp } from '../support/totp';
import {
  apiRequest,
  call,
  cookieFrom,
  createTestApp,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  type TestApp,
} from './support/app';

/**
 * CR-017 TC-351 (RULE-094, NFR-025, EC-132): codes never leak. Every e-mailed code is the fixed test code `739214`
 * (the generator is replaced in this file only) and the authenticator app codes are known. The sign-in,
 * re-authentication and switch flows run with right, wrong, expired, resent and mail-failure paths; every response
 * (status, headers, body), every log line (through the real redaction), every row of every table (activity log and
 * metadata, notifications, jobs, challenges, codes) is captured. The code may appear only in the fake mail adapter;
 * the database holds a 64-hex keyed hash. Slice B3: change password (API-122, API-121 `change_password`, API-124)
 * and forgot password (API-125..API-128) run here too, with wrong, resent, mail-failure and app-code paths, and the
 * passwords typed there are scanned for as well.
 *
 * CR-018 TC-379 (RULE-099, Q-6 option A, R-25): the change is saved through the "could not confirm yet" path (the
 * identity provider gives no answer, 202, API-129 pending, then the background check finishes it). While it is
 * pending, the new password is kept only as a sealed copy in `ops.auth_challenge.pending_password`; that copy (as
 * bytes, hex and base64) and the plain password never appear in a response, a log line, an activity entry or a job
 * payload, and the copy is gone once the result is written.
 */

const FIXED = '739214';

vi.mock(import('@/modules/auth/email-code'), async (importOriginal) => ({
  ...(await importOriginal()),
  newEmailCode: () => FIXED,
}));

let app: TestApp;
const captured: string[] = [];
const logLines: string[] = [];
const appCodes = new Set<string>();
const sealedCopies: string[] = [];

beforeAll(async () => {
  app = await createTestApp();
  // Every log call goes through a logger with the production redaction and a capturing destination.
  const sink = new Writable({
    write(chunk: Buffer, _enc, done) {
      logLines.push(chunk.toString('utf8'));
      done();
    },
  });
  const capture = createLogger(sink);
  capture.level = 'trace';
  for (const level of ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const) {
    vi.spyOn(logger, level).mockImplementation(((...args: unknown[]) =>
      (capture[level] as (...a: unknown[]) => void)(...args)) as never);
  }
});
afterAll(async () => {
  vi.restoreAllMocks();
  await app.close();
});
beforeEach(() => {
  setContainerForTests(app.container);
});

async function record(res: Response): Promise<Response> {
  const text = await res.clone().text();
  captured.push(`${res.status} ${JSON.stringify([...res.headers.entries()])} ${text}`);
  return res;
}

function post(handler: Parameters<typeof call>[0], path: string, body: unknown, cookie?: string) {
  return call(handler, apiRequest('POST', path, { body, cookie, csrf: cookie !== undefined })).then(record);
}

function appCode(secret: string): string {
  const code = totp(secret, app.clock.now());
  appCodes.add(code);
  return code;
}

/** The code as a separate token (not part of a longer run of letters or digits, such as a hash or an id). */
function contains(haystack: string, code: string): boolean {
  return new RegExp(`(?<![0-9A-Za-z])${code}(?![0-9A-Za-z])`).test(haystack);
}

async function dumpDatabase(): Promise<string> {
  const tables = await app.db.query<{ table_schema: string; table_name: string }>(
    `select table_schema, table_name from information_schema.tables
     where table_schema in ('public', 'ops', 'auth') and table_type = 'BASE TABLE'`,
  );
  const parts: string[] = [];
  for (const t of tables) {
    const rows = await app.db.query(`select * from "${t.table_schema}"."${t.table_name}"`);
    parts.push(`${t.table_schema}.${t.table_name} ${JSON.stringify(rows)}`);
  }
  return parts.join('\n');
}

describe('TC-351 codes never leak (RULE-094, NFR-025, EC-132)', () => {
  it('US-098 TC-351 the e-mailed and app codes appear only in the fake mail adapter; the database holds a keyed hash', async () => {
    const challenge = async () => {
      const res = await post(signIn, '/auth/sign-in', { email: OWNER_EMAIL, password: OWNER_PASSWORD });
      expect(res.status).toBe(200);
      return ((await res.json()) as { challengeToken: string }).challengeToken;
    };

    // App off: wrong code, malformed code (echo check), resend, right code.
    const a = await challenge();
    expect(
      (await post(verify, '/auth/mfa/verify', { challengeToken: a, method: 'email', code: '000000' })).status,
    ).toBe(401);
    expect(
      (await post(verify, '/auth/mfa/verify', { challengeToken: a, method: 'email', code: `${FIXED}9` }))
        .status,
    ).toBe(400);
    app.clock.seconds(60);
    expect((await post(signInEmailCode, '/auth/mfa/email-code', { challengeToken: a })).status).toBe(200);
    const signed = await post(verify, '/auth/mfa/verify', {
      challengeToken: a,
      method: 'email',
      code: FIXED,
    });
    expect(signed.status).toBe(200);
    const cookie = cookieFrom(signed);

    // Expired code.
    app.clock.seconds(61);
    const b = await challenge();
    app.clock.minutes(10);
    expect(
      (await post(verify, '/auth/mfa/verify', { challengeToken: b, method: 'email', code: FIXED })).status,
    ).toBe(401);

    // Mail failure: the code was made, then thrown away.
    app.clock.seconds(61);
    app.codeMailer.failNext = true;
    const c = await challenge();
    app.codeMailer.failNext = true;
    expect((await post(signInEmailCode, '/auth/mfa/email-code', { challengeToken: c })).status).toBe(503);

    // Re-authentication by e-mail (wrong, then right) and a used code again.
    app.clock.seconds(61);
    expect((await post(emailCode, '/auth/email-code', { purpose: 'reauthenticate' }, cookie)).status).toBe(
      200,
    );
    for (const code of ['000000', FIXED, FIXED]) {
      await post(
        reauthenticate,
        '/auth/reauthenticate',
        { password: OWNER_PASSWORD, method: 'email', code },
        cookie,
      );
    }

    // The switch on (wrong and right first app code), sign-in and re-authentication with the app, switch off.
    const started = await post(enable, '/auth/mfa/enable', undefined, cookie);
    const setup = (await started.json()) as { challengeToken: string; factorId: string; otpauthUri: string };
    const secret = secretFromUri(setup.otpauthUri);
    const right = appCode(secret);
    const ids = { challengeToken: setup.challengeToken, factorId: setup.factorId };
    await post(
      confirmEnable,
      '/auth/mfa/enable/confirm',
      { ...ids, code: right === '000000' ? '111111' : '000000' },
      cookie,
    );
    expect(
      (await post(confirmEnable, '/auth/mfa/enable/confirm', { ...ids, code: right }, cookie)).status,
    ).toBe(200);
    app.clock.seconds(61);
    const d = await challenge();
    expect(
      (await post(verify, '/auth/mfa/verify', { challengeToken: d, method: 'totp', code: appCode(secret) }))
        .status,
    ).toBe(200);
    expect(
      (
        await post(
          reauthenticate,
          '/auth/reauthenticate',
          { password: OWNER_PASSWORD, method: 'totp', code: appCode(secret) },
          cookie,
        )
      ).status,
    ).toBe(200);
    // CR-017 B3: change password with the app on (choose e-mail, wrong code, resend, then the app code).
    // RULE-097 compliant test values, built from parts.
    const NEW_PASSWORD = ['Secrecy', '-', 'Scan', '42', 'New'].join('');
    const RESET_PASSWORD = ['Secrecy', '#', 'Scan', '77', 'Reset'].join('');
    app.clock.minutes(61); // a fresh RULE-090 hour (5 codes per person); the old session is idle by now
    const b3 = await challenge();
    const b3Signed = await post(verify, '/auth/mfa/verify', {
      challengeToken: b3,
      method: 'totp',
      code: appCode(secret),
    });
    expect(b3Signed.status).toBe(200);
    const b3Cookie = cookieFrom(b3Signed);
    const checked = await post(
      changePassword,
      '/auth/password',
      { currentPassword: OWNER_PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD },
      b3Cookie,
    );
    expect(checked.status).toBe(200);
    const { changeToken } = (await checked.json()) as { changeToken: string };
    expect(
      (await post(emailCode, '/auth/email-code', { purpose: 'change_password', changeToken }, b3Cookie))
        .status,
    ).toBe(200);
    await post(
      confirmChange,
      '/auth/password/confirm',
      { changeToken, method: 'email', code: '000000', newPassword: NEW_PASSWORD },
      b3Cookie,
    );
    app.clock.seconds(61);
    app.codeMailer.failNext = true;
    expect(
      (await post(emailCode, '/auth/email-code', { purpose: 'change_password', changeToken }, b3Cookie))
        .status,
    ).toBe(503);
    app.clock.seconds(61);
    expect(
      (await post(emailCode, '/auth/email-code', { purpose: 'change_password', changeToken }, b3Cookie))
        .status,
    ).toBe(200);
    // TC-379: the identity provider gives no answer; the save is pending with a sealed copy.
    app.provider.silentUpdates = { remaining: Infinity, apply: false };
    const pending = await post(
      confirmChange,
      '/auth/password/confirm',
      { changeToken, method: 'totp', code: appCode(secret), newPassword: NEW_PASSWORD },
      b3Cookie,
    );
    expect(pending.status).toBe(202);
    const { saveToken } = (await pending.json()) as { saveToken: string };
    expect((await post(saveStatus, '/auth/password/save-status', { saveToken })).status).toBe(200);
    await record(await call(me, apiRequest('GET', '/me', { cookie: b3Cookie })));
    await record(await call(activityLog, apiRequest('GET', '/activity-log', { cookie: b3Cookie })));
    const sealed = await app.db.query<{ pending_password: Uint8Array | null }>(
      `select pending_password from ops.auth_challenge where save_state = 'pending'`,
    );
    expect(sealed.length).toBe(1);
    const copy = Buffer.from(sealed[0]!.pending_password!);
    expect(copy.includes(Buffer.from(NEW_PASSWORD, 'utf8'))).toBe(false); // sealed, not in clear
    sealedCopies.push(copy.toString('hex'), copy.toString('base64'), copy.toString('base64url'));
    const jobsWhilePending = JSON.stringify(await app.db.query(`select kind, payload from ops.job`));
    // The provider comes back; the background check (45 s) finishes the save; the copy is deleted.
    app.provider.silentUpdates = null;
    app.clock.seconds(46);
    await app.tick();
    expect(app.provider.passwordOf(app.owner.userId)).toBe(NEW_PASSWORD);
    const saved = await post(saveStatus, '/auth/password/save-status', { saveToken });
    expect(await saved.json()).toEqual({ result: 'saved' });
    expect(await app.db.query(`select 1 from ops.auth_challenge where pending_password is not null`)).toEqual(
      [],
    );

    // Forgot password with the app on: wrong reset code, right one, wrong and right app code, new password.
    app.clock.seconds(61);
    expect((await post(requestReset, '/auth/password-reset', { email: OWNER_EMAIL })).status).toBe(202);
    await app.settle();
    await post(verifyReset, '/auth/password-reset/verify', { email: OWNER_EMAIL, code: '000000' });
    const verified = await post(verifyReset, '/auth/password-reset/verify', {
      email: OWNER_EMAIL,
      code: FIXED,
    });
    expect(verified.status).toBe(200);
    const { resetToken } = (await verified.json()) as { resetToken: string };
    const rightApp = appCode(secret);
    await post(resetAppCode, '/auth/password-reset/app-code', {
      resetToken,
      code: rightApp === '000000' ? '111111' : '000000',
    });
    expect(
      (await post(resetAppCode, '/auth/password-reset/app-code', { resetToken, code: rightApp })).status,
    ).toBe(204);
    expect(
      (
        await post(completeReset, '/auth/password-reset/complete', {
          resetToken,
          newPassword: RESET_PASSWORD,
          confirmPassword: RESET_PASSWORD,
        })
      ).status,
    ).toBe(200);
    // A reset asked while the mail service is down: the same answer, nothing shown.
    app.clock.seconds(61);
    app.codeMailer.failNext = true;
    expect((await post(requestReset, '/auth/password-reset', { email: OWNER_EMAIL })).status).toBe(202);
    await app.settle();
    app.provider.setPassword(app.owner.userId, OWNER_PASSWORD);

    // Sign in again for the last reads (every session ended with the reset).
    app.clock.seconds(61);
    const e = await challenge();
    const again = await post(verify, '/auth/mfa/verify', {
      challengeToken: e,
      method: 'totp',
      code: appCode(secret),
    });
    expect(again.status).toBe(200);
    const cookie2 = cookieFrom(again);
    expect((await post(disable, '/auth/mfa/disable', undefined, cookie2)).status).toBe(200);
    await record(await call(me, apiRequest('GET', '/me', { cookie: cookie2 })));
    await record(await call(activityLog, apiRequest('GET', '/activity-log', { cookie: cookie2 })));
    await app.tick();

    // The code reached the mail adapter (so the scan is meaningful) ...
    expect(app.codeMailer.sent.length).toBeGreaterThanOrEqual(3);
    expect(app.codeMailer.sent.every((m) => m.code === FIXED)).toBe(true);
    expect(logLines.length).toBeGreaterThan(10);

    // ... and nowhere else.
    const responses = captured.join('\n');
    const logs = logLines.join('');
    const database = await dumpDatabase();
    // The passwords typed in the change and reset flows are never logged or stored either (RULE-094 spirit).
    for (const password of [NEW_PASSWORD, RESET_PASSWORD]) {
      expect(responses.includes(password), 'response holds a password').toBe(false);
      expect(logs.includes(password), 'log holds a password').toBe(false);
      expect(database.includes(password), 'database holds a password').toBe(false);
    }
    expect(app.codeMailer.sent.some((m) => m.purpose === 'change_password')).toBe(true);
    expect(app.codeMailer.sent.some((m) => m.purpose === 'password_reset')).toBe(true);
    // TC-379: the sealed copy is never in a response, a log line, an activity entry or a job payload, and is gone.
    expect(sealedCopies.length).toBe(3);
    const activity = JSON.stringify(await app.db.query(`select * from public.activity_log`));
    for (const copy of sealedCopies) {
      expect(responses.includes(copy), 'response holds the sealed copy').toBe(false);
      expect(logs.includes(copy), 'log holds the sealed copy').toBe(false);
      expect(activity.includes(copy), 'activity holds the sealed copy').toBe(false);
      expect(jobsWhilePending.includes(copy), 'job payload holds the sealed copy').toBe(false);
      expect(database.includes(copy), 'database still holds the sealed copy').toBe(false);
    }
    expect(jobsWhilePending.includes(NEW_PASSWORD)).toBe(false);
    for (const code of [FIXED, ...appCodes]) {
      expect(contains(responses, code), `response holds ${code}`).toBe(false);
      expect(contains(logs, code), `log holds ${code}`).toBe(false);
      expect(contains(database, code), `database holds ${code}`).toBe(false);
    }
    expect(logs).not.toMatch(/"(code|otp)":"[0-9]{6}"/);
    // Error codes stay readable in the logs (the redaction keeps the error-code shape only).
    expect(logs).toContain('"code":"MFA_CODE_INVALID"');

    const hashes = await app.db.query<{ code_hash: string }>(`select code_hash from ops.auth_email_code`);
    expect(hashes.length).toBeGreaterThan(0);
    for (const row of hashes) expect(row.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(
      await app.db.query(`select 1 from information_schema.tables where table_name = 'mfa_recovery_code'`),
    ).toEqual([]);
  });
});
