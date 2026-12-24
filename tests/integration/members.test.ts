import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DELETE as cancelInvitation } from '@/app/api/v1/account/invitations/[invitationId]/route';
import { POST as resendInvitation } from '@/app/api/v1/account/invitations/[invitationId]/resend/route';
import { GET as listInvitations, POST as invite } from '@/app/api/v1/account/invitations/route';
import { POST as leave } from '@/app/api/v1/account/leave/route';
import { DELETE as removeMember, PATCH as patchMember } from '@/app/api/v1/account/members/[userId]/route';
import { GET as listMembers } from '@/app/api/v1/account/members/route';
import { POST as acceptOwnership } from '@/app/api/v1/account/ownership-transfer/accept/route';
import {
  DELETE as cancelOwnership,
  POST as offerOwnership,
} from '@/app/api/v1/account/ownership-transfer/route';
import { GET as getAccount } from '@/app/api/v1/account/route';
import { GET as activityLog } from '@/app/api/v1/activity-log/route';
import { DELETE as deleteAgent } from '@/app/api/v1/agents/[agentId]/route';
import { GET as listAgents } from '@/app/api/v1/agents/route';
import { GET as listConnections } from '@/app/api/v1/ai/connections/route';
import { POST as signUp } from '@/app/api/v1/auth/sign-up/route';
import { POST as verifySignUp } from '@/app/api/v1/auth/sign-up/verify/route';
import { POST as signOut } from '@/app/api/v1/auth/sign-out/route';
import { POST as uploadUrl } from '@/app/api/v1/documents/upload-url/route';
import { POST as acceptInvitation } from '@/app/api/v1/invitations/[token]/accept/route';
import { GET as previewInvitation } from '@/app/api/v1/invitations/[token]/route';
import { GET as listItems, POST as createItem } from '@/app/api/v1/kb/items/route';
import { GET as myAccounts, POST as createAccount } from '@/app/api/v1/me/accounts/route';
import { GET as getMe } from '@/app/api/v1/me/route';
import { GET as listNotifications } from '@/app/api/v1/notifications/route';
import { POST as deleteEverything } from '@/app/api/v1/privacy/delete-everything/route';
import { GET as getSettings, PATCH as patchSettings } from '@/app/api/v1/settings/route';
import { GET as listTasks, POST as createTask } from '@/app/api/v1/tasks/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { GET as usage } from '@/app/api/v1/usage/summary/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import { logger } from '@/lib/logger';

import {
  apiRequest,
  call,
  cookieFrom,
  createTestApp,
  reauth,
  signInOwner,
  type TestApp,
} from './support/app';
import { seedMember } from './support/db';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let app: TestApp;
let owner: string;
beforeEach(async () => {
  app = await createTestApp({}, { botCheck: { verify: async () => true } });
  await app.db.query(`update public.account set type = 'organization', name = 'Alpha Co' where id = $1`, [
    app.owner.accountId,
  ]);
  await app.db.query(`update public.membership set account_type = 'organization' where account_id = $1`, [
    app.owner.accountId,
  ]);
  owner = await signInOwner(app);
});
afterEach(() => app.close());

type Json = Record<string, unknown>;
const json = async <T = Json>(res: Response) => (await res.json()) as T;
const key = () => ({ 'idempotency-key': randomUUID() });

/** A signed-in session of any login, in one account or in none. */
async function sessionOf(userId: string, accountId: string | null): Promise<string> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [accountId, userId, sha256Hex(token), app.clock.now()],
  );
  return `${SESSION_COOKIE}=${token}`;
}
async function person(email: string, role: 'admin' | 'member' = 'member') {
  const userId = await seedMember(app.pg, app.owner.accountId, email, role);
  return { userId, email, cookie: await sessionOf(userId, app.owner.accountId) };
}
/** A login of somebody who belongs to no account. */
async function outsider(email: string) {
  const p = await person(email);
  await app.db.query(`delete from public.membership where user_id = $1`, [p.userId]);
  return { ...p, cookie: await sessionOf(p.userId, null) };
}
const send = (email: string, role = 'member', cookie = owner) =>
  call(invite, apiRequest('POST', '/account/invitations', { cookie, body: { email, role }, headers: key() }));
