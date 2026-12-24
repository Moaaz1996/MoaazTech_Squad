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
 * CR-020 C1 migrations M1..M4 (ADR-036; US-119, TC-456) rehearsed on a copy shaped like staging: existing data
 * becomes "account 1" (and every other existing account), row counts are unchanged, every private row gets its
 * owner, the person moves to `identity.login`, and each step stops with the list of conflicts instead of guessing.
 */
const C1 = migrationFiles().filter(
  (f) => f >= WAVE_C_FIRST && f.startsWith('20261219') && f.includes('_wave_c_'),
);

async function legacyDb(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles().filter((f) => f < WAVE_C_FIRST)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  return db;
}

const apply = async (db: PGlite, files: readonly string[]) => {
  for (const file of files) await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
};

/** Row counts of every base table in the app schemas (the rehearsal record). */
async function counts(db: PGlite): Promise<Record<string, number>> {
  const tables = await db.query<{ t: string }>(
    `select table_schema || '.' || table_name as t from information_schema.tables
     where table_schema in ('public', 'ops', 'secure') and table_type = 'BASE TABLE' order by 1`,
  );
  const out: Record<string, number> = {};
  for (const { t } of tables.rows) {
    const [schema, name] = t.split('.') as [string, string];
    out[t] = (
      await db.query<{ n: number }>(`select count(*)::int as n from "${schema}"."${name}"`)
    ).rows[0]!.n;
  }
  return out;
}

