import { randomUUID } from 'node:crypto';

import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SupabaseAuthProvider } from '@/modules/auth';

import { totp } from '../support/totp';

/**
 * CR-016 slice A5 on the Supabase local stack (real Postgres and real GoTrue, the versions staging runs):
 * migration 20261215000000_optional_second_factor.sql (data-model.md §2.9, RULE-088) and the provider calls of
 * API-117. TC-317: the new column is on for new owners and not writable by `authenticated`, even at AAL2 (the
 * role the Data API uses; the local stack also exposes no schema, `supabase/config.toml` `[api] schemas = []`);
 * an AAL1 claim reads nothing (`<table>_require_aal2`); `msq_realtime` has no access to it. TC-314: GoTrue removes a
 * verified factor only with the AAL2 token of the verify step. The same database checks on PGlite, with existing
 * rows: tests/integration/second-factor-migration.test.ts.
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

describe('CR-016 app_user.second_factor_enabled (real Postgres)', () => {
  it('US-096 RULE-088 Q-11 a new owner starts with the second factor on', async () => {
    const [row] = await sql<{ second_factor_enabled: boolean }[]>`
      select second_factor_enabled from public.app_user where id = ${user}`;
    expect(row?.second_factor_enabled).toBe(true);
  });

  it('US-096 TC-317 authenticated cannot change it, even at AAL2; the display name stays writable', async () => {
    await expect(
      asAuthenticated(
        'aal2',
        (tx) => tx`update public.app_user set second_factor_enabled = false where id = ${user}`,
      ),
    ).rejects.toMatchObject({ code: '42501' }); // insufficient_privilege
    await expect(
      asAuthenticated(
        'aal2',
        (tx) => tx`insert into public.app_user (id, account_id, email, second_factor_enabled)
                   values (${randomUUID()}, ${account}, 'x@example.test', false)`,
      ),
    ).rejects.toMatchObject({ code: '42501' });
    const named = await asAuthenticated(
      'aal2',
      (tx) => tx`update public.app_user set display_name = 'A5' where id = ${user}`,
    );
    expect(named.count).toBe(1);
    const [row] = await sql<{ second_factor_enabled: boolean }[]>`
      select second_factor_enabled from public.app_user where id = ${user}`;
    expect(row?.second_factor_enabled).toBe(true);
    const [privileges] = await sql<{ realtime: boolean; anon: boolean }[]>`
      select has_column_privilege('msq_realtime', 'public.app_user', 'second_factor_enabled', 'SELECT,UPDATE') as realtime,
             has_column_privilege('anon', 'public.app_user', 'second_factor_enabled', 'SELECT,UPDATE') as anon`;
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

describe('CR-016 API-117 provider calls against GoTrue (TC-314)', () => {
  it('US-096 TC-314 a verified factor is removed only with the AAL2 token of the verify step', async () => {
    const provider = new SupabaseAuthProvider({ url: env.apiUrl, secretKey: env.secretKey });
    const ownerEmail = `owner-a5-${randomUUID()}@example.test`;
    const password = `ci-only-${randomUUID()}`;
    await provider.createUser(ownerEmail, password);
    const first = await provider.signInWithPassword(ownerEmail, password);
    if (!first.ok) throw new Error('sign-in failed');
    const { factorId, otpauthUri } = await provider.enrollTotp(first.accessToken);
    const secret = new URL(otpauthUri).searchParams.get('secret')!;
    expect(await provider.verifyTotp(first.accessToken, factorId, totp(secret, new Date()))).toBe(true);
    await provider.signOut(first.accessToken);

    const again = await provider.signInWithPassword(ownerEmail, password);
    if (!again.ok) throw new Error('sign-in failed');
    // AAL1 (password only): GoTrue refuses (422 insufficient_aal), reported as SERVICE_UNAVAILABLE.
    await expect(provider.unenrollFactor(again.accessToken, factorId)).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
    expect(await provider.verifyTotpForAal2(again.accessToken, factorId, '000000')).toBeNull();
    // A fresh 30-second step, so GoTrue does not refuse a code it has just accepted.
    await new Promise((resolve) => setTimeout(resolve, 31_000));
    const aal2 = await provider.verifyTotpForAal2(again.accessToken, factorId, totp(secret, new Date()));
    expect(typeof aal2).toBe('string');
    const claims = JSON.parse(Buffer.from(aal2!.split('.')[1]!, 'base64url').toString('utf8')) as {
      aal: string;
    };
    expect(claims.aal).toBe('aal2');
    await provider.unenrollFactor(aal2!, factorId);
    await provider.signOut(aal2!);
    const after = await provider.signInWithPassword(ownerEmail, password);
    expect(after.ok && after.factors).toEqual([]);
    if (after.ok) await provider.signOut(after.accessToken);
  });
});