const mailTo = (email: string) => app.codeMailer.service.filter((m) => m.to === email).at(-1)!;
const tokenFor = (email: string) => mailTo(email).link!.url.split('/').at(-1)!;
const preview = (token: string) =>
  call(previewInvitation, apiRequest('GET', `/invitations/${token}`), { token });
const accept = (token: string, cookie: string) =>
  call(acceptInvitation, apiRequest('POST', `/invitations/${token}/accept`, { cookie, account: null }), {
    token,
  });
const notices = async (cookie: string) => {
  await app.settle();
  const res = await call(listNotifications, apiRequest('GET', '/notifications', { cookie }));
  return (await json<{ items: { title: string }[] }>(res)).items.map((i) => i.title);
};
const members = async (cookie = owner) =>
  (
    await json<{ items: { userId: string; role: string }[] }>(
      await call(listMembers, apiRequest('GET', '/account/members', { cookie })),
    )
  ).items;
const onMember = (method: 'PATCH' | 'DELETE', userId: string, cookie: string, body?: unknown) =>
  call(
    method === 'PATCH' ? patchMember : removeMember,
    apiRequest(method, `/account/members/${userId}`, { cookie, body }),
    { userId },
  );
const leaveAs = (cookie: string) => call(leave, apiRequest('POST', '/account/leave', { cookie }));
const offer = async (toUserId: string) =>
  call(
    offerOwnership,
    apiRequest('POST', '/account/ownership-transfer', {
      cookie: owner,
      body: { toUserId },
      headers: { 'x-reauth-token': await reauth(app, owner) },
    }),
  );

