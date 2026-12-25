import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterEach, expect, it } from 'vitest';

import { migrationFiles, MIGRATIONS_DIR, seedAccount, seedMember, seedOrganization } from './support/db';

/** CR-026 (RULE-157): a team from the time of the member plans keeps everything it had, as totals. */

const MIGRATION = '20270104000000_wave_c_team_limits.sql';
let db: PGlite;
afterEach(async () => db.close());
const rows = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

it('US-154 RULE-157 the member plans become totals; a better place keeps its extra for the team', async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles().filter((f) => f < MIGRATION))
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));

  const plan = async (
    code: string,
    type: string,
    seats: number,
    tasks: number,
    searches: number,
    member?: string,
  ) =>
    (
      await rows<{ id: string }>(
        `insert into platform.plan (code, name_en, name_ar, kind, account_type, seat_limit, enabled_agent_limit,
           invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit, all_agents, member_plan_id)
         values ($1, $1, $1, 'paid', $2, $3, $6, 0, $7, $4, $5, $2 = 'organization', $8) returning id`,
        [
          code,
          type,
          seats,
          tasks,
          searches,
          type === 'member' ? 1 : 10,
          type === 'member' ? 0 : 1000,
          member ?? null,
        ],
      )
    )[0]!.id;
  const basic = await plan('basic', 'member', 1, 5, 300);
  const plus = await plan('plus', 'member', 1, 10, 500);
  const team = await plan('team-3', 'organization', 3, 0, 0, basic);
  const owner = await seedAccount(db, 'Huda', 'huda@example.test');
  const alpha = await seedOrganization(db, owner.userId, 'Alpha', 'active');
  const other = await seedAccount(db, 'Omar', 'omar@example.test');
  const beta = await seedOrganization(db, other.userId, 'Beta', 'active');
  for (const account of [alpha, beta]) {
    await db.query(`delete from public.account_subscription where account_id = $1`, [account]);
    await db.query(
      `insert into public.account_subscription (account_id, plan_id, status, live_since, reason)
       values ($1, $2, 'active', now(), 'test')`,
      [account, team],
    );
  }
  await seedMember(db, alpha, 'ali@example.test');
  await db.query(
    `update public.account_place set member_plan_id = $2 where id = (select id from public.account_place
       where account_id = $1 and user_id is null limit 1)`,
    [beta, plus],
  );

  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'));

  const totals = (account: string) =>
    rows(
      `select active_task_limit as tasks, platform_search_monthly_limit as searches, seat_limit as seats
       from app.account_entitlements($1)`,
      [account],
    );
  expect(await totals(alpha)).toEqual([{ tasks: 15, searches: 900, seats: 3 }]);
  expect(await totals(beta)).toEqual([{ tasks: 20, searches: 1100, seats: 3 }]);
  const parts = (account: string) =>
    rows(`select state, task_part, search_part from app.places_of($1, now())`, [account]);
  expect(await parts(alpha)).toEqual([
    { state: 'member', task_part: 5, search_part: 300 },
    { state: 'member', task_part: 5, search_part: 300 },
    { state: 'free', task_part: 5, search_part: 300 },
  ]);
  expect(
    (
      await rows<{ n: number }>(`select count(*)::int as n from platform.plan where account_type = 'member'`)
    )[0]!.n,
  ).toBe(0);
  expect(await rows(`select 1 from public.account where parts_reset_at is not null`)).toEqual([]);
});
