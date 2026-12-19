import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  MIGRATIONS_DIR,
  migrationFiles,
  seedLegacyAccount,
  type SeededAccount,
  WAVE_C_FIRST,
} from './support/db';

/**
 * CR-017 slice B3 migration 20261216000000_password_change.sql (data-model.md §2.10; RULE-092, RULE-095, RULE-096)
 * applied on top of a database that already holds sessions and sign-in / set-up challenges, as on staging after B1/B2.
 * Existing sessions are not marked (RULE-096 applies from the next sign-in); existing challenges are untouched; the
 * new columns only take values that fit their purpose; grants and policies are exactly as before (ops tables stay
 * server-only). No password and no password length can be stored.
 */
const B3 = '20261216000000_password_change.sql';

let db: PGlite;
let a: SeededAccount;
let sessionId: string;
const before: Record<string, unknown[]> = {};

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
const challenges = () =>
  db.query(`select id, purpose, session_id, used_at, expires_at from ops.auth_challenge order by id`);

function challenge(columns: Record<string, unknown>) {
  const base: Record<string, unknown> = {
    token_hash: `t-${Math.random()}`,
    account_id: a.accountId,
    user_id: a.userId,
    provider_session: Buffer.from('sealed'),
    expires_at: new Date(Date.now() + 5 * 60_000),
    purpose: 'sign_in',
    ...columns,
  };
  const keys = Object.keys(base);
  return db.query(
    `insert into ops.auth_challenge (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(base),
  );
}

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  const files = migrationFiles();
  expect(files).toContain(B3);
  expect(files.indexOf(B3)).toBe(files.indexOf('20261215000000_sign_in_security.sql') + 1);
  for (const file of files.filter((f) => f < B3)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  a = await seedLegacyAccount(db, 'Account A', 'owner-a@example.test');
  const s = await db.query<{ id: string }>(
    `insert into ops.user_session (account_id, user_id, token_hash, ip_hash, last_activity_at)
     values ($1, $2, 'session-hash', null, now()) returning id`,
    [a.accountId, a.userId],
  );
  sessionId = s.rows[0]!.id;
  await challenge({ purpose: 'sign_in' });
  await challenge({ purpose: 'authenticator_on', session_id: sessionId, enroll_factor_id: 'f-1' });
  before.policies = (await policies()).rows;
  before.grants = (await tableGrants()).rows;
  before.challenges = (await challenges()).rows;
  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, B3), 'utf8'));
  for (const file of files.filter((f) => f > B3 && f < WAVE_C_FIRST)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
});
afterAll(async () => {
  await db.close();
});

describe('CR-017 B3 migration (RULE-092, RULE-095, RULE-096)', () => {
  it('US-099 TC-358 existing sessions are not marked; existing challenges, policies and grants are unchanged', async () => {
    const rows = await db.query<{ password_change_required: boolean }>(
      `select password_change_required from ops.user_session where id = $1`,
      [sessionId],
    );
    expect(rows.rows).toEqual([{ password_change_required: false }]);
    expect((await challenges()).rows).toEqual(before.challenges);
    expect((await policies()).rows).toEqual(before.policies);
    expect((await tableGrants()).rows).toEqual(before.grants);
    const opsGrants = await db.query(
      `select 1 from information_schema.role_table_grants
       where table_schema = 'ops' and table_name in ('user_session', 'auth_challenge')
         and grantee in ('anon', 'authenticated')`,
    );
    expect(opsGrants.rows).toEqual([]);
  });

  it('US-099 US-100 TC-358 the new columns only take values that fit their purpose', async () => {
    const hmac = 'c0de'.repeat(16); // a 64-character lower-case hex value, built from parts
    await challenge({ purpose: 'sign_in', password_change_required: true });
    await challenge({ purpose: 'password_change', session_id: sessionId, new_password_hmac: hmac });
    await challenge({
      purpose: 'password_reset',
      email_verified_at: new Date(),
      totp_verified_at: new Date(),
    });
    await challenge({
      purpose: 'password_reset',
      password_set_at: new Date(),
      completed_at: new Date(),
      used_at: new Date(),
    });
    const refused: Record<string, unknown>[] = [
      { purpose: 'password_change', session_id: sessionId }, // EC-142: no binding of the new password
      { purpose: 'password_change', session_id: sessionId, new_password_hmac: 'not-hex' },
      { purpose: 'password_change', session_id: sessionId, new_password_hmac: hmac.toUpperCase() },
      { purpose: 'sign_in', new_password_hmac: hmac },
      { purpose: 'password_reset', password_change_required: false },
      { purpose: 'sign_in', email_verified_at: new Date() },
      { purpose: 'authenticator_on', session_id: sessionId, totp_verified_at: new Date() },
      { purpose: 'sign_in', password_set_at: new Date() },
      { purpose: 'authenticator_on', session_id: sessionId, completed_at: new Date() },
    ];
    for (const columns of refused) {
      await expect(challenge(columns), JSON.stringify(columns)).rejects.toThrow(/check constraint/);
    }
  });

  it('US-099 TC-358 no column can hold a password or its length', async () => {
    const columns = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema in ('ops', 'public') and (column_name like '%password%' or column_name like '%length%')
       order by table_name, column_name`,
    );
    expect(columns.rows).toEqual([
      { table_name: 'auth_challenge', column_name: 'new_password_hmac' },
      { table_name: 'auth_challenge', column_name: 'password_change_required' },
      { table_name: 'auth_challenge', column_name: 'password_set_at' },
      // CR-018 (20261217000000): the new password sealed with the key-encryption key, only while a save is
      // pending (never in clear; password-save-migration.test.ts checks its constraints).
      { table_name: 'auth_challenge', column_name: 'pending_password' },
      { table_name: 'user_session', column_name: 'password_change_required' },
    ]);
  });
});
