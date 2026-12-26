import { Writable } from 'node:stream';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as activityLog } from '@/app/api/v1/activity-log/route';
import { GET as codesLeft, POST as newCodes } from '@/app/api/v1/auth/mfa/backup-codes/route';
import { POST as disable } from '@/app/api/v1/auth/mfa/disable/route';
import { POST as enable } from '@/app/api/v1/auth/mfa/enable/route';
import { POST as confirmEnable } from '@/app/api/v1/auth/mfa/enable/confirm/route';
import { POST as verify } from '@/app/api/v1/auth/mfa/verify/route';
import { POST as changePassword } from '@/app/api/v1/auth/password/route';
import { POST as confirmChange } from '@/app/api/v1/auth/password/confirm/route';
import { POST as requestReset } from '@/app/api/v1/auth/password-reset/route';
import { POST as resetAppCode } from '@/app/api/v1/auth/password-reset/app-code/route';
import { POST as completeReset } from '@/app/api/v1/auth/password-reset/complete/route';
import { POST as verifyReset } from '@/app/api/v1/auth/password-reset/verify/route';
import { POST as reauthenticate } from '@/app/api/v1/auth/reauthenticate/route';
import { setContainerForTests } from '@/app/_server/container';
import { newBackupCodes } from '@/lib/backup-codes';
import { messagesFor } from '@/lib/i18n/messages';
import { createLogger, logger } from '@/lib/logger';

import { contractErrors } from '../support/openapi';
import { secretFromUri, totp } from '../support/totp';
import {
  apiRequest,
  call,
  cookieFrom,
  createTestApp,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  passwordStep,
  signInOwnerByEmail,
  type TestApp,
} from './support/app';

/**
 * DEF-043 (US-133, FR-150, RULE-136, EC-245..EC-247, EC-250): backup codes of a customer login. API-119, API-117, API-219,
 * API-220, and `method: backup_code` at API-003, API-007, API-124 and API-127. TC-486..TC-491 and TC-495, customer side.
 */

let app: TestApp;
let cookie: string;
let codes: string[];
const NEW_PASSWORD = ['Backup', '-', 'Code', '42', 'New'].join('');
const logLines: string[] = [];
const answers: string[] = [];
/** Every code that was ever shown in this file (TC-491). */
const shown = new Set<string>();

type Json = Record<string, unknown>;

async function send(
  handler: Parameters<typeof call>[0],
  path: string,
  body?: unknown,
  options: { cookie?: string; reauthToken?: string; ip?: string } = {},
): Promise<{ status: number; body: Json; res: Response }> {
  const res = await call(
    handler,
    apiRequest('POST', path, {
      body,
      cookie: options.cookie,
      csrf: options.cookie !== undefined,
      ip: options.ip,
      ...(options.reauthToken ? { headers: { 'X-Reauth-Token': options.reauthToken } } : {}),
    }),
  );
  app.clock.seconds(1); // no two activity entries share a time
  const text = await res.clone().text();
  answers.push(`${path} ${res.status} ${text}`);
  return { status: res.status, body: text ? (JSON.parse(text) as Json) : {}, res };
}

const status = async () =>
  (await (await call(codesLeft, apiRequest('GET', '/auth/mfa/backup-codes', { cookie }))).json()) as Json & {
    remaining: number;
  };

const rows = () =>
  app.db.query<{ set_id: string; code_hash: string; used_at: Date | null }>(
    `select set_id, code_hash, used_at from identity.mfa_backup_code where user_id = $1`,
    [app.owner.userId],
  );

async function events(event: string): Promise<Json[]> {
  const found = await app.db.query<{ metadata: Json }>(
    `select metadata from public.activity_log where event = $1 order by created_at, id`,
    [event],
  );
  return found.map((r) => r.metadata);
}

