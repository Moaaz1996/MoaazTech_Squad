import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterEach, expect, it } from 'vitest';

import { migrationFiles, MIGRATIONS_DIR, seedAccount } from './support/db';

/** CR-024, TC-522 (RULE-148, EC-289): the accounts and plans from before the Coordinator took a place. */

const MIGRATION = '20261231000000_wave_c_coordinator.sql';
let db: PGlite;
afterEach(async () => db.close());
const rows = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

it('TC-522 EC-289 every account keeps its Coordinator, also above its number; a list gets it as the last entry', async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles().filter((f) => f < MIGRATION))
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));

  const full = await seedAccount(db, 'Full', 'full@example.test');
  const neverOpened = await seedAccount(db, 'New', 'new@example.test');
  // Seven places, all taken; the Coordinator did not count.
  await db.query(`update platform.plan set enabled_agent_limit = 7 where is_default_trial`);
  await db.query(`select app.fit_agents_to_plan($1, false)`, [full.accountId]);
  const [listed] = await rows<{ id: string }>(
    `insert into platform.plan (code, name_en, name_ar, kind, account_type, seat_limit, enabled_agent_limit,
       invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit, all_agents)
     values ('basic', 'Basic', 'أساسية', 'paid', 'individual', 1, 2, 5, 1000000, 5, 10, false) returning id`,
  );
  await db.query(
    `insert into platform.plan_agent (plan_id, catalogue_agent_id, position)
     select $1, id, row_number() over (order by slug) from platform.catalogue_agent where slug in ('legal', 'hr')`,
    [listed!.id],
  );
  const agents = () =>
    rows(
      `select id, enabled, chosen_at from public.agent where account_id = $1 and slug <> 'coordinator' order by id`,
      [full.accountId],
    );
  const before = await agents();

  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'));

  expect(await agents()).toEqual(before);
  expect(
    await rows(
      `select g.account_id, g.enabled, g.chosen_at = a.created_at as "sinceStart" from public.agent g
       join public.account a on a.id = g.account_id where g.is_coordinator order by a.created_at`,
    ),
  ).toEqual([full, neverOpened].map((a) => ({ account_id: a.accountId, enabled: true, sinceStart: true })));
  const [places] = await rows<{ n: number }>(
    `select count(*)::int as n from public.agent where account_id = $1 and chosen_at is not null`,
    [full.accountId],
  );
  expect(places!.n).toBe(8); // one above the number
  expect(
    await rows(
      `select c.slug, l.position from platform.plan_agent l join platform.catalogue_agent c on c.id = l.catalogue_agent_id
       where l.plan_id = $1 order by l.position`,
      [listed!.id],
    ),
  ).toEqual([
    { slug: 'hr', position: 1 },
    { slug: 'legal', position: 2 },
    { slug: 'coordinator', position: 3 },
  ]);
  expect(
    await rows(
      `select code, enabled_agent_limit as n from platform.plan where code = 'basic' or all_agents and enabled_agent_limit = 7`,
    ),
  ).toEqual(
    expect.arrayContaining([
      { code: 'basic', n: 3 },
      { code: expect.any(String), n: 7 },
    ]),
  );
});
