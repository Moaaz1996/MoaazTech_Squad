import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  asUser,
  MIGRATIONS_DIR,
  migrationFiles,
  seedLegacyAccount,
  type SeededAccount,
  WAVE_C_FIRST,
} from './support/db';

/**
 * CR-017 slices B1/B2 migration 20261215000000_sign_in_security.sql (data-model.md §2.10, RULE-089..RULE-091,
 * ADR-016 amendment CR-017; it replaces the never-applied CR-016 A5 file) applied on top of a database that already
 * holds owners, verified and unverified Supabase factors, recovery codes, activity and sign-in challenges, as on
 * staging. TC-335: an owner with a verified authenticator keeps the app on, every other owner starts with it off,
 * recovery codes are deleted. TC-317 (database half): the new column is not writable through the Data API
 * (`authenticated`, even at AAL2), every `<table>_require_aal2` policy and every other policy and grant is exactly as
 * before, and an AAL1 (password-only) token still reads and changes nothing. The same checks on a real Postgres:
 * tests/supabase/second-factor.test.ts.
 */
const B1 = '20261215000000_sign_in_security.sql';

let db: PGlite;
let a: SeededAccount;
let b: SeededAccount;
const before: Record<string, unknown[]> = {};

const userRows = () =>
  db.query(
    `select id, account_id, email, role, display_name, created_at, updated_at from public.app_user order by id`,
  );
const policies = () =>
  db.query(
    `select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies
     order by schemaname, tablename, policyname`,
  );
const tableGrants = () =>
  db.query(
    `select table_schema, table_name, grantee, privilege_type from information_schema.role_table_grants
     where grantee in ('anon', 'authenticated', 'msq_realtime')
     order by table_schema, table_name, grantee, privilege_type`,
  );
