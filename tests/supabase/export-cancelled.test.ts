import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSqlClient } from '@/lib/db/client';
import { withTestUser } from './support/c1';

/**
 * CR-016 on a real Postgres (the version staging runs): migration 20261214000000_export_cancelled.sql
 * (data-model.md §2.9, ENH-003, RULE-086). `export_job.status` accepts `cancelled`, a single status check remains,
 * and a cancelled export frees the account's one-in-progress slot at once. The migration on existing rows,
 * grants, policies and RLS are proven in tests/integration/export-cancelled-migration.test.ts.
 * Needs only SUPABASE_DB_URL (a database with this repository's migrations).
 */
const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error('SUPABASE_DB_URL is not set (run supabase status -o env)');

const sql = createSqlClient(withTestUser(url), 2);
const account = randomUUID();

beforeAll(async () => {
  await sql`insert into public.account (id, name) values (${account}, 'CR-016 CI')`;
});
afterAll(async () => {
  await sql`delete from public.export_job where account_id = ${account}`;
  await sql`delete from public.account where id = ${account}`;
  await sql.end();
});

describe('CR-016 export_job.status cancelled (real Postgres)', () => {
  it('RULE-086 one status check with the six statuses of data-model.md §2.9', async () => {
    const rows = await sql<{ conname: string; def: string }[]>`
      select conname, pg_get_constraintdef(oid) as def from pg_constraint
      where conrelid = 'public.export_job'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%status%'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.conname).toBe('export_job_status_check');
    for (const status of ['queued', 'building', 'ready', 'expired', 'failed', 'cancelled']) {
      expect(rows[0]!.def).toContain(`'${status}'`);
    }
    await expect(
      sql`insert into public.export_job (account_id, status) values (${account}, 'canceled')`,
    ).rejects.toMatchObject({ message: expect.stringContaining('export_job_status_check') });
  });

  it('TC-307 RULE-086 cancelling a queued export frees the account at once', async () => {
    await sql`insert into public.export_job (account_id) values (${account})`;
    await expect(sql`insert into public.export_job (account_id) values (${account})`).rejects.toMatchObject({
      message: expect.stringContaining('export_job_one_in_progress'),
    });
    const cancelled = await sql`
      update public.export_job set status = 'cancelled', updated_at = now()
      where account_id = ${account} and status in ('queued', 'building')`;
    expect(cancelled.count).toBe(1);
    await sql`insert into public.export_job (account_id) values (${account})`;
    const rows = await sql<{ status: string; expires_at: Date | null }[]>`
      select status, expires_at from public.export_job where account_id = ${account} order by status`;
    expect(rows).toEqual([
      { status: 'cancelled', expires_at: null },
      { status: 'queued', expires_at: null },
    ]);
  });
});