describe('TC-456 ADR-036 C1 migrations on existing data', () => {
  let db: PGlite;
  let a: SeededAccount;
  let b: SeededAccount;
  let before: Record<string, number>;

  beforeAll(async () => {
    expect(C1).toEqual([
      '20261219000000_wave_c_roles_and_context.sql',
      '20261219010000_wave_c_account_model.sql',
      '20261219020000_wave_c_private_items.sql',
      '20261219030000_wave_c_identity.sql',
    ]);
    db = await legacyDb();
    a = await seedLegacyAccount(db, 'Account 1', 'Owner-1@Example.test');
    b = await seedLegacyAccount(db, 'Account 2', 'owner-2@example.test');
    await db.query(`update public.app_user set totp_enabled = true where id = $1`, [a.userId]);
    for (const acc of [a, b]) {
      const thread = (
        await db.query<{ id: string }>(
          `insert into public.thread (account_id, title) values ($1, 'T') returning id`,
          [acc.accountId],
        )
      ).rows[0]!.id;
      await db.query(
        `insert into public.message (account_id, thread_id, author_type, content) values ($1, $2, 'owner', 'hi')`,
        [acc.accountId, thread],
      );
      await db.query(`insert into public.note (account_id, body) values ($1, 'n')`, [acc.accountId]);
      await db.query(
        `insert into ops.job (account_id, kind, payload, status) values ($1, 'notification.deliver', '{}', 'queued')`,
        [acc.accountId],
      );
      await db.query(
        `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
         values ($1, $2, md5(random()::text), now(), now())`,
        [acc.accountId, acc.userId],
      );
    }
    before = await counts(db);
    await apply(db, C1);
  }, 120_000);
  afterAll(async () => db.close());

  it('TC-456 row counts of every existing table are unchanged; the new tables hold one row per account or person', async () => {
    const after = await counts(db);
    for (const [t, n] of Object.entries(before)) expect(after[t], t).toBe(n);
    expect(after['public.membership']).toBe(2);
    expect(after['public.account_limit']).toBe(2);
    const logins = await db.query<{
      user_id: string;
      email_norm: string;
      totp_enabled: boolean;
      last_account_id: string;
    }>(`select user_id, email_norm, totp_enabled, last_account_id from identity.login order by email_norm`);
    expect(logins.rows).toEqual([
      {
        user_id: a.userId,
        email_norm: 'owner-1@example.test',
        totp_enabled: true,
        last_account_id: a.accountId,
      },
      {
        user_id: b.userId,
        email_norm: 'owner-2@example.test',
        totp_enabled: false,
        last_account_id: b.accountId,
      },
    ]);
  });

  it('US-119 ADR-036 existing accounts are active individual EU accounts with their owner as the only member', async () => {
    const accounts = await db.query(
      `select a.type, a.region, a.state, m.role, m.state as member_state, m.user_id
       from public.account a join public.membership m on m.account_id = a.id order by a.name`,
    );
    expect(accounts.rows).toEqual([
      {
        type: 'individual',
        region: 'eu',
        state: 'active',
        role: 'owner',
        member_state: 'active',
        user_id: a.userId,
      },
      {
        type: 'individual',
        region: 'eu',
        state: 'active',
        role: 'owner',
        member_state: 'active',
        user_id: b.userId,
      },
    ]);
    const columns = await db.query(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'app_user' and column_name in ('account_id', 'role', 'totp_enabled')`,
    );
    expect(columns.rows).toEqual([]);
  });

  it('US-119 RULE-118 every private row and every queued job belongs to its account owner', async () => {
    for (const t of ['public.thread', 'public.message', 'public.note']) {
      const wrong = await db.query(
        `select x.account_id from ${t} x join public.membership m on m.account_id = x.account_id and m.role = 'owner'
         where x.owner_user_id is distinct from m.user_id`,
      );
      expect(wrong.rows, t).toEqual([]);
    }
    const jobs = await db.query<{ ok: boolean }>(
      `select bool_and(j.user_id = m.user_id) as ok from ops.job j
       join public.membership m on m.account_id = j.account_id and m.role = 'owner'`,
    );
    expect(jobs.rows[0]!.ok).toBe(true);
  });

  it('ADR-036 M1 is idempotent where the design says so: roles that already exist are kept', async () => {
    const fresh = await legacyDb();
    try {
      await fresh.exec(`create role msq_app nologin; create role msq_system nologin bypassrls;`);
      await apply(fresh, C1.slice(0, 1));
      const roles = await fresh.query(`select rolname from pg_roles where rolname like 'msq\\_%' order by 1`);
      expect(roles.rows.map((r) => (r as { rolname: string }).rolname)).toEqual(
        expect.arrayContaining(['msq_app', 'msq_global', 'msq_staff', 'msq_system']),
      );
    } finally {
      await fresh.close();
    }
  });
});

describe('TC-456 ADR-036 stop and list: a conflicting copy is refused and left unchanged', () => {
  it('TC-456 M2 lists an account without an owner and a second person in an individual account; nothing changes', async () => {
    const db = await legacyDb();
    try {
      const a = await seedLegacyAccount(db, 'Account 1', 'owner@example.test');
      const orphan = (
        await db.query<{ id: string }>(`insert into public.account (name) values ('Orphan') returning id`)
      ).rows[0]!.id;
      const second = (
        await db.query<{ id: string }>(
          `insert into auth.users (email) values ('second@example.test') returning id`,
        )
      ).rows[0]!.id;
      await db.query(
        `insert into public.app_user (id, account_id, email, role) values ($1, $2, $3, 'owner')`,
        [second, a.accountId, 'second@example.test'],
      );
      await apply(db, C1.slice(0, 1));
      const before = await counts(db);
      let message = '';
      try {
        await apply(db, C1.slice(1, 2));
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain('WAVE_C_M2_CONFLICTS');
      expect(message).toContain(`account ${orphan}: no owner`);
      expect(message).toContain(`account ${a.accountId}: 2 owners`);
      expect(await counts(db)).toEqual(before);
      const membership = await db.query(`select to_regclass('public.membership') as t`);
      expect(membership.rows).toEqual([{ t: null }]);
    } finally {
      await db.close();
    }
  });

  it('TC-456 M4 lists two people who share an e-mail address', async () => {
    const db = await legacyDb();
    try {
      await seedLegacyAccount(db, 'Account 1', 'same@example.test');
      await seedLegacyAccount(db, 'Account 2', 'SAME@example.test ');
      await apply(db, C1.slice(0, 3));
      let message = '';
      try {
        await apply(db, C1.slice(3));
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain('WAVE_C_M4_CONFLICTS');
      expect(message).toContain('e-mail used by 2 people');
      expect((await db.query(`select to_regclass('identity.login') as t`)).rows).toEqual([{ t: null }]);
    } finally {
      await db.close();
    }
  });
});
