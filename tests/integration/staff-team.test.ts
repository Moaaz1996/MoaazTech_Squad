import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listAccounts } from '@/app/api/v1/admin/accounts/route';
import { GET as readAudit } from '@/app/api/v1/admin/audit-log/route';
import { POST as changePassword } from '@/app/api/v1/admin/auth/password/route';
import { GET as getMe } from '@/app/api/v1/admin/me/route';
import { POST as resetApp } from '@/app/api/v1/admin/staff/[staffId]/authenticator-reset/route';
import { DELETE as removeStaff, PATCH as changeStaff } from '@/app/api/v1/admin/staff/[staffId]/route';
import { GET as listStaff, POST as invite } from '@/app/api/v1/admin/staff/route';

import { contractErrors } from '../support/openapi';
import { APP_ORIGIN, call, createTestApp, type TestApp } from './support/app';
import {
  auditLog,
  invitationLink,
  passwordOf,
  PLATFORM_OWNER_ID,
  reauthStaff,
  setUpOwner,
  setUpStaff,
  signInStaff,
  STAFF_ENV,
  staffRequest,
  type StaffPerson,
} from './support/staff';

/** CR-020 C3 (US-117, US-131, US-135; RULE-115, RULE-117, RULE-134, RULE-137): sub-admins, audit log and staff passwords. */

type Body = Record<string, unknown>;
interface Member {
  staffId: string | null;
  email: string;
  status: string;
  role: string;
  permissions: string[];
}
const json = async <T = Body>(res: Response) => (await res.json()) as T;
const refusal = async (res: Response) => `${res.status} ${(await json(res)).code as string}`;

let app: TestApp;
let owner: StaffPerson;
let proof: string;

beforeAll(async () => {
  app = await createTestApp({
    ...STAFF_ENV,
    APP_HOST: 'app.squad.test',
    ADMIN_HOST: new URL(APP_ORIGIN).host,
  });
  owner = await setUpOwner(app);
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  await app.db.query('delete from platform.staff_lockout');
  proof = await reauthStaff(app, owner);
  app.codeMailer.service.length = 0;
});

interface Options {
  cookie?: string;
  token?: string | null;
  body?: Body;
}
/** As the platform owner with a fresh confirmation, unless the test says otherwise. */
function send(
  handler: Parameters<typeof call>[0],
  method: string,
  path: string,
  { cookie = owner.cookie, token = proof, body }: Options = {},
  staffId?: string,
) {
  const headers: Record<string, string> = token ? { 'x-reauth-token': token } : {};
  const params = staffId ? { staffId } : undefined;
  return call(handler, staffRequest(method, path, { cookie, headers, body }), params);
}
const staffPath = (id: string) => `/admin/staff/${id}`;
const team = async () =>
  (await json<{ items: Member[] }>(await send(listStaff, 'GET', '/admin/staff'))).items;
const inviteAs = (body: Body, options: Options = {}) =>
  send(invite, 'POST', '/admin/staff', { ...options, body: { reason: 'new colleague', ...body } });
const linkOf = () => {
  const url = app.codeMailer.service.at(-1)?.link?.url ?? '';
  expect(url.startsWith(`${APP_ORIGIN}/en/setup/`)).toBe(true);
  return url.split('/').at(-1)!;
};
const works = async (person: StaffPerson) =>
  (await call(getMe, staffRequest('GET', '/admin/me', { cookie: person.cookie }))).status === 200;

async function subAdmin(email: string, body: Body = { role: 'account_manager' }) {
  const res = await inviteAs({ email, ...body });
  if (res.status !== 201) throw new Error(await res.text());
  const person = await setUpStaff(app, email, linkOf());
  const { staffId } = (await team()).find((m) => m.email === email)!;
  return { person, staffId: staffId! };
}