/** The switch: on, with the first app code. */
async function turnOn(): Promise<{ secret: string; codes: string[]; res: Response; body: Json }> {
  const started = (await send(enable, '/auth/mfa/enable', undefined, { cookie })).body;
  const secret = secretFromUri(String(started.otpauthUri));
  const done = await send(
    confirmEnable,
    '/auth/mfa/enable/confirm',
    {
      challengeToken: started.challengeToken,
      factorId: started.factorId,
      code: totp(secret, app.clock.now()),
    },
    { cookie },
  );
  expect(done.status).toBe(200);
  const set = done.body.backupCodes as { codes: string[] };
  for (const code of set.codes) shown.add(code);
  return { secret, codes: set.codes, res: done.res, body: done.body };
}

const turnOff = async () =>
  expect((await send(disable, '/auth/mfa/disable', undefined, { cookie })).status).toBe(200);

async function signInWith(code: string, method = 'backup_code', ip?: string) {
  const { challengeToken } = (await passwordStep(app, ip)) as { challengeToken: string };
  return send(verify, '/auth/mfa/verify', { challengeToken, method, code }, { ip });
}

const reauthWith = (code: string, method = 'backup_code') =>
  send(reauthenticate, '/auth/reauthenticate', { password: OWNER_PASSWORD, method, code }, { cookie });

beforeAll(async () => {
  app = await createTestApp();
  const capture = createLogger(
    new Writable({
      write(chunk: Buffer, _enc, done) {
        logLines.push(chunk.toString('utf8'));
        done();
      },
    }),
  );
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

beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  for (const table of [
    'ops.login_attempt',
    'ops.auth_lockout',
    'ops.rate_limit_bucket',
    'ops.auth_email_code',
    'ops.auth_challenge',
    'identity.mfa_backup_code',
  ])
    await app.db.query(`delete from ${table}`);
  await app.db.query(`update identity.login set totp_enabled = false where user_id = $1`, [app.owner.userId]);
  app.provider.users.get(app.owner.userId)!.factors = [];
  app.email.reset();
  app.clock.minutes(1);
  cookie = await signInOwnerByEmail(app);
  ({ codes } = await turnOn());
});

describe('US-133 TC-486 the codes are shown once', () => {
  it('ten codes with the switch-on; afterwards only the count; keyed hashes in the database', async () => {
    await turnOff();
    const { body, res, codes: set } = await turnOn();
    expect(contractErrors('AuthenticatorState', body)).toEqual([]);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(new Set(set).size).toBe(10);

    const left = await status();
    expect(contractErrors('BackupCodeStatus', left)).toEqual([]);
    expect(left).toMatchObject({
      authenticatorAppEnabled: true,
      remaining: 10,
      total: 10,
      lowWarning: false,
    });
    expect(JSON.stringify(left)).not.toContain(set[0]);

    const stored = await rows();
    expect(stored).toHaveLength(10);
    expect(new Set(stored.map((r) => r.set_id)).size).toBe(1);
    expect(stored.every((r) => /^[0-9a-f]{64}$/.test(r.code_hash))).toBe(true);
    expect((await events('mfa_backup_codes_created')).at(-1)).toEqual({ reason: 'enrolled' });
  });

  it('EC-246 an app that was on before the codes existed: none left, and the page asks for a set', async () => {
    await app.db.query(`delete from identity.mfa_backup_code`);
    expect(await status()).toMatchObject({ remaining: 0, createdAt: null, lowWarning: true });
    expect((await signInWith(codes[0]!)).status).toBe(401);
  });
});