describe('US-107 invitations (CR-020 C2b; API-139, API-140, API-152..155; RULE-108)', () => {
  it('US-107 TC-403 a person with a login accepts, is a member at once and the inviter is told', async () => {
    const mona = await outsider('mona@z.example');
    const res = await send('Mona@Z.example ', 'admin');
    expect(res.status).toBe(201);
    const created = await json(res);
    expect(created).toMatchObject({ email: 'mona@z.example', role: 'admin', invitedBy: app.owner.userId });
    expect(JSON.stringify(created)).not.toContain(tokenFor('mona@z.example'));
    expect(new Date(String(created.expiresAt)).getTime()).toBe(app.clock.now().getTime() + 3 * DAY);
    expect(mailTo('mona@z.example').subject).toContain('Alpha Co');
    const menu = await json(
      await call(myAccounts, apiRequest('GET', '/me/accounts', { cookie: mona.cookie })),
    );
    expect(menu).toMatchObject({
      accounts: [],
      pendingInvitations: [
        {
          invitationId: created.id,
          organizationName: 'Alpha Co',
          role: 'admin',
          expiresAt: created.expiresAt,
        },
      ],
    });

    const token = tokenFor('mona@z.example');
    expect(await json(await preview(token))).toEqual({
      organizationName: 'Alpha Co',
      role: 'admin',
      emailMasked: 'm***@z***.example',
      expiresAt: created.expiresAt,
    });
    const done = await accept(token, mona.cookie);
    expect(done.status).toBe(200);
    expect(await json(done)).toMatchObject({ accountId: app.owner.accountId });
    expect((await members(mona.cookie)).map((m) => m.role)).toEqual(['owner', 'admin']);
    expect(await notices(owner)).toContain('mona@z.example joined your organization');
    // Single use (TC-405 step 3).
    expect((await accept(token, mona.cookie)).status).toBe(410);
  });

  it('US-107 TC-403 a new person signs up from the link, is asked for no account type and joins', async () => {
    await send('ali@y.example');
    const invitationToken = tokenFor('ali@y.example');
    const form = {
      email: 'ali@y.example',
      password: ['Quiet', '-', 'River', '4', 'Sun'].join(''),
      uiLanguage: 'ar',
      timeZone: 'Asia/Dubai',
      acceptTerms: true,
      botToken: 't',
    };
    const start = (body: unknown) => call(signUp, apiRequest('POST', '/auth/sign-up', { body }));
    expect((await start(form)).status).toBe(400);
    expect((await start({ ...form, invitationToken, accountType: 'individual' })).status).toBe(400);
    const { signUpToken } = await json<{ signUpToken: string }>(await start({ ...form, invitationToken }));
    await app.settle();
    const done = await call(
      verifySignUp,
      apiRequest('POST', '/auth/sign-up/verify', {
        body: { signUpToken, code: app.codeMailer.last('sign_up') },
      }),
    );
    expect(done.status).toBe(201);
    expect(await json(done.clone())).toMatchObject({ accountId: app.owner.accountId });
    const me = await json(await call(getMe, apiRequest('GET', '/me', { cookie: cookieFrom(done) })));
    expect(me).toMatchObject({ role: 'member', uiLanguage: 'ar', timeZone: 'Asia/Dubai' });
    expect(await notices(owner)).toContain('ali@y.example joined your organization');
    const [{ n }] = (await app.db.query<{ n: number }>(`select count(*)::int as n from public.account`)) as [
      { n: number },
    ];
    expect(n).toBe(1);
  });

  it('US-107 TC-405 TC-406 a sign-up with another address or an ended link is refused before a code is sent', async () => {
    const { id } = await json<{ id: string }>(await send('ali@y.example'));
    const invitationToken = tokenFor('ali@y.example');
    const start = (email: string) =>
      call(
        signUp,
        apiRequest('POST', '/auth/sign-up', {
          body: {
            email,
            password: ['Quiet', '-', 'River', '4', 'Sun'].join(''),
            uiLanguage: 'en',
            acceptTerms: true,
            botToken: 't',
            invitationToken,
          },
        }),
      );
    const other = await start('omar@z.example');
    expect(other.status).toBe(403);
    expect(await json(other)).toMatchObject({ code: 'INVITATION_EMAIL_MISMATCH' });
    await call(cancelInvitation, apiRequest('DELETE', `/account/invitations/${id}`, { cookie: owner }), {
      invitationId: id,
    });
    const ended = await start('ali@y.example');
    expect(ended.status).toBe(410);
    expect(await json(ended)).toMatchObject({ code: 'INVITATION_INVALID' });
    await app.settle();
    expect(await app.db.query(`select 1 from identity.signup_pending`)).toEqual([]);
  });

  it('US-107 TC-400 a sign-up whose invitation ended meanwhile gives a login without an account', async () => {
    const { id } = await json<{ id: string }>(await send('ali@y.example'));
    const res = await call(
      signUp,
      apiRequest('POST', '/auth/sign-up', {
        body: {
          email: 'ali@y.example',
          password: ['Quiet', '-', 'River', '4', 'Sun'].join(''),
          uiLanguage: 'en',
          acceptTerms: true,
          botToken: 't',
          invitationToken: tokenFor('ali@y.example'),
        },
      }),
    );
    await app.settle();
    await call(cancelInvitation, apiRequest('DELETE', `/account/invitations/${id}`, { cookie: owner }), {
      invitationId: id,
    });
    const { signUpToken } = await json<{ signUpToken: string }>(res);
    const done = await call(
      verifySignUp,
      apiRequest('POST', '/auth/sign-up/verify', {
        body: { signUpToken, code: app.codeMailer.last('sign_up') },
      }),
    );
    expect(done.status).toBe(201);
    expect(await json(done.clone())).toMatchObject({ accountId: null });
    const cookie = cookieFrom(done);
    expect(await json(await call(getMe, apiRequest('GET', '/me', { cookie, account: null })))).toMatchObject({
      email: 'ali@y.example',
      role: null,
    });
    // No account data, and an own account can be created.
    expect((await call(listTasks, apiRequest('GET', '/tasks', { cookie }))).status).toBe(403);
    const made = await call(
      createAccount,
      apiRequest('POST', '/me/accounts', {
        cookie,
        account: null,
        body: { accountType: 'individual', uiLanguage: 'en' },
        headers: key(),
      }),
    );
    expect(made.status).toBe(201);
    expect((await call(signOut, apiRequest('POST', '/auth/sign-out', { cookie }))).status).toBe(204);
  });

  it('US-107 TC-404 EC-186 a member or an invited address is refused; sending again ends the first link', async () => {
    const ali = await person('ali@y.example');
    expect(await json(await send(ali.email))).toMatchObject({ code: 'ALREADY_MEMBER' });
    const { id } = await json<{ id: string }>(await send('mona@z.example'));
    const first = tokenFor('mona@z.example');
    expect(await json(await send('mona@z.example'))).toMatchObject({ code: 'INVITATION_PENDING' });
    const again = await call(
      resendInvitation,
      apiRequest('POST', `/account/invitations/${id}/resend`, { cookie: owner }),
      { invitationId: id },
    );
    expect(again.status).toBe(201);
    expect((await preview(first)).status).toBe(410);
    expect((await preview(tokenFor('mona@z.example'))).status).toBe(200);
    const open = await json<{ items: unknown[] }>(
      await call(listInvitations, apiRequest('GET', '/account/invitations', { cookie: owner })),
    );
    expect(open.items).toHaveLength(1);
  });

  it('US-107 TC-405 EC-187 the link works for exactly 3 days and not after it was cancelled', async () => {
    await send('ali@y.example');
    const token = tokenFor('ali@y.example');
    app.clock.advance(3 * DAY - 60_000);
    expect((await preview(token)).status).toBe(200);
    app.clock.advance(60_000);
    expect(await json(await preview(token))).toMatchObject({
      code: 'INVITATION_INVALID',
      title: expect.stringContaining('no longer valid'),
    });
    // An expired invitation does not block a new one.
    owner = await signInOwner(app);
    const { id } = await json<{ id: string }>(await send('ali@y.example'));
    const cancel = () =>
      call(cancelInvitation, apiRequest('DELETE', `/account/invitations/${id}`, { cookie: owner }), {
        invitationId: id,
      });
    expect((await cancel()).status).toBe(204);
    expect((await preview(tokenFor('ali@y.example'))).status).toBe(410);
    expect((await cancel()).status).toBe(404);
  });

  it('US-107 TC-406 EC-188 another address sees the masked one and cannot accept', async () => {
    const mona = await outsider('mona@z.example');
    await send('ali@y.example');
    const res = await accept(tokenFor('ali@y.example'), mona.cookie);
    expect(res.status).toBe(403);
    const body = await json(res);
    expect(body).toMatchObject({
      code: 'INVITATION_EMAIL_MISMATCH',
      detail: 'This invitation is for a***@y***.example. Sign in with that address.',
    });
    expect(await members()).toHaveLength(1);
  });

  it('US-107 W-C2d SEC-077 the token of a link is in no log line', async () => {
    const lines = (['info', 'warn', 'error'] as const).map((level) => vi.spyOn(logger, level));
    try {
      const ali = await outsider('ali@y.example');
      const mona = await outsider('mona@z.example');
      await send(ali.email);
      const token = tokenFor(ali.email);
      expect((await preview(token)).status).toBe(200);
      expect((await accept(token, mona.cookie)).status).toBe(403);
      expect((await accept(token, ali.cookie)).status).toBe(200);
      expect((await preview(token)).status).toBe(410);
      const logged = JSON.stringify(lines.flatMap((spy) => spy.mock.calls));
      expect(logged).toContain('/api/v1/invitations/{token}/accept');
      expect(logged).not.toContain(token);
      expect(logged).not.toContain(sha256Hex(token));
    } finally {
      for (const spy of lines) spy.mockRestore();
    }
  });

  it('US-107 TC-407 EC-189 pending invitations hold seats; two admins at once cannot take the last one', async () => {
    const mona = await person('mona@z.example', 'admin');
    await person('a@z.example');
    await person('b@z.example');
    const both = await Promise.all([send('c@z.example'), send('d@z.example', 'member', mona.cookie)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    const third = await send('e@z.example');
    expect(await json(third)).toMatchObject({
      code: 'SEAT_LIMIT_REACHED',
      detail: 'Seat limit reached (5).',
    });
    const account = await json(await call(getAccount, apiRequest('GET', '/account', { cookie: owner })));
    expect(account).toMatchObject({
      limits: { seats: 5, invitationsPerDay: 5 },
      usage: { members: 4, openInvitations: 1 },
    });
  });

  it('US-107 TC-408 EC-190 the daily limit counts every link sent, until the next UTC day', async () => {
    await app.db.query(
      `insert into public.account_limit (account_id, seat_limit, invitations_per_day) values ($1, 90, 3)
       on conflict (account_id) do update set seat_limit = 90, invitations_per_day = 3`,
      [app.owner.accountId],
    );
    for (const n of [1, 2, 3]) expect((await send(`p${n}@z.example`)).status).toBe(201);
    const over = await send('p4@z.example');
    expect(over.status).toBe(429);
    expect(Number(over.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await json(over)).toMatchObject({ code: 'INVITATION_LIMIT_REACHED' });
    app.clock.advance(DAY);
    owner = await signInOwner(app);
    expect((await send('p4@z.example')).status).toBe(201);
  });

  it('US-107 TC-409 EC-191 the state of the organization decides whether its invitations work', async () => {
    const ali = await outsider('ali@y.example');
    await send('ali@y.example');
    const token = tokenFor('ali@y.example');
    const state = (value: string) =>
      app.db.query(
        `update public.account set state = $2, delete_after = case when $2 = 'deleting' then now() + interval '30 days' end
         where id = $1`,
        [app.owner.accountId, value],
      );
    for (const closed of ['deactivated', 'deleting']) {
      await state(closed);
      expect((await accept(token, ali.cookie)).status, closed).toBe(410);
    }
    await state('read_only');
    // RULE-132: nobody is invited before activation, but an open invitation can be cancelled and one accepted.
    expect(await json(await send('new@y.example'))).toMatchObject({ code: 'ACCOUNT_READ_ONLY' });
    expect((await accept(token, ali.cookie)).status).toBe(200);
    expect(await members()).toHaveLength(2);
  });

  it('US-107 an invitation whose e-mail cannot be sent is not created', async () => {
    app.codeMailer.down = true;
    const res = await send('ali@y.example');
    expect(res.status).toBe(503);
    app.codeMailer.down = false;
    expect((await send('ali@y.example')).status).toBe(201);
  });

  it('US-107 TC-401 RULE-106 an individual account has no members and no invitations', async () => {
    await app.db.query(`update public.account set type = 'individual', name = null where id = $1`, [
      app.owner.accountId,
    ]);
    expect((await call(listMembers, apiRequest('GET', '/account/members', { cookie: owner }))).status).toBe(
      403,
    );
    expect((await send('ali@y.example')).status).toBe(403);
    expect(
      (await call(listInvitations, apiRequest('GET', '/account/invitations', { cookie: owner }))).status,
    ).toBe(403);
  });
});

describe('US-108 members, roles and ownership (CR-020 C2b; API-148..151, API-156..158)', () => {
  it('US-108 TC-402 RULE-107 a member works, but manages nothing', async () => {
    const ali = await person('ali@y.example');
    const mona = await person('mona@z.example', 'admin');
    const agents = await json<{ id: string }[]>(
      await call(listAgents, apiRequest('GET', '/agents', { cookie: ali.cookie })),
    );
    expect(agents.length).toBeGreaterThan(0);
    const agentId = agents[0]!.id;
    const item = { title: 'Leave', body: 'Leave is 30 days a year.', scope: 'shared' };
    const refused: [string, Promise<Response>][] = [
      ['members', call(listMembers, apiRequest('GET', '/account/members', { cookie: ali.cookie }))],
      ['invite', send('x@y.example', 'member', ali.cookie)],
      ['role', onMember('PATCH', mona.userId, ali.cookie, { role: 'member' })],
      ['remove', onMember('DELETE', mona.userId, ali.cookie)],
      ['AI keys', call(listConnections, apiRequest('GET', '/ai/connections', { cookie: ali.cookie }))],
      ['usage', call(usage, apiRequest('GET', '/usage/summary', { cookie: ali.cookie }))],
      ['activity', call(activityLog, apiRequest('GET', '/activity-log', { cookie: ali.cookie }))],
      [
        'agent',
        call(deleteAgent, apiRequest('DELETE', `/agents/${agentId}`, { cookie: ali.cookie }), { agentId }),
      ],
      [
        'knowledge',
        call(createItem, apiRequest('POST', '/kb/items', { cookie: ali.cookie, body: item, headers: key() })),
      ],
      [
        'settings',
        call(
          patchSettings,
          apiRequest('PATCH', '/settings', { cookie: ali.cookie, body: { retentionDays: 30 } }),
        ),
      ],
      [
        'knowledge file',
        call(
          uploadUrl,
          apiRequest('POST', '/documents/upload-url', {
            cookie: ali.cookie,
            headers: key(),
            body: {
              filename: 'a.txt',
              mimeType: 'text/plain',
              sizeBytes: 5,
              sha256: 'a'.repeat(64),
              purpose: 'knowledge',
            },
          }),
        ),
      ],
      [
        'delete all (admin)',
        call(
          deleteEverything,
          apiRequest('POST', '/privacy/delete-everything', { cookie: mona.cookie, body: {} }),
        ),
      ],
      [
        'ownership (admin)',
        call(
          offerOwnership,
          apiRequest('POST', '/account/ownership-transfer', {
            cookie: mona.cookie,
            body: { toUserId: mona.userId },
          }),
        ),
      ],
    ];
    for (const [what, answer] of refused) {
      const res = await answer;
      expect(res.status, what).toBe(403);
    }
    // What stays open to a member: reading shared knowledge, own work and own preferences.
    expect((await call(listItems, apiRequest('GET', '/kb/items', { cookie: ali.cookie }))).status).toBe(200);
    expect(
      (
        await call(
          createTask,
          apiRequest('POST', '/tasks', { cookie: ali.cookie, body: { title: 'Mine' }, headers: key() }),
        )
      ).status,
    ).toBe(201);
    const mine = await call(
      patchSettings,
      apiRequest('PATCH', '/settings', {
        cookie: ali.cookie,
        body: { uiLanguage: 'ar', timeZone: 'Europe/Paris' },
      }),
    );
    expect(await json(mine)).toMatchObject({ uiLanguage: 'ar', timeZone: 'Europe/Paris' });
    expect(
      await json(await call(getSettings, apiRequest('GET', '/settings', { cookie: owner }))),
    ).toMatchObject({ timeZone: 'Asia/Riyadh' });
    // An admin does what a member cannot.
    expect((await members(mona.cookie)).length).toBe(3);
    expect(
      (
        await call(
          createItem,
          apiRequest('POST', '/kb/items', { cookie: mona.cookie, body: item, headers: key() }),
        )
      ).status,
    ).toBe(201);
    // Deleted shared knowledge is in the Trash of those who can bring it back.
    await app.db.query(
      `update public.kb_item set trashed_at = $1, purge_at = $1::timestamptz + interval '30 days'`,
      [app.clock.now()],
    );
    const trash = async (cookie: string) =>
      (
        await json<{ items: { type: string }[] }>(
          await call(listTrash, apiRequest('GET', '/trash', { cookie })),
        )
      ).items.map((i) => i.type);
    expect(await trash(mona.cookie)).toEqual(['kb_item']);
    expect(await trash(ali.cookie)).toEqual([]);
  });

  it('US-108 TC-410 TC-399 EC-185 EC-195 removing ends the access at once and keeps the own items for 30 days', async () => {
    const ali = await person('ali@y.example');
    await call(
      createTask,
      apiRequest('POST', '/tasks', { cookie: ali.cookie, body: { title: 'Mine' }, headers: key() }),
    );
    expect((await onMember('DELETE', ali.userId, owner)).status).toBe(204);
    const next = await call(listTasks, apiRequest('GET', '/tasks', { cookie: ali.cookie }));
    expect(next.status).toBe(403);
    expect(await json(next)).toMatchObject({ code: 'MEMBERSHIP_ENDED' });
    // The login itself still works: the account menu and the own profile.
    const menu = await call(myAccounts, apiRequest('GET', '/me/accounts', { cookie: ali.cookie }));
    expect(await json(menu)).toMatchObject({ accounts: [] });
    expect(mailTo(ali.email).subject).toBe('You no longer have access to Alpha Co');
    const [row] = await app.db.query<Json>(
      `select state, private_purge_at, (select count(*)::int from public.task where owner_user_id = m.user_id) as tasks
       from public.membership m where user_id = $1`,
      [ali.userId],
    );
    expect(row).toMatchObject({ state: 'removed', tasks: 1 });
    expect(new Date(row!.private_purge_at as string).getTime()).toBe(app.clock.now().getTime() + 30 * DAY);
    // Invited again: the own items are there.
    await send(ali.email);
    expect((await accept(tokenFor(ali.email), ali.cookie)).status).toBe(200);
    const tasks = await json<{ items: unknown[] }>(
      await call(listTasks, apiRequest('GET', '/tasks', { cookie: ali.cookie })),
    );
    expect(tasks.items).toHaveLength(1);
    const events = await app.db.query<{ event: string }>(
      `select event from public.activity_log where event like 'member%' order by created_at, event`,
    );
    expect(events.map((e) => e.event).sort()).toEqual(['member_invited', 'member_joined', 'member_removed']);
  });

  it('US-108 TC-410 leaving says where to go next, and works while the account waits for activation', async () => {
    const ali = await person('ali@y.example');
    await app.db.query(`update public.account set state = 'read_only' where id = $1`, [app.owner.accountId]);
    expect((await onMember('DELETE', ali.userId, owner)).status).toBe(403);
    expect(await json(await leaveAs(ali.cookie))).toEqual({ next: 'create_account', accountId: null });
    expect(mailTo(ali.email).subject).toBe('You left Alpha Co');
    expect(await members()).toHaveLength(1);
  });

  it('US-108 TC-412 EC-192 EC-193 the owner stays: no leaving, no removal, no demotion', async () => {
    const mona = await person('mona@z.example', 'admin');
    const omar = await person('omar@z.example', 'admin');
    const res = await leaveAs(owner);
    expect(res.status).toBe(409);
    expect(await json(res)).toMatchObject({
      code: 'OWNER_MUST_TRANSFER',
      title: 'Transfer ownership or delete the organization first.',
    });
    for (const answer of [
      await onMember('DELETE', app.owner.userId, mona.cookie),
      await onMember('PATCH', app.owner.userId, mona.cookie, { role: 'member' }),
    ])
      expect(await json(answer)).toMatchObject({ code: 'OWNER_PROTECTED' });
    // Two admins remove each other: the second one is no longer an admin when it is decided.
    const each = await Promise.all([
      onMember('DELETE', omar.userId, mona.cookie),
      onMember('DELETE', mona.userId, omar.cookie),
    ]);
    expect(each.map((r) => r.status).filter((s) => s === 204)).toHaveLength(1);
    expect(await members()).toHaveLength(2);
  });

  it('US-108 a role change works at the next request and is told to the person', async () => {
    const ali = await person('ali@y.example');
    const res = await onMember('PATCH', ali.userId, owner, { role: 'admin' });
    expect(await json(res)).toMatchObject({ userId: ali.userId, role: 'admin', state: 'active' });
    expect(await members(ali.cookie)).toHaveLength(2);
    expect(await notices(ali.cookie)).toEqual(['You are now an admin of Alpha Co']);
    expect(await notices(owner)).toEqual([]);
    expect((await onMember('PATCH', ali.userId, owner, { role: 'owner' })).status).toBe(400);
    expect((await onMember('PATCH', randomUUID(), owner, { role: 'member' })).status).toBe(404);
  });

  it('US-108 TC-411 RULE-110 the ownership moves when the admin accepts; the former owner may leave', async () => {
    const mona = await person('mona@z.example', 'admin');
    const ali = await person('ali@y.example');
    const noProof = await call(
      offerOwnership,
      apiRequest('POST', '/account/ownership-transfer', { cookie: owner, body: { toUserId: mona.userId } }),
    );
    expect(await json(noProof)).toMatchObject({ code: 'REAUTH_REQUIRED' });
    expect((await offer(ali.userId)).status).toBe(409);
    expect((await offer(mona.userId)).status).toBe(201);
    expect(await json(await offer(mona.userId))).toMatchObject({ code: 'TRANSFER_PENDING' });
    expect((await members()).find((m) => m.role === 'owner')!.userId).toBe(app.owner.userId);
    expect(await notices(mona.cookie)).toContain('The ownership of Alpha Co is offered to you');

    const acceptAs = (cookie: string) =>
      call(acceptOwnership, apiRequest('POST', '/account/ownership-transfer/accept', { cookie }));
    expect((await acceptAs(ali.cookie)).status).toBe(403);
    const done = await acceptAs(mona.cookie);
    expect(await json(done)).toMatchObject({ myRole: 'owner' });
    expect((await acceptAs(mona.cookie)).status).toBe(410);
    expect((await members()).map((m) => [m.userId, m.role])).toEqual([
      [mona.userId, 'owner'],
      [app.owner.userId, 'admin'],
      [ali.userId, 'member'],
    ]);
    expect(await notices(owner)).toContain('The ownership of Alpha Co was transferred');
    expect(await notices(mona.cookie)).toContain('You are now the owner of Alpha Co');
    expect((await leaveAs(owner)).status).toBe(200);
  });

  it('US-108 TC-413 EC-194 an offer ends when it is declined, expires, or its admin leaves or is removed', async () => {
    const mona = await person('mona@z.example', 'admin');
    const omar = await person('omar@z.example', 'admin');
    const cancelAs = (cookie: string) =>
      call(cancelOwnership, apiRequest('DELETE', '/account/ownership-transfer', { cookie }));
    await offer(mona.userId);
    expect((await cancelAs(omar.cookie)).status).toBe(404);
    expect((await cancelAs(mona.cookie)).status).toBe(204);
    expect(await notices(owner)).toEqual(['Your ownership offer was declined']);

    await offer(mona.userId);
    await onMember('DELETE', mona.userId, omar.cookie);
    expect(await notices(owner)).toContain('Your ownership offer ended');

    expect((await offer(omar.userId)).status).toBe(201);
    app.clock.advance(7 * DAY);
    await app.tick();
    await app.settle();
    owner = await signInOwner(app);
    expect(await notices(owner)).toContain('Your ownership offer expired');
    const omarNow = await sessionOf(omar.userId, app.owner.accountId);
    expect(
      (
        await call(
          acceptOwnership,
          apiRequest('POST', '/account/ownership-transfer/accept', { cookie: omarNow }),
        )
      ).status,
    ).toBe(410);
    expect((await members()).find((m) => m.role === 'owner')!.userId).toBe(app.owner.userId);
  });
});
