import { randomUUID } from 'node:crypto';

/** What a test database answers with: rows (app.db) or `{ rows }` (PGlite). */
interface TestDb {
  query(sql: string, params?: unknown[]): Promise<unknown>;
}

const rowsOf = <T>(result: unknown): T[] =>
  Array.isArray(result) ? (result as T[]) : (result as { rows: T[] }).rows;

export interface TestAgent {
  slug: string;
  nameEn?: string;
  nameAr?: string;
  roleEn?: string;
  roleAr?: string;
  aliases?: string[];
  instructions?: string;
  disclaimer?: 'legal' | 'finance' | 'hr' | null;
  /** False: the account may choose it but has not. */
  chosen?: boolean;
}

/**
 * CR-023 (RULE-145, RULE-146): an agent of the catalogue for this account only, chosen by it. Stands in for the custom agents
 * that accounts had before the catalogue. Returns the id of the account's own row; `catalogueId` is the platform's.
 */
export async function addRestrictedAgent(
  db: TestDb,
  accountId: string,
  agent: TestAgent,
): Promise<{ id: string; catalogueId: string }> {
  const catalogueId = randomUUID();
  const text = {
    nameEn: agent.nameEn ?? `Agent ${agent.slug}`,
    nameAr: agent.nameAr ?? `وكيل ${agent.slug}`,
    roleEn: agent.roleEn ?? 'Role',
    roleAr: agent.roleAr ?? 'دور',
  };
  const texts = [text.nameEn, text.nameAr, text.roleEn, text.roleAr];
  await db.query(
    `insert into platform.catalogue_agent (id, slug, name_en, name_ar, role_en, role_ar, disclaimer, visibility)
     values ($1, $2, $3, $4, $5, $6, $7, 'restricted')`,
    [catalogueId, agent.slug, ...texts, agent.disclaimer ?? null],
  );
  await db.query(
    `insert into platform.catalogue_agent_version (catalogue_agent_id, version, state, name_en, name_ar, role_en, role_ar,
                                                   aliases, disclaimer, instructions)
     values ($1, 1, 'published', $2, $3, $4, $5, array(select jsonb_array_elements_text($6::jsonb)), $7, $8)`,
    [
      catalogueId,
      ...texts,
      JSON.stringify(agent.aliases ?? []),
      agent.disclaimer ?? null,
      agent.instructions ?? 'Answer briefly.',
    ],
  );
  await db.query(`update platform.catalogue_agent set current_version = 1, enabled = true where id = $1`, [
    catalogueId,
  ]);
  await db.query(`select platform.write_catalogue_names($1)`, [catalogueId]);
  await db.query(
    `insert into platform.catalogue_agent_account (catalogue_agent_id, account_id) values ($1, $2)`,
    [catalogueId, accountId],
  );
  await db.query(`select app.add_account_agents($1)`, [accountId]);
  const [row] = rowsOf<{ id: string }>(
    await db.query(
      `update public.agent set enabled = $3 where account_id = $1 and catalogue_agent_id = $2 returning id`,
      [accountId, catalogueId, agent.chosen ?? true],
    ),
  );
  return { id: row!.id, catalogueId };
}

/** The row of a platform agent in an account, also one without a plan (it gets the default trial's agents). */
export async function accountAgentId(db: TestDb, accountId: string, slug: string): Promise<string> {
  await db.query(`select app.add_account_agents($1)`, [accountId]);
  const [row] = rowsOf<{ id: string }>(
    await db.query(`select id from public.agent where account_id = $1 and slug = $2`, [accountId, slug]),
  );
  if (!row) throw new Error(`account has no agent ${slug}`);
  return row.id;
}

/** Test clean-up: every agent of `addRestrictedAgent`, with its rows in the accounts. */
export async function removeRestrictedAgents(db: TestDb): Promise<void> {
  const gone = `(select id from platform.catalogue_agent where not is_builtin)`;
  await db.query(`delete from public.agent where catalogue_agent_id in ${gone}`);
  await db.query(`delete from platform.plan_agent where catalogue_agent_id in ${gone}`);
  await db.query(`delete from platform.catalogue_agent_version where catalogue_agent_id in ${gone}`);
  await db.query(`delete from platform.catalogue_agent where not is_builtin`);
}
