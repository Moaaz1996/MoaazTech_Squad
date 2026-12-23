import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { POST as signUp } from '@/app/api/v1/auth/sign-up/route';
import { POST as verifySignUp } from '@/app/api/v1/auth/sign-up/verify/route';
import { GET as getMe } from '@/app/api/v1/me/route';
import { TERMS_VERSION } from '@/lib/legal';

import {
  apiRequest,
  call,
  cookieFrom,
  createTestApp,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  type TestApp,
} from './support/app';

const HOUR = 3_600_000;
const EMAIL = 'new.person@example.test';
const PASSWORD = ['Quiet', '-', 'River', '4', 'Sun'].join('');

let app: TestApp;
let botAnswers: boolean;
beforeEach(async () => {
  botAnswers = true;
  app = await createTestApp({}, { botCheck: { verify: async () => botAnswers } });
});
afterEach(() => app.close());

const form = (over: Record<string, unknown> = {}) => ({
  email: EMAIL,
  password: PASSWORD,
  accountType: 'individual',
  uiLanguage: 'en',
  timeZone: 'Asia/Dubai',
  acceptTerms: true,
  botToken: 'token-from-the-widget',
  ...over,
});

async function start(over: Record<string, unknown> = {}, ip?: string) {
  const res = await call(signUp, apiRequest('POST', '/auth/sign-up', { body: form(over), ip }));
  await app.settle();
  return { res, body: (await res.json()) as Record<string, unknown> };
}
const verify = (signUpToken: unknown, code: string, ip?: string) =>
  call(verifySignUp, apiRequest('POST', '/auth/sign-up/verify', { body: { signUpToken, code }, ip }));
const count = async (table: string) =>
  Number((await app.db.query<{ n: unknown }>(`select count(*) as n from ${table}`))[0]!.n);
const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

