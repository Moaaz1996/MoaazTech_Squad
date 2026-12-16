import { randomUUID } from 'node:crypto';

import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SupabaseAuthProvider } from '@/modules/auth';

import { totp } from '../support/totp';

/**
 * CR-017 slices B1/B2 on the Supabase local stack (real Postgres and real GoTrue, the versions staging runs):
 * migration 20261215000000_sign_in_security.sql (data-model.md §2.10, RULE-091) and the provider calls of the
 * authenticator switch (API-117..API-119). TC-317: the new column is off for new owners and not writable by
 * `authenticated`, even at AAL2 (the role the Data API uses; the local stack also exposes no schema,
 * `supabase/config.toml` `[api] schemas = []`); an AAL1 claim reads nothing (`<table>_require_aal2`); `msq_realtime`
 * has no access to it. TC-338/TC-339: the server mints a session with the admin magic link (no e-mail), enrols and
 * verifies a factor with it, lists and removes factors with the admin key. The same database checks on PGlite, with
 * existing rows: tests/integration/sign-in-security-migration.test.ts.
 */
function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (run supabase status -o env)`);
  return value;
}

const env = {
  apiUrl: need('SUPABASE_API_URL'),
  dbUrl: need('SUPABASE_DB_URL'),
  secretKey: need('SUPABASE_SECRET_KEY'),
};

const sql = postgres(env.dbUrl, { max: 2, onnotice: () => undefined });
const account = randomUUID();
const user = randomUUID();
const email = `a5-${user}@example.test`;

/** Runs `fn` as the Data API would for a request carrying this user's JWT at the given assurance level. */
async function asAuthenticated<T>(aal: 'aal1' | 'aal2', fn: (tx: postgres.TransactionSql) => Promise<T>) {
  return sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated', aal })}, true)`;
    await tx`set local role authenticated`;
    return fn(tx);
  });
}

beforeAll(async () => {
  await sql`insert into auth.users (id, email, aud, role) values (${user}, ${email}, 'authenticated', 'authenticated')`;
  await sql`insert into public.account (id, name) values (${account}, 'CR-016 A5 CI')`;
  await sql`insert into public.app_user (id, account_id, email) values (${user}, ${account}, ${email})`;
});

afterAll(async () => {
  await sql`delete from public.app_user where id = ${user}`;
  await sql`delete from public.account where id = ${account}`;
  await sql`delete from auth.users where id = ${user}`;
  await sql.end();
});

describe('CR-017 app_user.totp_enabled (real Postgres)', () => {
  it('US-096 RULE-091 Q-8 a new owner starts with the authenticator app off', async () => {
    const [row] = await sql<{ totp_enabled: boolean }[]>`
      select totp_enabled from public.app_user where id = ${user}`;
    expect(row?.totp_enabled).toBe(false);
  });

  it('US-096 TC-317 authenticated cannot change it, even at AAL2; the display name stays writable', async () => {
    await expect(
      asAuthenticated('aal2', (tx) => tx`update public.app_user set totp_enabled = true where id = ${user}`),
    ).rejects.toMatchObject({ code: '42501' }); // insufficient_privilege
    await expect(
      asAuthenticated(
        'aal2',
        (tx) => tx`insert into public.app_user (id, account_id, email, totp_enabled)
                   values (${randomUUID()}, ${account}, 'x@example.test', false)`,
      ),
    ).rejects.toMatchObject({ code: '42501' });
    const named = await asAuthenticated(
      'aal2',
      (tx) => tx`update public.app_user set display_name = 'A5' where id = ${user}`,
    );
    expect(named.count).toBe(1);
    const [row] = await sql<{ totp_enabled: boolean }[]>`
      select totp_enabled from public.app_user where id = ${user}`;
    expect(row?.totp_enabled).toBe(false);
    const [privileges] = await sql<{ realtime: boolean; anon: boolean }[]>`
      select has_column_privilege('msq_realtime', 'public.app_user', 'totp_enabled', 'SELECT,UPDATE') as realtime,
             has_column_privilege('anon', 'public.app_user', 'totp_enabled', 'SELECT,UPDATE') as anon`;
    expect(privileges).toEqual({ realtime: false, anon: false });
  });

  it('US-096 TC-317 NFR-004 an AAL1 claim reads and changes nothing; the same owner at AAL2 reads their row', async () => {
    const aal1 = await asAuthenticated('aal1', (tx) => tx`select id from public.app_user`);
    expect(aal1).toHaveLength(0);
    const changed = await asAuthenticated(
      'aal1',
      (tx) => tx`update public.app_user set display_name = 'AAL1' where id = ${user}`,
    );
    expect(changed.count).toBe(0);
    const aal2 = await asAuthenticated('aal2', (tx) => tx`select id from public.app_user`);
    expect(aal2.map((r) => r.id)).toEqual([user]);
    const missing = await sql<{ relname: string }[]>`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
        and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                          and p.policyname = c.relname || '_require_aal2' and p.permissive = 'RESTRICTIVE')`;
    expect(missing).toEqual([]);
  });
});