describe('US-117 the platform owner manages sub-admins (RULE-115)', () => {
  it('TC-436 invites by a one-time link that only the e-mail holds; the role gives its usual permissions', async () => {
    const res = await inviteAs({ email: ' Mona.Staff@Example.test ', role: 'operations' });
    expect(res.status).toBe(201);
    const invited = await json(res);
    expect(contractErrors('StaffMember', invited)).toEqual([]);
    expect(invited).toMatchObject({ staffId: null, email: 'mona.staff@example.test', status: 'invited' });
    const token = linkOf();
    expect(JSON.stringify(invited)).not.toContain(token);
    const [entry] = (await auditLog(app)).filter((e) => e.action === 'staff.invite');
    expect(entry).toMatchObject({ actor_staff_id: PLATFORM_OWNER_ID, reason: 'new colleague' });
    expect(JSON.stringify(entry)).not.toMatch(/mona\.staff/u);

    // Again: only the newest link works.
    await inviteAs({ email: 'mona.staff@example.test', role: 'operations' });
    await expect(setUpStaff(app, 'mona.staff@example.test', token)).rejects.toThrow('410');
    const mona = await setUpStaff(app, 'mona.staff@example.test', linkOf());
    expect((await team()).map((m) => [m.email, m.status])).toContainEqual([
      'mona.staff@example.test',
      'active',
    ]);
    expect((await team()).find((m) => m.email === mona.email)?.permissions).toEqual([
      'accounts.view',
      'usage.view',
      'errors.view',
      'catalogue.manage',
    ]);
    expect(await refusal(await inviteAs({ email: mona.email, role: 'operations' }))).toBe('409 CONFLICT');
  });

  it('TC-436 EC-205 needs the platform owner, a reason, and password and code again; a refusal is written down', async () => {
    const { person } = await subAdmin('ali.staff@example.test');
    const body = { email: 'x@example.test', role: 'operations' };
    expect(await refusal(await inviteAs(body, { cookie: person.cookie }))).toBe('403 FORBIDDEN');
    expect(await refusal(await inviteAs(body, { token: null }))).toBe('403 REAUTH_REQUIRED');
    expect(await refusal(await inviteAs({ ...body, reason: ' ' }))).toBe('422 REASON_REQUIRED');
    expect(await refusal(await inviteAs({ ...body, role: 'platform_owner' }))).toBe('400 VALIDATION_FAILED');
    expect(await refusal(await inviteAs({ ...body, permissions: ['knowledge.view'] }))).toBe(
      '400 VALIDATION_FAILED',
    );
    for (const [handler, path] of [
      [listStaff, '/admin/staff'],
      [readAudit, '/admin/audit-log'],
    ] as const)
      expect(await refusal(await send(handler, 'GET', path, { cookie: person.cookie }))).toBe(
        '403 FORBIDDEN',
      );
    const refused = (await auditLog(app))
      .filter((e) => e.outcome === 'refused')
      .map((e) => (e.after as { permission: string }).permission);
    // The clock of the test stands still, so entries of one moment have no order.
    expect(refused.sort()).toEqual(['audit.view', 'staff.manage', 'staff.manage']);
    expect((await team()).some((m) => m.email === 'x@example.test')).toBe(false);
  });

  it('TC-436 other permissions count at once and end the sessions; the role alone brings its own', async () => {
    const { person, staffId } = await subAdmin('sami.staff@example.test');
    const patch = (body: Body) =>
      send(changeStaff, 'PATCH', staffPath(staffId), { body: { reason: 'new task', ...body } }, staffId);
    const same = await patch({ role: 'account_manager' });
    expect(same.status).toBe(200);
    expect(await works(person)).toBe(true); // nothing changed
    const res = await patch({ permissions: ['usage.view', 'members.view'] });
    const changed = await json(res);
    expect(contractErrors('StaffMember', changed)).toEqual([]);
    expect(changed.permissions).toEqual(['members.view', 'usage.view']);
    expect(await works(person)).toBe(false);
    const again = await signInStaff(app, person, { method: 'backup_code', code: person.backupCodes[0]! });
    const cookie = again.headers.get('set-cookie')!.split(';')[0]!;
    expect((await call(listAccounts, staffRequest('GET', '/admin/accounts', { cookie }))).status).toBe(403);
    expect((await json(await patch({ role: 'operations' }))).permissions).toContain('errors.view');
    const entries = (await auditLog(app)).filter((e) => e.action === 'staff.change');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      before: { role: 'account_manager' },
      after: { role: 'account_manager', permissions: ['members.view', 'usage.view'] },
      reason: 'new task',
    });
  });

  it('TC-437 EC-206 nobody changes, removes or resets the platform owner', async () => {
    const body = { reason: 'test' };
    const id = PLATFORM_OWNER_ID;
    for (const res of [
      await send(changeStaff, 'PATCH', staffPath(id), { body: { ...body, role: 'operations' } }, id),
      await send(removeStaff, 'DELETE', `${staffPath(id)}?reason=test`, {}, id),
      await send(resetApp, 'POST', `${staffPath(id)}/authenticator-reset`, { body }, id),
    ])
      expect(await refusal(res)).toBe('409 PLATFORM_OWNER_PROTECTED');
    expect(await works(owner)).toBe(true);
    const nobody = randomUUID();
    const res = await send(removeStaff, 'DELETE', `${staffPath(nobody)}?reason=test`, {}, nobody);
    expect(await refusal(res)).toBe('404 NOT_FOUND');
  });

  it('TC-436 a removed sub-admin is out at once, keeps no password or app, and can be invited again', async () => {
    const { person, staffId } = await subAdmin('huda.staff@example.test');
    const remove = (query: string) =>
      send(removeStaff, 'DELETE', `${staffPath(staffId)}${query}`, {}, staffId);
    expect(await refusal(await remove(''))).toBe('422 REASON_REQUIRED');
    expect((await remove('?reason=left')).status).toBe(204);
    expect(await works(person)).toBe(false);
    expect((await team()).some((m) => m.email === person.email)).toBe(false);
    for (const table of ['staff_credential', 'staff_totp_factor', 'staff_backup_code'])
      expect(await app.db.query(`select 1 from platform.${table} where staff_id = $1`, [staffId])).toEqual(
        [],
      );
    expect(await refusal(await remove('?reason=left'))).toBe('404 NOT_FOUND');
    const { staffId: sameId } = await subAdmin(person.email, { role: 'operations' });
    expect(sameId).toBe(staffId);
  });

  it('TC-479 the e-mail cannot be sent: nobody is invited and nothing is reset', async () => {
    const { person, staffId } = await subAdmin('nora.staff@example.test');
    app.codeMailer.down = true;
    try {
      const invited = await inviteAs({ email: 'y@example.test', role: 'operations' });
      expect(await refusal(invited)).toBe('503 SERVICE_UNAVAILABLE');
      const path = `${staffPath(staffId)}/authenticator-reset`;
      const reset = await send(resetApp, 'POST', path, { body: { reason: 'lost' } }, staffId);
      expect(await refusal(reset)).toBe('503 SERVICE_UNAVAILABLE');
    } finally {
      app.codeMailer.down = false;
    }
    expect((await team()).some((m) => m.email === 'y@example.test')).toBe(false);
    expect(await works(person)).toBe(true);
  });
});

