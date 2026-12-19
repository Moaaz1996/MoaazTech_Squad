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
 * CR-018 migration 20261217000000_password_save_check.sql (data-model.md §2.11; RULE-099, NFR-026) applied on top
 * of a database that already holds sign-in, change and reset attempts, as on staging after CR-017 B3. Existing rows
 * are untouched (every new column null); the save columns only take values that fit (a sealed copy only while a
 * save is pending, with its token hash and deadline; only for change and reset); grants and policies are exactly as
 * before (ops tables stay server-only).
 */
const B3B = '20261217000000_password_save_check.sql';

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
  db.query(
    `select id, purpose, session_id, used_at, expires_at, password_set_at, completed_at from ops.auth_challenge
     order by id`,
  );

const hex64 = (ch: string) => ch.repeat(64); // a 64-character lower-case hex value, built from parts

function challenge(columns: Record<string, unknown>) {
  const base: Record<string, unknown> = {
    token_hash: `t-${Math.random()}`,
    account_id: a.accountId,
    user_id: a.userId,
    provider_session: Buffer.from('sealed'),
    expires_at: new Date(Date.now() + 5 * 60_000),
    purpose: 'password_reset',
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
  expect(files).toContain(B3B);
  expect(files.indexOf(B3B)).toBe(files.indexOf('20261216000000_password_change.sql') + 1);
  for (const file of files.filter((f) => f < B3B)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  a = await seedLegacyAccount(db, 'Account A', 'owner-a@example.test');
  const s = await db.query<{ id: string }>(
    `insert into ops.user_session (account_id, user_id, token_hash, ip_hash, last_activity_at)
     values ($1, $2, 'session-hash', null, now()) returning id`,
    [a.accountId, a.userId],
  );
  sessionId = s.rows[0]!.id;
  await challenge({ purpose: 'sign_in', password_change_required: true });
  await challenge({ purpose: 'password_change', session_id: sessionId, new_password_hmac: hex64('a') });
  await challenge({ password_set_at: new Date(), completed_at: new Date(), used_at: new Date() });
  before.policies = (await policies()).rows;
  before.grants = (await tableGrants()).rows;
  before.challenges = (await challenges()).rows;
  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, B3B), 'utf8'));
  for (const file of files.filter((f) => f > B3B && f < WAVE_C_FIRST)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
});
afterAll(async () => {
  await db.close();
});

describe('CR-018 B3b migration (RULE-099, NFR-026)', () => {
  it('US-102 TC-379 existing attempts are untouched (no save state); policies and grants are unchanged', async () => {
    expect((await challenges()).rows).toEqual(before.challenges);
    const saves = await db.query(
      `select 1 from ops.auth_challenge
       where save_state is not null or save_token_hash is not null or save_deadline is not null
          or pending_password is not null or save_finished_at is not null`,
    );
    expect(saves.rows).toEqual([]);
    expect((await policies()).rows).toEqual(before.policies);
    expect((await tableGrants()).rows).toEqual(before.grants);
    const opsGrants = await db.query(
      `select 1 from information_schema.role_table_grants
       where table_schema = 'ops' and table_name = 'auth_challenge' and grantee in ('anon', 'authenticated')`,
    );
    expect(opsGrants.rows).toEqual([]);
  });

  it('US-102 TC-378 TC-379 the save columns only take values that fit: a sealed copy only while pending, with token and deadline', async () => {
    const pending = {
      save_state: 'pending',
      save_token_hash: hex64('b'),
      save_deadline: new Date(Date.now() + 86_400_000),
      pending_password: Buffer.from('sealed copy'),
    };
    await challenge(pending);
    await challenge({
      purpose: 'password_change',
      session_id: sessionId,
      new_password_hmac: hex64('c'),
      ...pending,
      save_token_hash: hex64('d'),
    });
    await challenge({ save_state: 'saved', save_token_hash: hex64('e'), save_finished_at: new Date() });
    await challenge({ save_state: 'not_saved', save_finished_at: new Date() });
    const refused: Record<string, unknown>[] = [
      { purpose: 'sign_in', save_state: 'saved' }, // only change and reset
      { save_state: 'unknown' },
      { save_state: 'saved', pending_password: Buffer.from('x') }, // a copy only while pending
      { pending_password: Buffer.from('x') }, // null save state: a CHECK must not pass on null
      { save_finished_at: new Date() },
      { ...pending, save_token_hash: hex64('f'), pending_password: null }, // pending needs the copy
      { ...pending, save_token_hash: null },
      { ...pending, save_token_hash: hex64('9'), save_deadline: null },
      { save_state: 'saved', save_token_hash: 'not-hex' },
      { save_token_hash: hex64('8') }, // a token without a save
      { ...pending, save_finished_at: new Date(), save_token_hash: hex64('7') },
    ];
    for (const columns of refused) {
      await expect(challenge(columns), JSON.stringify(Object.keys(columns))).rejects.toThrow(
        /check constraint|violates/,
      );
    }
    // The token is unique (API-129 reads exactly one save).
    await expect(challenge({ save_state: 'saved', save_token_hash: hex64('e') })).rejects.toThrow(/unique/);
  });
});