const activityRows = () => db.query(`select id, event, created_at from public.activity_log order by id`);
const challengeRows = () =>
  db.query(`select id, token_hash, user_id, enroll_factor_id, used_at from ops.auth_challenge order by id`);

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  const files = migrationFiles();
  expect(files).toContain(B1);
  expect(files).not.toContain('20261215000000_optional_second_factor.sql');
  for (const file of files.filter((f) => f < B1)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  a = await seedLegacyAccount(db, 'Account A', 'owner-a@example.test');
  b = await seedLegacyAccount(db, 'Account B', 'owner-b@example.test');
  // Supabase Auth's factor table (types as in supabase/auth migrations): A has a verified TOTP factor (the staging
  // owner, Q-9), B only an unverified one (an abandoned set-up) and a verified non-TOTP factor.
  await db.exec(`
    create type auth.factor_type as enum ('totp', 'webauthn', 'phone');
    create type auth.factor_status as enum ('unverified', 'verified');
    create table auth.mfa_factors (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users (id) on delete cascade,
      factor_type auth.factor_type not null,
      status auth.factor_status not null
    );`);
  await db.query(
    `insert into auth.mfa_factors (user_id, factor_type, status) values ($1, 'totp', 'verified')`,
    [a.userId],
  );
  await db.query(
    `insert into auth.mfa_factors (user_id, factor_type, status) values ($1, 'totp', 'unverified'), ($1, 'phone', 'verified')`,
    [b.userId],
  );
  for (let i = 0; i < 10; i += 1) {
    await db.query(`insert into ops.mfa_recovery_code (user_id, code_hash) values ($1, $2)`, [
      a.userId,
      `scrypt$seed${i}`,
    ]);
  }
  await db.query(`update public.app_user set display_name = 'Owner A' where id = $1`, [a.userId]);
  for (const event of ['sign_in', 'mfa_enrolled', 'export_cancelled']) {
    await db.query(`insert into public.activity_log (account_id, event) values ($1, $2)`, [
      a.accountId,
      event,
    ]);
  }
  await expect(
    db.query(`insert into public.activity_log (account_id, event) values ($1, 'mfa_disabled')`, [
      a.accountId,
    ]),
  ).rejects.toThrow(/activity_log_event_check/);
  await db.query(
    `insert into ops.auth_challenge (token_hash, account_id, user_id, provider_session, expires_at)
     values ('h1', $1, $2, '\\x00', now() + interval '5 minutes')`,
    [a.accountId, a.userId],
  );
  before.users = (await userRows()).rows;
  before.policies = (await policies()).rows;
  before.grants = (await tableGrants()).rows;
  before.activity = (await activityRows()).rows;
  before.challenges = (await challengeRows()).rows;
  for (const file of files.filter((f) => f >= B1 && f < WAVE_C_FIRST)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe('CR-017 B1/B2 migration on existing data (RULE-091, data-model.md §2.10)', () => {
  it('US-096 TC-335 RULE-091 EC-130 an owner with a verified authenticator keeps the app on; the others start off; nothing else in app_user changes', async () => {
    // Only `updated_at` of the owner whose setting was switched on moves (the table's set_updated_at trigger).
    const withoutUpdatedAt = (rows: unknown[]) =>
      (rows as Record<string, unknown>[]).map((row) =>
        Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'updated_at')),
      );
    expect(withoutUpdatedAt((await userRows()).rows)).toEqual(withoutUpdatedAt(before.users!));
    const unchanged = (rows: unknown[]) => (rows as { id: string }[]).find((r) => r.id === b.userId);
    expect(unchanged((await userRows()).rows)).toEqual(unchanged(before.users!));
    const flags = await db.query<{ id: string; totp_enabled: boolean }>(
      `select id, totp_enabled from public.app_user order by id`,
    );
    expect(Object.fromEntries(flags.rows.map((r) => [r.id, r.totp_enabled]))).toEqual({
      [a.userId]: true,
      [b.userId]: false,
    });
    const column = await db.query<{ is_nullable: string; column_default: string; data_type: string }>(
      `select is_nullable, column_default, data_type from information_schema.columns
       where table_schema = 'public' and table_name = 'app_user' and column_name = 'totp_enabled'`,
    );
    expect(column.rows).toEqual([{ is_nullable: 'NO', column_default: 'false', data_type: 'boolean' }]);
    await expect(
      db.query(`update public.app_user set totp_enabled = null where id = $1`, [a.userId]),
    ).rejects.toThrow(/null/);
    const fresh = await seedLegacyAccount(db, 'Account C', 'owner-c@example.test');
    const [row] = (
      await db.query<{ totp_enabled: boolean }>(`select totp_enabled from public.app_user where id = $1`, [
        fresh.userId,
      ])
    ).rows;
    expect(row!.totp_enabled).toBe(false); // a new account starts with the app off (RULE-091, Q-8)
    // The provider's factors are not touched by the migration.
    const factors = await db.query(`select 1 from auth.mfa_factors`);
    expect(factors.rows).toHaveLength(3);
  });

  it('US-096 TC-335 Q-7 recovery codes are removed with their table', async () => {
    const table = await db.query(`select to_regclass('ops.mfa_recovery_code') as t`);
    expect(table.rows).toEqual([{ t: null }]);
  });

  it('US-098 RULE-094 ops.auth_email_code holds a 64-hex hash only, server-side only, with the purpose and binding rules', async () => {
    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'ops' and table_name = 'auth_email_code'
       order by column_name`,
    );
    expect(columns.rows.map((c) => c.column_name)).toEqual([
      'account_id', 'attempts', 'challenge_id', 'code_hash', 'created_at', 'delivery_id', 'expires_at', 'id',
      'purpose', 'session_id', 'superseded_at', 'used_at', 'user_id',
    ]); // prettier-ignore
    const session = await db.query<{ id: string }>(
      `insert into ops.user_session (account_id, user_id, token_hash) values ($1, $2, 'sess-code') returning id`,
      [a.accountId, a.userId],
    );
    const insert = (hash: string, purpose = 'reauthenticate', minutes = 10) =>
      db.query(
        `insert into ops.auth_email_code (account_id, user_id, purpose, session_id, code_hash, expires_at)
         values ($1, $2, $3, $4, $5, now() + make_interval(mins => $6))`,
        [a.accountId, a.userId, purpose, session.rows[0]!.id, hash, minutes],
      );
    await expect(insert('739214')).rejects.toThrow(/check/);
    await expect(insert('a'.repeat(64), 'reauthenticate', 11)).rejects.toThrow(
      /auth_email_code_expiry_check/,
    );
    await expect(insert('a'.repeat(64), 'sign_in')).rejects.toThrow(/auth_email_code_challenge_check/);
    await insert('a'.repeat(64));
    const clientGrants = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants
       where table_schema = 'ops' and table_name = 'auth_email_code' and grantee in ('anon', 'authenticated')`,
    );
    expect(clientGrants.rows[0]!.n).toBe(0);
    const rls = await db.query<{ relrowsecurity: boolean }>(
      `select relrowsecurity from pg_class where oid = 'ops.auth_email_code'::regclass`,
    );
    expect(rls.rows[0]!.relrowsecurity).toBe(true);
  });

  it('US-096 TC-317 the column is not writable by authenticated, even at AAL2 (CR-016 §3.5 a, kept by CR-017)', async () => {
    const privileges = await db.query<{ priv: string; allowed: boolean }>(
      `select p.priv, has_column_privilege('authenticated', 'public.app_user', 'totp_enabled', p.priv) as allowed
       from unnest(array['SELECT', 'INSERT', 'UPDATE']) as p(priv) order by p.priv`,
    );
    expect(privileges.rows).toEqual([
      { priv: 'INSERT', allowed: false },
      { priv: 'SELECT', allowed: true },
      { priv: 'UPDATE', allowed: false },
    ]);
    await expect(
      asUser(db, a.userId, (tx) =>
        tx.query(`update public.app_user set totp_enabled = false where id = $1`, [a.userId]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, a.userId, (tx) =>
        tx.query(
          `insert into public.app_user (id, account_id, email, totp_enabled) values (gen_random_uuid(), $1, 'x@example.test', false)`,
          [a.accountId],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    const flag = await db.query<{ totp_enabled: boolean }>(
      `select totp_enabled from public.app_user where id = $1`,
      [a.userId],
    );
    expect(flag.rows[0]!.totp_enabled).toBe(true); // unchanged by the refused writes
    for (const role of ['anon', 'msq_realtime']) {
      const res = await db.query<{ allowed: boolean }>(
        `select has_column_privilege($1, 'public.app_user', 'totp_enabled', 'SELECT,INSERT,UPDATE') as allowed`,
        [role],
      );
      expect(res.rows[0]!.allowed, role).toBe(false);
    }
  });

  it('ADR-016 the other app_user columns keep exactly the privileges they had (display name still writable at AAL2, own row only)', async () => {
    const res = await asUser(db, a.userId, (tx) =>
      tx.query(`update public.app_user set display_name = 'Owner A2' where id = $1`, [a.userId]),
    );
    expect(res.affectedRows).toBe(1);
    const other = await asUser(db, a.userId, (tx) =>
      tx.query(`update public.app_user set display_name = 'Hijack' where id = $1`, [b.userId]),
    );
    expect(other.affectedRows ?? 0).toBe(0);
    const columns = await db.query<{ column_name: string; ins: boolean; upd: boolean }>(
      `select column_name,
              has_column_privilege('authenticated', 'public.app_user', column_name, 'INSERT') as ins,
              has_column_privilege('authenticated', 'public.app_user', column_name, 'UPDATE') as upd
       from information_schema.columns where table_schema = 'public' and table_name = 'app_user'
       order by column_name`,
    );
    for (const c of columns.rows) {
      const expected = c.column_name !== 'totp_enabled';
      expect([c.column_name, c.ins, c.upd]).toEqual([c.column_name, expected, expected]);
    }
    await db.query(`update public.app_user set display_name = 'Owner A' where id = $1`, [a.userId]);
  });

  it('US-096 TC-317 NFR-004 SEC-001 every policy, the aal2 policies included, is unchanged; grants change only for app_user insert and update', async () => {
    expect((await policies()).rows).toEqual(before.policies);
    const aal2 = await db.query<{ tablename: string }>(
      `select c.relname as tablename from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                           and p.policyname = c.relname || '_require_aal2' and p.permissive = 'RESTRICTIVE')`,
    );
    expect(aal2.rows).toEqual([]);
    const after = (await tableGrants()).rows as {
      table_name: string;
      grantee: string;
      privilege_type: string;
    }[];
    const key = (g: { table_name: string; grantee: string; privilege_type: string }) =>
      `${g.table_name}:${g.grantee}:${g.privilege_type}`;
    const beforeKeys = new Set((before.grants as typeof after).map(key));
    const afterKeys = new Set(after.map(key));
    expect([...afterKeys].filter((k) => !beforeKeys.has(k))).toEqual([]); // nothing new is granted
    expect([...beforeKeys].filter((k) => !afterKeys.has(k)).sort()).toEqual([
      'app_user:authenticated:INSERT',
      'app_user:authenticated:UPDATE',
    ]);
  });

  it('US-096 TC-317 an AAL1 (password-only) token reads and changes nothing in any public table', async () => {
    const tables = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and has_table_privilege('authenticated', c.oid, 'SELECT') -- the others are closed to the role anyway
       order by c.relname`,
    );
    expect(tables.rows.length).toBeGreaterThan(30);
    for (const { relname } of tables.rows) {
      const count = await asUser(
        db,
        a.userId,
        async (tx) =>
          (await tx.query<{ n: number }>(`select count(*)::int as n from public.${relname}`)).rows[0]!.n,
        'aal1',
      );
      expect(count, relname).toBe(0);
    }
    const updated = await asUser(
      db,
      a.userId,
      (tx) => tx.query(`update public.app_user set display_name = 'AAL1' where id = $1`, [a.userId]),
      'aal1',
    );
    expect(updated.affectedRows ?? 0).toBe(0);
    // The same owner at AAL2 sees their own row (the policies are not simply closed).
    const seen = await asUser(db, a.userId, (tx) => tx.query(`select id from public.app_user`));
    expect(seen.rows).toEqual([{ id: a.userId }]);
  });

  it('FR-067 activity_log accepts the CR-017 events and keeps every earlier event, export_cancelled included', async () => {
    expect((await activityRows()).rows).toEqual(before.activity);
    const res = await db.query<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint
       where conrelid = 'public.activity_log'::regclass and conname = 'activity_log_event_check'`,
    );
    expect(res.rows).toHaveLength(1);
    for (const event of [
      'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
      'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded', 'delete_everything',
      'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled', 'password_changed', 'password_reset',
    ]) {
      expect(res.rows[0]!.def).toContain(`'${event}'`);
    } // prettier-ignore
    await db.query(`insert into public.activity_log (account_id, event) values ($1, 'mfa_disabled')`, [
      a.accountId,
    ]);
    await expect(
      db.query(`insert into public.activity_log (account_id, event) values ($1, 'mfa_off')`, [a.accountId]),
    ).rejects.toThrow(/activity_log_event_check/);
  });

  it('US-096 existing challenges become sign-in challenges; an authenticator set-up needs a session; 30 minutes at most', async () => {
    expect((await challengeRows()).rows).toEqual(before.challenges);
    const purposes = await db.query<{ purpose: string; session_id: string | null }>(
      `select purpose, session_id from ops.auth_challenge`,
    );
    expect(purposes.rows).toEqual([{ purpose: 'sign_in', session_id: null }]);
    const insert = (purpose: string, session: string | null) =>
      db.query(
        `insert into ops.auth_challenge (token_hash, account_id, user_id, provider_session, expires_at, purpose, session_id)
         values (gen_random_uuid()::text, $1, $2, '\\x00', now(), $3, $4)`,
        [a.accountId, a.userId, purpose, session],
      );
    await expect(insert('enable_second_factor', null)).rejects.toThrow(/auth_challenge_purpose_check/);
    await expect(insert('authenticator_on', null)).rejects.toThrow(/auth_challenge_session_check/);
    await expect(insert('other', null)).rejects.toThrow(/auth_challenge_purpose_check/);
    const session = await db.query<{ id: string }>(
      `insert into ops.user_session (account_id, user_id, token_hash) values ($1, $2, 'sess') returning id`,
      [a.accountId, a.userId],
    );
    await expect(insert('sign_in', session.rows[0]!.id)).rejects.toThrow(/auth_challenge_session_check/);
    await insert('authenticator_on', session.rows[0]!.id);
    await expect(
      db.query(
        `insert into ops.auth_challenge (token_hash, account_id, user_id, provider_session, expires_at)
         values ('late', $1, $2, '\\x00', now() + interval '31 minutes')`,
        [a.accountId, a.userId],
      ),
    ).rejects.toThrow(/auth_challenge_max_window_check/);
    const clientGrants = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants
       where table_schema = 'ops' and table_name = 'auth_challenge' and grantee in ('anon', 'authenticated')`,
    );
    expect(clientGrants.rows[0]!.n).toBe(0);
  });
});
