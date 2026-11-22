import postgres, { type Sql } from 'postgres';

import { AppError } from '../errors';
import { serverEnv } from '../env';
import type { Db } from './types';

/**
 * Pooled Postgres client (Supabase transaction pooler, ADR-003). `prepare: false` is required by the
 * transaction-mode pooler. Parameterised queries only.
 */
/**
 * One pool per server process. Next.js can load this module more than once (separate bundles for pages and
 * route handlers), so the pool lives on `globalThis` instead of module scope.
 */
const shared = globalThis as typeof globalThis & { __msqSql?: Sql; __msqDb?: Db };

export function createSqlClient(url: string, max = 3): Sql {
  return postgres(url, {
    prepare: false,
    max,
    idle_timeout: 20,
    connect_timeout: 5,
    connection: { application_name: 'msq' },
  });
}

export function getSql(): Sql {
  if (shared.__msqSql) return shared.__msqSql;
  const { DATABASE_URL: url, DATABASE_POOL_MAX: max } = serverEnv();
  if (!url) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Database is not configured.' });
  shared.__msqSql = createSqlClient(url, max);
  return shared.__msqSql;
}

type Queryable = Pick<Sql, 'unsafe'>;

function wrap(sql: Queryable, begin?: Sql['begin']): Db {
  return {
    async query<T extends object>(text: string, params: readonly unknown[] = []) {
      // `unsafe` here only means "text with $n placeholders"; values are always sent as parameters.
      const rows = await sql.unsafe(text, params as never[]);
      return rows as unknown as T[];
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
      if (!begin) return fn(this); // already inside a transaction
      return (await begin((tx) => fn(wrap(tx)))) as T;
    },
  };
}

/** Wraps a postgres.js client as a {@link Db}. */
export function postgresDb(sql: Sql): Db {
  return wrap(sql, sql.begin.bind(sql));
}

/** The application database (lazy). */
export function getDb(): Db {
  shared.__msqDb ??= postgresDb(getSql());
  return shared.__msqDb;
}
