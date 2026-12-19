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
 * CR-016 migration 20261214000000_export_cancelled.sql (data-model.md §2.9, ENH-003, RULE-086) applied on top of
 * a database that already holds exports in every earlier status, as on staging: existing rows stay as they were,
 * `cancelled` becomes a valid status, a cancelled export frees the account at once (the one-in-progress index
 * stays on queued and building), and grants and policies are exactly what they were, so nothing new becomes
 * writable through the Data API. The same checks on a real Postgres: tests/supabase/export-cancelled.test.ts.
 */
const CR016 = '20261214000000_export_cancelled.sql';
const EARLIER_STATUSES = ['queued', 'building', 'ready', 'expired', 'failed'] as const;

let db: PGlite;
let a: SeededAccount;
let b: SeededAccount;
let c: SeededAccount;
const before: { rows: unknown[]; grants: unknown[]; policies: unknown[]; indexes: unknown[] } = {
  rows: [],
  grants: [],
  policies: [],
  indexes: [],
};

const exportRows = () =>
  db.query(
    `select id, account_id, status, storage_key, ready_at, expires_at, updated_at
     from public.export_job order by id`,
  );
const grants = () =>
  db.query(
    `select grantee, privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'export_job' order by grantee, privilege_type`,
  );
const policies = () =>
  db.query(
    `select policyname, permissive, roles, cmd, qual, with_check from pg_policies
     where schemaname = 'public' and tablename = 'export_job' order by policyname`,
  );
const indexes = () =>
  db.query(
    `select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename = 'export_job'
     order by indexname`,
  );

