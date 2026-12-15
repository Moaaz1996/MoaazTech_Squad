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
 * the database holds a 64-hex keyed hash. Change password and forgot password join this scan in slice B3.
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
    expect((await post(disable, '/auth/mfa/disable', undefined, cookie)).status).toBe(200);
    await record(await call(me, apiRequest('GET', '/me', { cookie })));
    await record(await call(activityLog, apiRequest('GET', '/activity-log', { cookie })));
    await app.tick();

    // The code reached the mail adapter (so the scan is meaningful) ...
    expect(app.codeMailer.sent.length).toBeGreaterThanOrEqual(3);
    expect(app.codeMailer.sent.every((m) => m.code === FIXED)).toBe(true);
    expect(logLines.length).toBeGreaterThan(10);

    // ... and nowhere else.
    const responses = captured.join('\n');
    const logs = logLines.join('');
    const database = await dumpDatabase();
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