describe('US-133 TC-487 a code signs in and re-authenticates once, with an alert e-mail', () => {
  it('sign-in as typed (lower case, no dash), then re-authentication; the count goes down', async () => {
    const signed = await signInWith(codes[0]!.toLowerCase().replace('-', ''));
    expect(signed.status).toBe(200);
    expect(cookieFrom(signed.res)).toBeTruthy();
    expect((await events('sign_in')).at(-1)).toEqual({ method: 'backup_code' });
    expect((await events('mfa_backup_code_used')).at(-1)).toEqual({ codesLeft: 9 });
    expect(await status()).toMatchObject({ remaining: 9 });

    const confirmed = await reauthWith(codes[1]!);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.reauthToken).toBeTruthy();
    expect(await status()).toMatchObject({ remaining: 8 });

    await app.settle();
    await app.tick();
    const text = JSON.stringify(app.email.sent);
    const { title } = messagesFor('en').notificationTemplates.backupCodeUsed;
    expect(app.email.sent.filter((m) => JSON.stringify(m).includes(title))).toHaveLength(2);
    expect(text).toContain('Codes left: 9.');
    expect(text).toContain('Codes left: 8.');
    for (const code of codes) expect(text).not.toContain(code);

    // The owner finds both in Security activity (API-105).
    const list = await call(
      activityLog,
      apiRequest('GET', '/activity-log?event=mfa_backup_code_used', { cookie }),
    );
    expect(list.status).toBe(200);
    expect(((await list.json()) as { items: Json[] }).items.length).toBeGreaterThanOrEqual(2);
  });

  it('EC-246 with 2 codes left the e-mail and the status ask for a new set', async () => {
    await app.db.query(
      `update identity.mfa_backup_code set used_at = now()
       where id in (select id from identity.mfa_backup_code where code_hash not in
         (select code_hash from identity.mfa_backup_code order by code_hash limit 3))`,
    );
    const open = new Set((await rows()).filter((r) => !r.used_at).map((r) => r.code_hash));
    expect(open.size).toBe(3);
    let used = 0;
    for (const code of codes) {
      app.clock.minutes(16); // a fresh lockout window after the used ones
      if ((await signInWith(code)).status === 200) {
        used += 1;
        break;
      }
    }
    expect(used).toBe(1);
    await app.settle();
    await app.tick();
    expect(JSON.stringify(app.email.sent)).toContain('Only a few codes are left');
  });
});

