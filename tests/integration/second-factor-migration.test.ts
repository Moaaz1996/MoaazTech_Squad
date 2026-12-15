import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asUser, MIGRATIONS_DIR, migrationFiles, seedAccount, type SeededAccount } from './support/db';

/**
 * CR-016 slice A5 migration 20261215000000_optional_second_factor.sql (data-model.md §2.9, RULE-088, ADR-016
 * amendment CR-016) applied on top of a database that already holds owners, activity and sign-in challenges, as on
 * staging. TC-317 (database half): the new column is on for every existing owner and not writable through the Data
 * API (`authenticated`, even at AAL2), every `<table>_require_aal2` policy and every other policy and grant is
 * exactly as before, and an AAL1 (password-only) token still reads and changes nothing. The same checks on a real
 * Postgres: tests/supabase/second-factor.test.ts.
 */
const A5 = '20261215000000_optional_second_factor.sql';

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
  expect(files).toContain(A5);
  for (const file of files.filter((f) => f < A5)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  a = await seedAccount(db, 'Account A', 'owner-a@example.test');
  b = await seedAccount(db, 'Account B', 'owner-b@example.test');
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
  for (const file of files.filter((f) => f >= A5)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe('CR-016 A5 migration on existing data (RULE-088, data-model.md §2.9)', () => {
  it('US-096 RULE-088 Q-11 every existing owner keeps the second factor on; nothing else in app_user changes', async () => {
    expect((await userRows()).rows).toEqual(before.users);
    const flags = await db.query<{ second_factor_enabled: boolean }>(
      `select second_factor_enabled from public.app_user`,
    );
    expect(flags.rows).toEqual([{ second_factor_enabled: true }, { second_factor_enabled: true }]);
    const column = await db.query<{ is_nullable: string; column_default: string; data_type: string }>(
      `select is_nullable, column_default, data_type from information_schema.columns
       where table_schema = 'public' and table_name = 'app_user' and column_name = 'second_factor_enabled'`,
    );
    expect(column.rows).toEqual([{ is_nullable: 'NO', column_default: 'true', data_type: 'boolean' }]);
    await expect(
      db.query(`update public.app_user set second_factor_enabled = null where id = $1`, [a.userId]),
    ).rejects.toThrow(/null/);
    const fresh = await seedAccount(db, 'Account C', 'owner-c@example.test');
    const [row] = (
      await db.query<{ second_factor_enabled: boolean }>(
        `select second_factor_enabled from public.app_user where id = $1`,
        [fresh.userId],
      )
    ).rows;
    expect(row!.second_factor_enabled).toBe(true); // a new account starts with it on (Q-11)
  });

  it('US-096 TC-317 the column is not writable by authenticated, even at AAL2 (CR-016 §3.5 a)', async () => {
    const privileges = await db.query<{ priv: string; allowed: boolean }>(
      `select p.priv, has_column_privilege('authenticated', 'public.app_user', 'second_factor_enabled', p.priv) as allowed
       from unnest(array['SELECT', 'INSERT', 'UPDATE']) as p(priv) order by p.priv`,
    );
    expect(privileges.rows).toEqual([
      { priv: 'INSERT', allowed: false },
      { priv: 'SELECT', allowed: true },
      { priv: 'UPDATE', allowed: false },
    ]);
    await expect(
      asUser(db, a.userId, (tx) =>
        tx.query(`update public.app_user set second_factor_enabled = false where id = $1`, [a.userId]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, a.userId, (tx) =>
        tx.query(
          `insert into public.app_user (id, account_id, email, second_factor_enabled) values (gen_random_uuid(), $1, 'x@example.test', false)`,
          [a.accountId],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    const flag = await db.query<{ second_factor_enabled: boolean }>(
      `select second_factor_enabled from public.app_user where id = $1`,
      [a.userId],
    );
    expect(flag.rows[0]!.second_factor_enabled).toBe(true);
    for (const role of ['anon', 'msq_realtime']) {
      const res = await db.query<{ allowed: boolean }>(
        `select has_column_privilege($1, 'public.app_user', 'second_factor_enabled', 'SELECT,INSERT,UPDATE') as allowed`,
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
      const expected = c.column_name !== 'second_factor_enabled';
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

  it('FR-067 activity_log accepts mfa_disabled and keeps every earlier event, export_cancelled included', async () => {
    expect((await activityRows()).rows).toEqual(before.activity);
    const res = await db.query<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint
       where conrelid = 'public.activity_log'::regclass and conname = 'activity_log_event_check'`,
    );
    expect(res.rows).toHaveLength(1);
    for (const event of [
      'sign_in', 'sign_in_failed', 'lockout', 'mfa_enrolled', 'sign_out', 'key_added', 'key_removed',
      'channel_linked', 'channel_unlinked', 'export_requested', 'export_downloaded', 'delete_everything',
      'settings_changed', 'agent_deleted', 'export_cancelled', 'mfa_disabled',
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

  it('US-096 existing challenges become sign-in challenges; an enable challenge needs a session', async () => {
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
    await expect(insert('other', null)).rejects.toThrow(/auth_challenge_purpose_check/);
    const session = await db.query<{ id: string }>(
      `insert into ops.user_session (account_id, user_id, token_hash) values ($1, $2, 'sess') returning id`,
      [a.accountId, a.userId],
    );
    await expect(insert('sign_in', session.rows[0]!.id)).rejects.toThrow(/auth_challenge_purpose_check/);
    await insert('enable_second_factor', session.rows[0]!.id);
    const clientGrants = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants
       where table_schema = 'ops' and table_name = 'auth_challenge' and grantee in ('anon', 'authenticated')`,
    );
    expect(clientGrants.rows[0]!.n).toBe(0);
  });
});
