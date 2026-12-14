/**
 * Repeatable update of the built-in agents' @-mention aliases (CR-016 §3.6, ENH-015, EC-109).
 *
 *   npm run agents:update-aliases              # preview: shows what would change, writes nothing
 *   npm run agents:update-aliases -- --apply   # applies it (one transaction per account)
 *
 * Needs DIRECT_DATABASE_URL (else DATABASE_URL) in the environment. Replaces the alias rows of the 8 built-in
 * agents with the list in src/modules/agents/builtins.ts; names, instructions and custom agents are untouched.
 * An alias a custom agent already uses is skipped and reported. Running it twice changes nothing. Prints agent
 * slugs and aliases only (no secrets, no personal data).
 */
import { postgresDb, createSqlClient } from '../src/lib/db/client';
import { parseServerEnv } from '../src/lib/env';
import { applyBuiltinAliases, type AliasUpdateResult } from '../src/modules/agents/alias-update';

class PreviewRollback extends Error {}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const env = parseServerEnv(process.env);
  const url = env.DIRECT_DATABASE_URL ?? env.DATABASE_URL;
  if (!url) throw new Error('Set DIRECT_DATABASE_URL (or DATABASE_URL) first.');

  const sql = createSqlClient(url, 1);
  try {
    const db = postgresDb(sql);
    const accounts = await db.query<{ id: string }>(`select id from public.account order by created_at`);
    for (const { id } of accounts) {
      let result: AliasUpdateResult | undefined;
      try {
        await db.transaction(async (tx) => {
          result = await applyBuiltinAliases(tx, id);
          if (!apply) throw new PreviewRollback();
        });
      } catch (error) {
        if (!(error instanceof PreviewRollback)) throw error;
      }
      if (!result) continue;
      process.stdout.write(`Account ${id}: ${apply ? 'applied' : 'preview (nothing written)'}\n`);
      for (const a of result.agents) {
        process.stdout.write(
          `  ${a.slug}: ${a.changed ? `${a.before.join(', ')}  ->  ${a.after.join(', ')}` : 'unchanged'}\n`,
        );
      }
      for (const s of result.skipped) {
        process.stdout.write(`  SKIPPED ${s.slug}: "${s.alias}" is already used by ${s.heldBy}\n`);
      }
    }
    if (!apply) process.stdout.write('Preview only. Run again with --apply to write the change.\n');
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Failed.'}\n`);
  process.exitCode = 1;
});
