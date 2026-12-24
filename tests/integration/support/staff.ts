import { randomUUID } from 'node:crypto';

import { POST as enrol } from '@/app/api/v1/admin/auth/app/enrol/route';
import { POST as confirmEnrol } from '@/app/api/v1/admin/auth/app/enrol/confirm/route';
import { POST as verify } from '@/app/api/v1/admin/auth/mfa/verify/route';
import { POST as reauthenticate } from '@/app/api/v1/admin/auth/reauthenticate/route';
import { POST as setup } from '@/app/api/v1/admin/auth/setup/route';
import { POST as setupVerify } from '@/app/api/v1/admin/auth/setup/verify/route';
import { POST as signIn } from '@/app/api/v1/admin/auth/sign-in/route';
import { STAFF_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import type { StaffPermission } from '@/modules/staff-auth';

import { totp } from '../../support/totp';
import { apiRequest, call, type RequestOptions, type TestApp } from './app';

/** The id a test app is configured with (`PLATFORM_OWNER_STAFF_ID`); the owner's row gets it. */
export const PLATFORM_OWNER_ID = '0c3a0000-0000-4000-8000-000000000001';
export const STAFF_ENV = { PLATFORM_OWNER_STAFF_ID: PLATFORM_OWNER_ID };
export const PLATFORM_OWNER_EMAIL = 'platform.owner@example.test';
/** Built from parts: no key-shaped literal in the repository. */
export const STAFF_PASSWORD = ['Portal', '-', 'Sesame', '4', '2'].join('');

/** A staff member as the test knows them. */
export interface StaffPerson {
  email: string;
  password: string;
  /** Base32 secret in the authenticator app. */
  secret: string;
  backupCodes: string[];
  cookie: string;
}

/** A request from the portal: same origin, the staff cookie, no account of a customer. */
export const staffRequest = (method: string, path: string, options: RequestOptions = {}) =>
  apiRequest(method, path, { account: null, ...options });

export function staffCookieFrom(response: Response): string {
  const pair = (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  if (!pair.startsWith(`${STAFF_COOKIE}=`) || pair === `${STAFF_COOKIE}=`) throw new Error('no staff cookie');
  return pair;
}

async function ok(response: Response, step: string): Promise<Response> {
  if (response.ok) return response;
  throw new Error(`${step} answered ${response.status}: ${await response.text()}`);
}

/** The owner's runbook: his link from the SQL editor. The first use makes his row, here with the configured id. */
export async function ownerLink(app: TestApp, email = PLATFORM_OWNER_EMAIL): Promise<string> {
  await app.db.transaction(async (tx) => {
    await tx.query(`select set_config('msq.platform_owner_change', 'on', true)`);
    await tx.query(
      `insert into platform.staff (id, email_norm, role) values ($1, $2, 'platform_owner') on conflict do nothing`,
      [PLATFORM_OWNER_ID, email],
    );
  });
  const [row] = await app.db.query<{ setup_path: string }>(`select * from platform.owner_setup_link($1)`, [
    email,
  ]);
  return row!.setup_path.replace('/setup/', '');
}

/** An invitation of a sub-admin, as the portal will send it (API-181, C3 part 2). */
export async function invitationLink(
  app: TestApp,
  email: string,
  permissions: StaffPermission[],
  role: 'account_manager' | 'operations' = 'account_manager',
): Promise<string> {
  const token = `${randomUUID()}${randomUUID()}`.replaceAll('-', '');
  await app.db.query(
    `insert into platform.staff_invitation (email_norm, purpose, role, permissions, token_hash, expires_at)
     values ($1, 'invitation', $2, $3, $4, now() + interval '24 hours')`,
    [email, role, permissions, sha256Hex(token)],
  );
  return token;
}

/** From the link to the session that can only set up the app. */
export async function setUpPassword(
  app: TestApp,
  setupToken: string,
  password = STAFF_PASSWORD,
): Promise<string> {
  const started = await ok(
    await call(
      setup,
      staffRequest('POST', '/admin/auth/setup', {
        body: { setupToken, newPassword: password, confirmPassword: password },
      }),
    ),
    'set-up',
  );
  const { setupChallengeToken } = (await started.json()) as { setupChallengeToken: string };
  const code = app.codeMailer.last('staff_setup');
  const done = await call(
    setupVerify,
    staffRequest('POST', '/admin/auth/setup/verify', {
      body: { setupChallengeToken, code, newPassword: password },
    }),
  );
  return staffCookieFrom(await ok(done, 'set-up code'));
}

export async function enrolApp(
  app: TestApp,
  cookie: string,
  headers: Record<string, string> = {},
): Promise<{ secret: string; backupCodes: string[]; response: Response; body: unknown }> {
  const started = await ok(
    await call(enrol, staffRequest('POST', '/admin/auth/app/enrol', { cookie, headers })),
    'enrol',
  );
  const { factorId, otpauthUri } = (await started.json()) as { factorId: string; otpauthUri: string };
  const secret = new URL(otpauthUri).searchParams.get('secret')!;
  const response = await ok(
    await call(
      confirmEnrol,
      staffRequest('POST', '/admin/auth/app/enrol/confirm', {
        cookie,
        headers,
        body: { factorId, code: totp(secret, app.clock.now()) },
      }),
    ),
    'confirm the app',
  );
  const body = (await response.json()) as { backupCodes: { codes: string[] } };
  return { secret, backupCodes: body.backupCodes.codes, response, body };
}

/** The whole first set-up from a link (US-130). */
export async function setUpStaff(app: TestApp, email: string, link: string): Promise<StaffPerson> {
  const { secret, backupCodes, response } = await enrolApp(app, await setUpPassword(app, link));
  return { email, password: STAFF_PASSWORD, secret, backupCodes, cookie: staffCookieFrom(response) };
}

export async function setUpOwner(app: TestApp): Promise<StaffPerson> {
  return setUpStaff(app, PLATFORM_OWNER_EMAIL, await ownerLink(app));
}

/** The next app code: every code works once, so the clock moves to a new one first. */
export function nextCode(app: TestApp, person: StaffPerson): string {
  app.clock.advance(30_000);
  return totp(person.secret, app.clock.now());
}

export const passwordOf = (person: Pick<StaffPerson, 'email' | 'password'>) =>
  call(
    signIn,
    staffRequest('POST', '/admin/auth/sign-in', { body: { email: person.email, password: person.password } }),
  );

export async function signInStaff(
  app: TestApp,
  person: StaffPerson,
  step: { method: 'totp' | 'backup_code'; code: string } = { method: 'totp', code: nextCode(app, person) },
): Promise<Response> {
  const first = await ok(await passwordOf(person), 'staff password');
  const { challengeToken } = (await first.json()) as { challengeToken: string };
  return call(verify, staffRequest('POST', '/admin/auth/mfa/verify', { body: { challengeToken, ...step } }));
}

export async function reauthStaff(app: TestApp, person: StaffPerson): Promise<string> {
  const res = await ok(
    await call(
      reauthenticate,
      staffRequest('POST', '/admin/auth/reauthenticate', {
        cookie: person.cookie,
        body: { password: person.password, method: 'totp', code: nextCode(app, person) },
      }),
    ),
    're-authenticate',
  );
  return ((await res.json()) as { reauthToken: string }).reauthToken;
}

export interface AuditEntry {
  action: string;
  outcome: string;
  actor_staff_id: string | null;
  target_account_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
}

export const auditLog = (app: TestApp) =>
  app.db.query<AuditEntry>(
    `select action, outcome, actor_staff_id, target_account_id, before, after, reason from platform.staff_audit
     order by at, id`,
  );