describe('CR-017 authenticator switch provider calls against GoTrue (TC-338, TC-339)', () => {
  it('US-096 TC-338 TC-339 a minted session (admin magic link, no e-mail) enrols and verifies a factor; the admin key lists and removes it', async () => {
    const provider = new SupabaseAuthProvider({ url: env.apiUrl, secretKey: env.secretKey });
    const ownerEmail = `owner-b2-${randomUUID()}@example.test`;
    const password = `ci-only-${randomUUID()}`;
    const { userId } = await provider.createUser(ownerEmail, password);

    const minted = await provider.mintSession(ownerEmail);
    const { factorId, otpauthUri } = await provider.enrollTotp(minted);
    await provider.signOut(minted);
    const secret = new URL(otpauthUri).searchParams.get('secret')!;
    expect(await provider.listFactorsAsAdmin(userId)).toEqual([
      { id: factorId, type: 'totp', status: 'unverified' },
    ]);

    const confirmSession = await provider.mintSession(ownerEmail);
    expect(await provider.verifyTotp(confirmSession, factorId, '000000')).toBe(false);
    expect(await provider.verifyTotp(confirmSession, factorId, totp(secret, new Date()))).toBe(true);
    await provider.signOut(confirmSession);
    expect(await provider.listFactorsAsAdmin(userId)).toEqual([
      { id: factorId, type: 'totp', status: 'verified' },
    ]);

    // Password sign-in sees the verified factor (the app then offers "Use my app").
    const signedIn = await provider.signInWithPassword(ownerEmail, password);
    expect(signedIn.ok && signedIn.factors.map((f) => f.status)).toEqual(['verified']);
    if (signedIn.ok) await provider.signOut(signedIn.accessToken);

    // Switch off: removed with the admin key, no session or AAL2 needed.
    await provider.deleteFactorAsAdmin(userId, factorId);
    expect(await provider.listFactorsAsAdmin(userId)).toEqual([]);
  });
});

describe('CR-017 B3 security review: password updates against GoTrue (SEC-031, SEC-032)', () => {
  it('SEC-031 SEC-032 PUT /user with an AAL1 session is refused once a factor is verified; the admin update sets the password and refuses more than 72 bytes', async () => {
    const provider = new SupabaseAuthProvider({ url: env.apiUrl, secretKey: env.secretKey });
    const ownerEmail = `owner-b3-${randomUUID()}@example.test`;
    const password = `ci-only-${randomUUID()}`;
    const { userId } = await provider.createUser(ownerEmail, password);
    const minted = await provider.mintSession(ownerEmail);
    const { factorId, otpauthUri } = await provider.enrollTotp(minted);
    const secret = new URL(otpauthUri).searchParams.get('secret')!;
    expect(await provider.verifyTotp(minted, factorId, totp(secret, new Date()))).toBe(true);
    await provider.signOut(minted);

    // API-122 keeps an AAL1 provider session (password only): GoTrue answers 401 insufficient_aal, a definite
    // refusal, and the password stays the same.
    const aal1 = await provider.signInWithPassword(ownerEmail, password);
    expect(aal1.ok).toBe(true);
    if (!aal1.ok) return;
    await expect(provider.updatePassword(aal1.accessToken, `ci-new-${randomUUID()}`)).resolves.toEqual({
      ok: false,
      reasons: [],
    });
    expect((await provider.signInWithPassword(ownerEmail, password)).ok).toBe(true);

    // The admin update (what API-124 and API-128 use) works without any session.
    const next = `ci-next-${randomUUID()}`;
    await expect(provider.setPasswordAsAdmin(userId, next)).resolves.toEqual({ ok: true });
    expect((await provider.signInWithPassword(ownerEmail, next)).ok).toBe(true);
    // 37 Arabic letters = 74 bytes: refused by the provider (the app refuses it before, as too_long).
    await expect(provider.setPasswordAsAdmin(userId, 'ب'.repeat(37))).resolves.toMatchObject({ ok: false });
    expect((await provider.signInWithPassword(ownerEmail, next)).ok).toBe(true);
    await provider.deleteFactorAsAdmin(userId, factorId);
  });
});
