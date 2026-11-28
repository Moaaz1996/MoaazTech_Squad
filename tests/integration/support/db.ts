import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';

const root = path.resolve(import.meta.dirname, '../../..');
export const MIGRATIONS_DIR = path.join(root, 'supabase/migrations');

/** Migration files in the order Supabase applies them (timestamp prefix, lexical order). */
export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

/**
 * Creates an in-memory Postgres (PGlite, WASM) with the Supabase shim and all migrations applied.
 * Used because the Supabase local stack needs Docker images that are not always reachable (see progress.md).
 */
export async function createMigratedDb(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  return db;
}

export interface SeededAccount {
  accountId: string;
  userId: string;
}

/** Inserts one account with its owner user, as the service role would. */
export async function seedAccount(db: PGlite, name: string, email: string): Promise<SeededAccount> {
  const user = await db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [
    email,
  ]);
  const account = await db.query<{ id: string }>(
    'insert into public.account (name) values ($1) returning id',
    [name],
  );
  const userId = user.rows[0]!.id;
  const accountId = account.rows[0]!.id;
  await db.query('insert into public.app_user (id, account_id, email) values ($1, $2, $3)', [
    userId,
    accountId,
    email,
  ]);
  await db.query('insert into public.owner_settings (account_id) values ($1)', [accountId]);
  return { accountId, userId };
}

/**
 * Runs `fn` inside a transaction as the `authenticated` role with the given user's JWT `sub` and assurance
 * level (`aal2` = password + TOTP, the only level the policies accept, SEC-001).
 */
export async function asUser<T>(
  db: PGlite,
  userId: string,
  fn: (tx: TxLike) => Promise<T>,
  aal: 'aal1' | 'aal2' = 'aal2',
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, aal }),
    ]);
    await tx.exec('set local role authenticated');
    return fn(tx);
  });
}

export interface TxLike {
  query<R>(sql: string, params?: unknown[]): Promise<{ rows: R[]; affectedRows?: number }>;
  exec(sql: string): Promise<unknown>;
}
