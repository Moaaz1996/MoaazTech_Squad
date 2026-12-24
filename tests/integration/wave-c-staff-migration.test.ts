import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MIGRATIONS_DIR, migrationFiles, seedAccount } from './support/db';

/**
 * CR-020 C3 migration on a database shaped like staging (ADR-036 amendment, ADR-040; RULE-128, RULE-132): account 1 keeps
 * working without an end, other active accounts get the default trial of their type, waiting accounts get nothing.
 */
const C3 = '20261226000000_wave_c_platform_staff.sql';

describe('CR-020 C3 migration on existing data', () => {
  let db: PGlite;
  const ids: Record<string, string> = {};

  const account = async (name: string, type: string, state: string, daysAgo: number) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.account (name, type, region, state, activated_at, created_at)
       values ($1, $2, 'eu', $3, case when $3 = 'active' then now() - make_interval(days => $4) end,
               now() - make_interval(days => $4)) returning id`,
      [name, type, state, daysAgo],
    );
    ids[name] = rows[0]!.id;
  };

  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
    await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
    for (const file of migrationFiles().filter((f) => f < C3))
      await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
    ids.first = (await seedAccount(db, 'Account 1', 'owner@example.test')).accountId;
    await db.query(
      `update public.account set created_at = now() - interval '90 days', activated_at = now() - interval '90 days',
         state_changed_at = now() - interval '9 days' where id = $1`,
      [ids.first],
    );
    await account('second', 'individual', 'active', 5);
    await account('organization', 'organization', 'active', 4);
    await account('waiting', 'organization', 'read_only', 100);
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, C3), 'utf8'));
  });
  afterAll(async () => db.close());

  it('RULE-128 RULE-132 gives account 1 the internal plan, others the trial, waiting accounts none', async () => {
    const { rows } = await db.query<{
      account_id: string;
      code: string;
      status: string;
      days: number | null;
    }>(
      `select s.account_id, p.code, s.status, round(extract(epoch from s.ends_at - now()) / 86400)::int as days
       from public.account_subscription s join platform.plan p on p.id = s.plan_id`,
    );
    const by = Object.fromEntries(rows.map(({ account_id, ...rest }) => [account_id, rest]));
    expect(by).toEqual({
      [ids.first!]: { code: 'internal', status: 'active', days: null },
      [ids.second!]: { code: 'trial-individual', status: 'trial', days: 14 },
      [ids.organization!]: { code: 'trial-organization', status: 'trial', days: 14 },
    });
  });

  it('RULE-119 active accounts can still act and the waiting account cannot', async () => {
    const { rows } = await db.query<{ id: string; ok: boolean }>(
      `select id, app.account_writable(id) as ok from public.account`,
    );
    expect(Object.fromEntries(rows.map((r) => [r.id, r.ok]))).toEqual({
      [ids.first!]: true,
      [ids.second!]: true,
      [ids.organization!]: true,
      [ids.waiting!]: false,
    });
  });

  it('EC-233 work that is due around the migration is not taken for work of a paused account', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.account_subscription where live_since > now() - interval '1 day'`,
    );
    expect(rows[0]!.n).toBe(0);
  });

  it('W-C3a no staff member, credential or set-up link exists after the migration, and no e-mail is in it', async () => {
    for (const table of ['staff', 'staff_credential', 'staff_session']) {
      const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from platform.${table}`);
      expect(rows[0]!.n).toBe(0);
    }
    expect(readFileSync(path.join(MIGRATIONS_DIR, C3), 'utf8')).not.toMatch(
      /[\w.]+@(?!example\.)[\w.]+\.\w+/u,
    );
  });
});
