import type { Db } from '@/lib/db/types';

import { BUILTIN_AGENTS } from './builtins';
import * as repo from './repo';

/**
 * Repeatable data update for the built-in agents' @-mention aliases (CR-016 §3.6, ENH-015, EC-109).
 *
 * `AgentService.seedBuiltins` only inserts built-ins that are missing, so changing `builtins.ts` does nothing
 * for an account that already has them. This function replaces the `alias` rows of each built-in with the
 * list in `BUILTIN_AGENTS` (names are not touched). An alias that another agent already uses (a custom agent,
 * RULE-006) is skipped and reported, never stolen. It is idempotent: a second run changes nothing.
 * It is independent of the safety baseline (`baseline.ts`) and of the instruction versions.
 */
export interface AliasUpdateAgentResult {
  slug: string;
  before: string[];
  after: string[];
  changed: boolean;
}

export interface AliasUpdateSkipped {
  slug: string;
  alias: string;
  /** English name of the agent that holds the alias. */
  heldBy: string;
}

export interface AliasUpdateResult {
  agents: AliasUpdateAgentResult[];
  skipped: AliasUpdateSkipped[];
}

interface Row {
  id: string;
  slug: string;
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Applies the built-in alias table to one account. Call it inside a transaction; it does not open one. */
export async function applyBuiltinAliases(db: Db, accountId: string): Promise<AliasUpdateResult> {
  const rows = await db.query<Row>(
    `select id, slug from public.agent where account_id = $1 and is_builtin and slug = any($2::text[])`,
    [accountId, BUILTIN_AGENTS.map((b) => b.slug)],
  );
  const current = new Map<string, string[]>();
  for (const row of rows) {
    const aliases = await db.query<{ alias: string }>(
      `select alias from public.agent_alias where agent_id = $1 and kind = 'alias' order by created_at, alias`,
      [row.id],
    );
    current.set(
      row.id,
      aliases.map((a) => a.alias),
    );
  }

  const todo = rows.flatMap((row) => {
    const builtin = BUILTIN_AGENTS.find((b) => b.slug === row.slug);
    return builtin && !sameSet(current.get(row.id) ?? [], builtin.aliases) ? [{ row, builtin }] : [];
  });

  // Free the old aliases of every agent that changes first, so an alias may move between built-ins.
  for (const { row } of todo) {
    await db.query(`delete from public.agent_alias where agent_id = $1 and kind = 'alias'`, [row.id]);
  }

  const skipped: AliasUpdateSkipped[] = [];
  const afterById = new Map<string, string[]>();
  for (const { row, builtin } of todo) {
    const norms = await repo.normalize(db, builtin.aliases);
    const own = await db.query<{ alias_norm: string }>(
      `select alias_norm from public.agent_alias where agent_id = $1`,
      [row.id],
    );
    const taken = new Set(own.map((o) => o.alias_norm));
    const conflicts = await repo.findConflicts(db, accountId, norms, row.id);
    const keep: string[] = [];
    builtin.aliases.forEach((alias, i) => {
      const norm = norms[i] ?? '';
      const holder = conflicts.find((c) => c.aliasNorm === norm);
      if (holder) {
        skipped.push({ slug: row.slug, alias, heldBy: holder.nameEn });
        return;
      }
      if (taken.has(norm)) return; // the agent's own name or a duplicate in the list
      taken.add(norm);
      keep.push(alias);
    });
    if (keep.length > 0) {
      await db.query(
        `insert into public.agent_alias (account_id, agent_id, alias, kind)
         select $1, $2, a, 'alias' from unnest($3::text[]) with ordinality as t(a, i) order by i
         on conflict on constraint agent_alias_norm_uk do nothing`,
        [accountId, row.id, keep],
      );
    }
    afterById.set(row.id, keep);
  }

  const agents = rows.map((row) => {
    const before = current.get(row.id) ?? [];
    const after = afterById.get(row.id) ?? before;
    return { slug: row.slug, before, after, changed: !sameSet(before, after) };
  });
  return { agents, skipped };
}
