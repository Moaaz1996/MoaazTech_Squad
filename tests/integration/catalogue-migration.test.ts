import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterEach, describe, expect, it } from 'vitest';

import { BUILTIN_AGENTS } from '../support/builtin-agents';
import { migrationFiles, MIGRATIONS_DIR, seedAccount, type SeededAccount } from './support/db';

/** CR-020 C5, CR-023, TC-456 (RULE-128, RULE-146): the agents that accounts had before the catalogue. */

const MIGRATION = '20261229000000_wave_c_catalogue.sql';
let db: PGlite;

/** The database as it was before this migration. */
async function before(): Promise<{ a: SeededAccount; b: SeededAccount }> {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles().filter((f) => f < MIGRATION))
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  return {
    a: await seedAccount(db, 'First', 'first@example.test'),
    b: await seedAccount(db, 'Second', 'second@example.test'),
  };
}
const migrate = () => db.exec(readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'));
afterEach(async () => db.close());

const rows = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

interface OldAgent {
  slug: string;
  nameEn: string;
  nameAr: string;
  aliases: string[];
  instructions: string;
  isBuiltin?: boolean;
  isCoordinator?: boolean;
  enabled?: boolean;
}
async function oldAgent({ accountId }: SeededAccount, agent: OldAgent): Promise<string> {
  const [row] = await rows<{ id: string }>(
    `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar, is_builtin, is_coordinator, enabled)
     values ($1, $2, $3, $4, 'Role', 'دور', $5, $6, $7) returning id`,
    [
      accountId,
      agent.slug,
      agent.nameEn,
      agent.nameAr,
      agent.isBuiltin ?? false,
      agent.isCoordinator ?? false,
      agent.enabled ?? true,
    ],
  );
  await db.query(
    `insert into public.agent_instruction_version (account_id, agent_id, version_no, text) values ($1, $2, 1, $3)`,
    [accountId, row!.id, agent.instructions],
  );
  for (const [alias, kind] of [
    [agent.nameEn, 'name_en'],
    [agent.nameAr, 'name_ar'],
    ...agent.aliases.map((a) => [a, 'alias']),
  ])
    await db.query(
      `insert into public.agent_alias (account_id, agent_id, alias, kind) values ($1, $2, $3, $4)`,
      [accountId, row!.id, alias, kind],
    );
  return row!.id;
}
const oldBuiltins = async (account: SeededAccount, off: string[] = []) => {
  for (const b of BUILTIN_AGENTS)
    await oldAgent(account, { ...b, isBuiltin: true, enabled: !off.includes(b.slug) });
};

describe('TC-456 the catalogue migration', () => {
  it('an empty database gets the 8 built-in agents, word for word, and every plan has all agents', async () => {
    await before();
    await migrate();
    const seeded = await rows<Record<string, unknown>>(
      `select c.slug, c.name_en as "nameEn", c.name_ar as "nameAr", c.role_en as "roleEn", c.role_ar as "roleAr",
              v.aliases, c.disclaimer, c.is_coordinator as "isCoordinator", v.instructions
       from platform.catalogue_agent c
       join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id and v.version = c.current_version
       order by c.position`,
    );
    expect(seeded).toEqual(BUILTIN_AGENTS.map((b) => ({ ...b, aliases: [...b.aliases] })));
    expect(await rows(`select 1 from platform.plan where not all_agents`)).toEqual([]);
  });

  it('agents, ids, names and choices of the accounts stay; an own agent becomes one for that account only', async () => {
    const { a, b } = await before();
    await oldBuiltins(a, ['hr']);
    await oldBuiltins(b);
    const own = await oldAgent(a, {
      slug: 'bakery',
      nameEn: 'Bakery',
      nameAr: 'مخبز',
      aliases: ['Bread'],
      instructions: 'Know bread.',
    });
    const ids = await rows<{ id: string }>(`select id from public.agent order by id`);
    const names = await rows(`select agent_id, alias_norm, kind from public.agent_alias order by 1, 2, 3`);
    await migrate();

    expect(await rows(`select id from public.agent order by id`)).toEqual(ids);
    expect(await rows(`select agent_id, alias_norm, kind from public.agent_alias order by 1, 2, 3`)).toEqual(
      names,
    );
    // RULE-146 (P): what was on is chosen; the Coordinator takes no place.
    const chosen = await rows<{ account_id: string; n: number }>(
      `select account_id, count(*)::int as n from public.agent where chosen_at is not null group by 1`,
    );
    expect(Object.fromEntries(chosen.map((c) => [c.account_id, c.n]))).toEqual({
      [a.accountId]: 7,
      [b.accountId]: 7,
    });
    expect(
      await rows(
        `select g.id, c.visibility, v.instructions, x.account_id from public.agent g
         join platform.catalogue_agent c on c.id = g.catalogue_agent_id
         join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id and v.version = c.current_version
         join platform.catalogue_agent_account x on x.catalogue_agent_id = c.id
         where g.slug = 'bakery'`,
      ),
    ).toEqual([{ id: own, visibility: 'restricted', instructions: 'Know bread.', account_id: a.accountId }]);
    const allowed = await rows<{ slug: string }>(
      `select c.slug from app.allowed_agents($1) l join platform.catalogue_agent c on c.id = l.catalogue_agent_id`,
      [b.accountId],
    );
    expect(allowed.map((r) => r.slug)).not.toContain('bakery');
  });

  it('two agents with the same name stop the migration, and nothing changes', async () => {
    const { a, b } = await before();
    const same = { nameEn: 'Bakery', nameAr: 'مخبز', aliases: [], instructions: 'x' };
    await oldAgent(a, { ...same, slug: 'bakery' });
    await oldAgent(b, { ...same, slug: 'bakery' });
    await expect(
      db.transaction((tx) => tx.exec(readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'))),
    ).rejects.toThrow(/CATALOGUE_NAMES_CLASH: bakery/i);
    expect(await rows(`select to_regclass('platform.catalogue_agent') as t`)).toEqual([{ t: null }]);
  });
});