describe('US-133 TC-488 a wrong, used or old code is refused and counted', () => {
  it('EC-245 a used code, an unknown code and five wrong ones lock the sign-in', async () => {
    expect((await signInWith(codes[0]!)).status).toBe(200);
    const again = await signInWith(codes[0]!);
    expect(again.status).toBe(401);
    expect(again.body.code).toBe('MFA_CODE_INVALID');
    for (const code of newBackupCodes().slice(0, 4)) expect((await signInWith(code)).status).toBe(401);
    await expect(passwordStep(app)).rejects.toThrow('423');
    expect((await events('lockout')).length).toBeGreaterThan(0);
  });

  it('EC-245 two sign-ins with the same code at the same moment: one wins', async () => {
    const steps = [await passwordStep(app), await passwordStep(app)];
    const results = await Promise.all(
      steps.map((s, i) =>
        send(
          verify,
          '/auth/mfa/verify',
          { challengeToken: s.challengeToken, method: 'backup_code', code: codes[0] },
          { ip: `198.51.100.${i + 1}` },
        ),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('a backup code never confirms a new app, and always needs the six digits of the app', async () => {
    await turnOff();
    const started = (await send(enable, '/auth/mfa/enable', undefined, { cookie })).body;
    const { challengeToken, factorId } = started;
    const confirm = await send(
      confirmEnable,
      '/auth/mfa/enable/confirm',
      { challengeToken, factorId, code: codes[0] },
      { cookie },
    );
    expect(confirm.status).toBe(400);
  });
});

describe('US-133 TC-489 a new set needs password and code, and replaces the old one', () => {
  it('without a fresh confirmation 403; with it ten new codes; an old one is refused', async () => {
    const refused = await send(newCodes, '/auth/mfa/backup-codes', undefined, { cookie });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('REAUTH_REQUIRED');

    const { reauthToken } = (await reauthWith(codes[0]!)).body as { reauthToken: string };
    const made = await send(newCodes, '/auth/mfa/backup-codes', undefined, { cookie, reauthToken });
    expect(made.status).toBe(200);
    expect(contractErrors('BackupCodeSet', made.body)).toEqual([]);
    expect(made.res.headers.get('cache-control')).toContain('no-store');
    const fresh = made.body.codes as string[];
    for (const code of fresh) shown.add(code);
    expect(await status()).toMatchObject({ remaining: 10 });
    expect(await rows()).toHaveLength(10);
    expect((await events('mfa_backup_codes_created')).at(-1)).toEqual({ reason: 'regenerated' });

    expect((await signInWith(codes[1]!)).status).toBe(401);
    expect((await signInWith(fresh[0]!)).status).toBe(200);

    // The app off: no set to make (409).
    await turnOff();
    const off = await send(newCodes, '/auth/mfa/backup-codes', undefined, { cookie, reauthToken });
    expect(off.status).toBe(409);
    expect(await status()).toMatchObject({ authenticatorAppEnabled: false, remaining: 0, lowWarning: false });
  });
});

describe('TC-490 TC-495 the codes go with the app (EC-247, EC-250)', () => {
  it('switching off deletes them; on again gives a new secret and a new set', async () => {
    await turnOff();
    expect(await rows()).toEqual([]);
    const next = await turnOn();
    expect(next.codes.filter((c) => codes.includes(c))).toEqual([]);
    expect((await signInWith(codes[0]!)).status).toBe(401);
  });

  it('EC-119 the repair to off deletes them too', async () => {
    app.provider.users.get(app.owner.userId)!.factors = [];
    app.clock.seconds(61);
    expect(await passwordStep(app)).toMatchObject({ methods: ['email'] });
    expect(await rows()).toEqual([]);
  });
});

describe('US-133 a lost phone: the password (API-124, API-127)', () => {
  it('RULE-095 forgot password: the e-mailed code and a backup code, no app needed', async () => {
    app.clock.seconds(61);
    expect((await send(requestReset, '/auth/password-reset', { email: OWNER_EMAIL })).status).toBe(202);
    await app.settle();
    const step = await send(verifyReset, '/auth/password-reset/verify', {
      email: OWNER_EMAIL,
      code: app.codeMailer.last('password_reset'),
    });
    expect(step.body.appCodeRequired).toBe(true);
    const { resetToken } = step.body;
    const path = '/auth/password-reset/app-code';
    const wrong = newBackupCodes()[0];
    expect((await send(resetAppCode, path, { resetToken, method: 'backup_code', code: wrong })).status).toBe(
      401,
    );
    expect(await status()).toMatchObject({ remaining: 10 });
    expect(
      (await send(resetAppCode, path, { resetToken, method: 'backup_code', code: codes[0] })).status,
    ).toBe(204);
    expect(await rows().then((r) => r.filter((x) => x.used_at).length)).toBe(1);
    const done = await send(completeReset, '/auth/password-reset/complete', {
      resetToken,
      newPassword: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });
    expect(done.status).toBe(200);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(NEW_PASSWORD);
    app.provider.users.get(app.owner.userId)!.password = OWNER_PASSWORD;
  });

  it('RULE-092 change password with a backup code; a used one is refused', async () => {
    expect((await reauthWith(codes[0]!)).status).toBe(200);
    const started = await send(
      changePassword,
      '/auth/password',
      { currentPassword: OWNER_PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD },
      { cookie },
    );
    expect(started.status).toBe(200);
    const confirm = (code: string) =>
      send(
        confirmChange,
        '/auth/password/confirm',
        {
          changeToken: started.body.changeToken,
          method: 'backup_code',
          code,
          newPassword: NEW_PASSWORD,
        },
        { cookie },
      );
    expect((await confirm(codes[0]!)).status).toBe(401);
    expect((await confirm(codes[1]!)).status).toBe(200);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(NEW_PASSWORD);
    app.provider.users.get(app.owner.userId)!.password = OWNER_PASSWORD;
  });
});

it('TC-491 no code in any log line, table or other answer', async () => {
  const tables = await app.db.query<{ name: string }>(
    `select format('%I.%I', table_schema, table_name) as name from information_schema.tables
     where table_schema in ('public', 'ops', 'identity', 'platform') and table_type = 'BASE TABLE'`,
  );
  let dump = logLines.join('\n');
  for (const { name } of tables) dump += JSON.stringify(await app.db.query(`select * from ${name}`));
  const others = answers.filter((a) => !/^\/auth\/mfa\/(enable\/confirm|backup-codes) 200 /.test(a));
  const everything = `${dump}\n${others.join('\n')}`.toUpperCase();
  expect(shown.size).toBeGreaterThan(20);
  expect(logLines.length).toBeGreaterThan(0);
  for (const code of shown) {
    expect(everything).not.toContain(code);
    expect(everything).not.toContain(code.replace('-', ''));
  }
});