async function insertExport(accountId: string, status: string): Promise<string> {
  const res = await db.query<{ id: string }>(
    `insert into public.export_job (account_id, status, storage_key, ready_at, updated_at)
     values ($1, $2, $3, $4, timestamptz '2026-12-10T10:05:00Z')
     returning id`,
    [
      accountId,
      status,
      status === 'ready' ? `exports/${accountId}/x.zip` : null,
      status === 'ready' || status === 'expired' ? '2026-12-10T10:00:00Z' : null,
    ],
  );
  return res.rows[0]!.id;
}

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  const files = migrationFiles();
  expect(files).toContain(CR016);
  for (const file of files.filter((f) => f < CR016)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  a = await seedLegacyAccount(db, 'Account A', 'owner-a@example.test');
  b = await seedLegacyAccount(db, 'Account B', 'owner-b@example.test');
  c = await seedLegacyAccount(db, 'Account C', 'owner-c@example.test');
  // One export per earlier status; queued and building in different accounts (one in progress per account).
  await insertExport(a.accountId, 'queued');
  await insertExport(b.accountId, 'building');
  for (const status of ['ready', 'expired', 'failed']) await insertExport(c.accountId, status);
  await expect(insertExport(a.accountId, 'cancelled')).rejects.toThrow(/export_job_status_check/);
  before.rows = (await exportRows()).rows;
  before.grants = (await grants()).rows;
  before.policies = (await policies()).rows;
  before.indexes = (await indexes()).rows;
  for (const file of files.filter((f) => f >= CR016 && f < WAVE_C_FIRST)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe('CR-016 export_job.status gains cancelled (migration on existing data)', () => {
  it('RULE-086 existing exports in every earlier status are unchanged', async () => {
    const after = await exportRows();
    expect(after.rows).toEqual(before.rows);
    const statuses = after.rows.map((r) => (r as { status: string }).status).sort();
    expect(statuses).toEqual([...EARLIER_STATUSES].sort());
  });

  it('RULE-086 the status check allows exactly the six statuses of data-model.md §2.9', async () => {
    const res = await db.query<{ conname: string; def: string }>(
      `select conname, pg_get_constraintdef(oid) as def from pg_constraint
       where conrelid = 'public.export_job'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%status%'`,
    );
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]!.conname).toBe('export_job_status_check');
    for (const status of [...EARLIER_STATUSES, 'cancelled'])
      expect(res.rows[0]!.def).toContain(`'${status}'`);
    for (const bad of ['canceled', 'Cancelled', 'cancelling', '']) {
      await expect(insertExport(c.accountId, bad)).rejects.toThrow(/export_job_status_check/);
    }
    await expect(
      db.query(`insert into public.export_job (account_id, status) values ($1, null)`, [c.accountId]),
    ).rejects.toThrow(/null/);
  });

  it('TC-307 RULE-086 a cancelled export frees the account at once (one-in-progress index unchanged)', async () => {
    expect((await indexes()).rows).toEqual(before.indexes);
    // Account A already has a queued export: a second request is refused until it is cancelled.
    await expect(insertExport(a.accountId, 'queued')).rejects.toThrow(/export_job_one_in_progress/);
    const cancel = await db.query(
      `update public.export_job set status = 'cancelled', updated_at = now()
       where account_id = $1 and status in ('queued', 'building')`,
      [a.accountId],
    );
    expect(cancel.affectedRows).toBe(1);
    const fresh = await insertExport(a.accountId, 'queued');
    expect(fresh).toBeTruthy();
    // A cancelled export has no expiry (the RULE-063 trigger reacts to ready_at only).
    const cancelled = await db.query<{ expires_at: Date | null }>(
      `select expires_at from public.export_job where account_id = $1 and status = 'cancelled'`,
      [a.accountId],
    );
    expect(cancelled.rows).toEqual([{ expires_at: null }]);
  });

  it('TC-308 EC-099 cancel and finish cannot both win: the conditional updates change one row once', async () => {
    const id = (
      await db.query<{ id: string }>(
        `select id from public.export_job where account_id = $1 and status = 'building'`,
        [b.accountId],
      )
    ).rows[0]!.id;
    const cancel = await db.query(
      `update public.export_job set status = 'cancelled' where id = $1 and status in ('queued', 'building')`,
      [id],
    );
    expect(cancel.affectedRows).toBe(1);
    const finish = await db.query(
      `update public.export_job set status = 'ready', storage_key = 'late.zip', ready_at = now()
       where id = $1 and status = 'building'`,
      [id],
    );
    expect(finish.affectedRows).toBe(0);
    const row = await db.query(`select status, storage_key, ready_at from public.export_job where id = $1`, [
      id,
    ]);
    expect(row.rows).toEqual([{ status: 'cancelled', storage_key: null, ready_at: null }]);
  });

  it('TC-309 EC-100 ready, expired, failed and cancelled exports are not changed by a cancel', async () => {
    const cancel = await db.query(
      `update public.export_job set status = 'cancelled' where account_id = $1 and status in ('queued', 'building')`,
      [c.accountId],
    );
    expect(cancel.affectedRows).toBe(0);
  });

  it('ADR-016 SEC-001 grants and policies are unchanged; an owner cannot cancel another account’s export', async () => {
    expect((await grants()).rows).toEqual(before.grants);
    expect((await policies()).rows).toEqual(before.policies);
    const freshOfA = await db.query<{ id: string }>(
      `select id from public.export_job where account_id = $1 and status = 'queued'`,
      [a.accountId],
    );
    const crossAccount = await asUser(db, b.userId, (tx) =>
      tx.query(`update public.export_job set status = 'cancelled' where id = $1`, [freshOfA.rows[0]!.id]),
    );
    expect(crossAccount.affectedRows ?? 0).toBe(0);
    const aal1 = await asUser(
      db,
      a.userId,
      (tx) =>
        tx.query(`update public.export_job set status = 'cancelled' where id = $1`, [freshOfA.rows[0]!.id]),
      'aal1',
    );
    expect(aal1.affectedRows ?? 0).toBe(0);
    const still = await db.query(`select status from public.export_job where id = $1`, [
      freshOfA.rows[0]!.id,
    ]);
    expect(still.rows).toEqual([{ status: 'queued' }]);
  });
});