describe('US-131 a sub-admin lost the app (RULE-134)', () => {
  it('TC-481 the reset ends app, codes and sessions; the new link sets up a new password and a new app', async () => {
    const { person, staffId } = await subAdmin('omar.staff@example.test');
    const path = `${staffPath(staffId)}/authenticator-reset`;
    const refused = await send(resetApp, 'POST', path, { body: { reason: 'lost' }, token: null }, staffId);
    expect(await refusal(refused)).toBe('403 REAUTH_REQUIRED');
    const res = await send(resetApp, 'POST', path, { body: { reason: 'lost phone' } }, staffId);
    const body = await json(res);
    expect(contractErrors('StaffMember', body)).toEqual([]);
    expect(body).toMatchObject({ staffId, status: 'app_pending' });
    expect(await works(person)).toBe(false);
    expect((await passwordOf(person)).url).toBeDefined();
    const again = await setUpStaff(app, person.email, linkOf());
    expect(again.secret).not.toBe(person.secret);
    expect(await works(again)).toBe(true);
    expect((await auditLog(app)).find((e) => e.action === 'staff.app_reset')?.reason).toBe('lost phone');
  });
});

describe('US-117 the staff audit log (RULE-117)', () => {
  it('TC-438 newest first, page by page, with names, and by person, action, outcome and time', async () => {
    const read = async (query = '') => {
      const res = await send(readAudit, 'GET', `/admin/audit-log${query}`);
      expect(res.status).toBe(200);
      return json<{ items: Body[]; nextCursor: string | null }>(res);
    };
    await app.db.query(`insert into platform.staff_audit (action, region) values ('staff.owner_link', 'eu')`);
    const all = await read('?limit=100');
    expect(contractErrors('AuditPage', all)).toEqual([]);
    const total = all.items.length;
    expect(total).toBeGreaterThan(5);
    const seen: unknown[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof read>> = await read(
        `?limit=4${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      );
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all.items.map((i) => i.id));
    const invites = await read('?action=staff.invite&limit=100');
    expect(invites.items.length).toBeGreaterThan(1);
    expect(invites.items.every((i) => i.action === 'staff.invite' && i.actorEmail === owner.email)).toBe(
      true,
    );
    const removed = (await read('?action=staff.remove')).items[0]!;
    expect(removed).toMatchObject({ targetEmail: 'huda.staff@example.test', reason: 'left' });
    expect((await read('?outcome=refused')).items.every((i) => i.outcome === 'refused')).toBe(true);
    expect((await read(`?actor=${randomUUID()}`)).items).toEqual([]);
    expect((await read(`?accountId=${app.owner.accountId}`)).items).toEqual([]);
    expect((await read('?to=2001-01-01T00:00:00Z')).items).toEqual([]);
    expect(await refusal(await send(readAudit, 'GET', '/admin/audit-log?cursor=x'))).toBe(
      '400 VALIDATION_FAILED',
    );
  });
});

describe('US-135 the own portal password (RULE-137)', () => {
  it('TC-496 needs a fresh confirmation and the password rules; other places are signed out, and an e-mail is sent', async () => {
    const link = await invitationLink(app, 'lina.staff@example.test', ['accounts.view']);
    const lina = await setUpStaff(app, 'lina.staff@example.test', link);
    const elsewhere = await signInStaff(app, lina, { method: 'backup_code', code: lina.backupCodes[0]! });
    const other = { ...lina, cookie: elsewhere.headers.get('set-cookie')!.split(';')[0]! };
    const token = await reauthStaff(app, lina);
    const next = ['Fresh', '-', 'Gate', '9', 'Key'].join('');
    const change = (newPassword: string, confirmPassword = newPassword, by: string | null = token) =>
      send(changePassword, 'POST', '/admin/auth/password', {
        cookie: lina.cookie,
        token: by,
        body: { newPassword, confirmPassword },
      });
    expect(await refusal(await change(next, next, null))).toBe('403 REAUTH_REQUIRED');
    const weak = await json(await change('short', 'other'));
    expect(weak).toMatchObject({ code: 'PASSWORD_TOO_WEAK' });
    expect(weak.reasons).toEqual(expect.arrayContaining(['too_short', 'confirm_mismatch']));
    expect((await json(await change(lina.password))).reasons).toEqual(['same_as_current']);
    app.codeMailer.service.length = 0;
    expect((await change(next)).status).toBe(204);
    await app.settle();
    expect(app.codeMailer.service.map((m) => m.to)).toEqual([lina.email]);
    expect(await works(lina)).toBe(true);
    expect(await works(other)).toBe(false);
    expect((await passwordOf(lina)).status).toBe(401);
    expect((await passwordOf({ ...lina, password: next })).status).toBe(200);
    expect((await auditLog(app)).some((e) => e.action === 'staff.password_changed')).toBe(true);
  });
});