describe('US-103 free sign-up (CR-020 C2; API-130, API-131; ADR-039)', () => {
  it('US-103 TC-380 RULE-120 the code creates the login and an account that waits for activation, signed in', async () => {
    const { res, body } = await start({ email: ' New.Person@Example.test ' });
    expect(res.status).toBe(202);
    expect(body).toEqual({ signUpToken: expect.any(String), codeSentTo: 'n***@e***.test' });
    // Nothing that can sign in exists yet: no login, no profile, no account; the password is only at the provider.
    expect(await count('identity.login')).toBe(1);
    expect(await count('public.account')).toBe(1);
    const [pending] = await app.db.query<Record<string, unknown>>(`select * from identity.signup_pending`);
    expect(JSON.stringify(pending)).not.toContain(PASSWORD);
    expect(JSON.stringify(pending)).not.toContain(body.signUpToken);
    expect(JSON.stringify(pending)).not.toContain(app.codeMailer.last('sign_up'));
    expect(
      (
        await call(
          signIn,
          apiRequest('POST', '/auth/sign-in', { body: { email: EMAIL, password: PASSWORD } }),
        )
      ).status,
    ).toBe(401);

    const done = await verify(body.signUpToken, app.codeMailer.last('sign_up'));
    expect(done.status).toBe(201);
    const { loginId, accountId } = (await done.json()) as { loginId: string; accountId: string };
    const [row] = await app.db.query<Record<string, unknown>>(
      `select a.type, a.name, a.state, a.region, a.activated_at, m.role, s.ui_language, s.time_zone,
              l.last_account_id, l.email_norm, t.version, u.email_confirmed_at is not null as confirmed
       from public.account a
       join public.membership m on m.account_id = a.id
       join public.owner_settings s on s.account_id = a.id
       join identity.login l on l.user_id = m.user_id
       join identity.terms_acceptance t on t.user_id = l.user_id
       join auth.users u on u.id = l.user_id
       where a.id = $1 and l.user_id = $2`,
      [accountId, loginId],
    );
    expect(row).toMatchObject({
      type: 'individual',
      name: null,
      state: 'read_only',
      region: 'eu',
      activated_at: null,
      role: 'owner',
      ui_language: 'en',
      time_zone: 'Asia/Dubai',
      last_account_id: accountId,
      email_norm: EMAIL,
      version: TERMS_VERSION,
      confirmed: true,
    });
    expect(await count('identity.signup_pending')).toBe(0);
    const me = await call(getMe, apiRequest('GET', '/me', { cookie: cookieFrom(done), account: accountId }));
    expect(await me.json()).toMatchObject({ email: EMAIL, role: 'owner', timeZone: 'Asia/Dubai' });
  });

  it('US-103 TC-381 RULE-101 EC-222 an organization needs a real name; an individual account takes none', async () => {
    for (const over of [
      { accountType: 'organization' },
      { accountType: 'organization', organizationName: '   ' },
      { accountType: 'organization', organizationName: '\u200B\u202E x' },
      { accountType: 'organization', organizationName: 'x'.repeat(81) },
      { accountType: 'individual', organizationName: 'Acme' },
      { acceptTerms: false },
      { region: 'sa' },
      { timeZone: 'Nowhere/City' },
    ]) {
      const { res } = await start(over);
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
    const { body } = await start({ accountType: 'organization', organizationName: '  شركة   النور ' });
    const done = await verify(body.signUpToken, app.codeMailer.last('sign_up'));
    const { accountId } = (await done.json()) as { accountId: string };
    const [row] = await app.db.query(`select type, name from public.account where id = $1`, [accountId]);
    expect(row).toEqual({ type: 'organization', name: 'شركة النور' });
  });

  it('US-103 TC-382 EC-170 an address with a login gets the same answer, nothing changes and one notice an hour is sent', async () => {
    const { res, body } = await start({ email: OWNER_EMAIL });
    expect(res.status).toBe(202);
    expect(body).toEqual({ signUpToken: expect.any(String), codeSentTo: 'o***@e***.test' });
    expect(app.codeMailer.sent).toHaveLength(0);
    expect(app.codeMailer.notices).toEqual([expect.objectContaining({ to: OWNER_EMAIL, language: 'en' })]);
    expect(await count('identity.signup_pending')).toBe(0);
    expect(app.provider.passwordOf(app.owner.userId)).toBe(OWNER_PASSWORD);
    app.clock.advance(61_000);
    expect((await start({ email: OWNER_EMAIL })).res.status).toBe(202);
    expect(app.codeMailer.notices).toHaveLength(1);
    // The decoy token answers like a wrong code.
    const decoy = await verify(body.signUpToken, '123456');
    const { body: real } = await start();
    const bad = await verify(real.signUpToken, wrong(app.codeMailer.last('sign_up')));
    expect(decoy.status).toBe(401);
    const strip = (p: Record<string, unknown>) => ({ ...p, requestId: null, instance: null });
    expect(strip((await decoy.json()) as Record<string, unknown>)).toEqual(
      strip((await bad.json()) as Record<string, unknown>),
    );
  });

  it('US-103 TC-385 RULE-097 every failed password rule at once; the bot check fails closed; both before any work', async () => {
    const weak = await start({ password: 'abc' });
    expect(weak.res.status).toBe(422);
    expect(weak.body).toMatchObject({ code: 'PASSWORD_TOO_WEAK' });
    expect((weak.body.reasons as string[]).length).toBeGreaterThan(1);
    botAnswers = false;
    const bot = await start();
    expect(bot.res.status).toBe(422);
    expect(bot.body).toMatchObject({ code: 'BOT_CHECK_FAILED' });
    expect(app.provider.calls).not.toContain('createUnconfirmedUser');
    expect(app.codeMailer.sent).toHaveLength(0);
  });

  it('US-103 TC-384 RULE-090 five entries end a code; a code ends after 10 minutes and works once', async () => {
    const { body } = await start();
    const code = app.codeMailer.last('sign_up');
    for (let i = 0; i < 5; i += 1) expect((await verify(body.signUpToken, wrong(code))).status).toBe(401);
    expect((await verify(body.signUpToken, code)).status).toBe(401);
    app.clock.advance(61_000);
    const second = await start();
    app.clock.advance(10 * 60_000);
    expect((await verify(second.body.signUpToken, app.codeMailer.last('sign_up'))).status).toBe(401);
    const third = await start();
    const last = app.codeMailer.last('sign_up');
    expect((await verify(third.body.signUpToken, last)).status).toBe(201);
    expect((await verify(third.body.signUpToken, last)).status).toBe(401);
  });

  it('US-103 SEC-061 the newest sign-up wins: an earlier password for the same address never works', async () => {
    const theirs = ['Other', '-', 'Person', '9', 'Key'].join('');
    const first = await start({ password: theirs });
    const oldCode = app.codeMailer.last('sign_up');
    app.clock.advance(61_000);
    const second = await start();
    expect(await count('identity.signup_pending')).toBe(1);
    expect(app.provider.users.size).toBe(2);
    expect((await verify(first.body.signUpToken, oldCode)).status).toBe(401);
    expect((await verify(second.body.signUpToken, app.codeMailer.last('sign_up'))).status).toBe(201);
    const sign = (password: string) =>
      call(signIn, apiRequest('POST', '/auth/sign-in', { body: { email: EMAIL, password } }));
    expect((await sign(theirs)).status).toBe(401);
    expect((await sign(PASSWORD)).status).toBe(200);
  });

  it('US-103 TC-384 RULE-090 a new code after 60 seconds, five an hour for an address, the same for a known address', async () => {
    for (const email of [EMAIL, OWNER_EMAIL]) {
      expect((await start({ email })).res.status).toBe(202);
      const soon = await start({ email });
      expect(soon.res.status).toBe(429);
      expect(Number(soon.res.headers.get('retry-after'))).toBeGreaterThan(50);
      for (let i = 0; i < 4; i += 1) {
        app.clock.advance(61_000);
        expect((await start({ email })).res.status).toBe(202);
      }
      app.clock.advance(61_000);
      expect((await start({ email })).res.status).toBe(429);
      app.clock.advance(2 * HOUR);
    }
  });

  it('US-103 TC-385 API-130 five sign-ups an hour from one network', async () => {
    const ip = '203.0.113.9';
    for (let i = 0; i < 5; i += 1)
      expect((await start({ email: `p${i}@example.test` }, ip)).res.status).toBe(202);
    expect((await start({ email: 'p6@example.test' }, ip)).res.status).toBe(429);
    expect((await start({ email: 'p6@example.test' })).res.status).toBe(202);
  });

  it('US-103 ADR-039 a failure while finishing leaves nothing half done and the same code works again', async () => {
    const { body } = await start();
    const code = app.codeMailer.last('sign_up');
    app.provider.failNextSignUpCall = 'confirm';
    const failed = await verify(body.signUpToken, code);
    expect(failed.status).toBe(503);
    expect(await count('identity.login')).toBe(1);
    expect(await count('public.account')).toBe(1);
    expect((await verify(body.signUpToken, code)).status).toBe(201);
  });

  it('US-103 parallel entries of the right code make one account', async () => {
    const { body } = await start();
    const code = app.codeMailer.last('sign_up');
    const answers = await Promise.all([1, 2, 3].map(() => verify(body.signUpToken, code)));
    expect(answers.map((r) => r.status).sort()).toEqual([201, 401, 401]);
    expect(await count('public.account')).toBe(2);
  });

  it('US-103 TC-384 EC-172 W-C2b the hourly clean-up removes sign-ups after 24 hours, never a live one or a login', async () => {
    await start({ email: 'old@example.test' });
    app.clock.advance(20 * HOUR);
    await start({ email: 'live@example.test' });
    // A crash between the two steps: a provider user with no pending row.
    const orphan = await app.provider.createUnconfirmedUser('orphan@example.test', PASSWORD);
    app.clock.advance(5 * HOUR);
    await app.tick();
    const left = await app.db.query<{ email: string }>(`select email from auth.users order by email`);
    expect(left.map((u) => u.email)).toEqual(['live@example.test', 'orphan@example.test', OWNER_EMAIL]);
    expect(await count('identity.signup_pending')).toBe(1);
    app.clock.advance(20 * HOUR);
    await app.tick();
    const end = await app.db.query<{ email: string }>(`select email from auth.users`);
    expect(end.map((u) => u.email)).toEqual([OWNER_EMAIL]);
    expect(app.provider.users.has(orphan!.userId)).toBe(false);
  });

  it('US-103 ADR-039 without the bot check sign-up is closed', async () => {
    await app.close();
    app = await createTestApp({}, { botCheck: null });
    expect((await start()).res.status).toBe(503);
    expect(app.container.signUp.open).toBe(false);
  });
});
