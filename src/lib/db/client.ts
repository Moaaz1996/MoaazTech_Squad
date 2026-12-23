import postgres, { type Sql } from 'postgres';

import { AppError } from '../errors';
import { serverEnv } from '../env';
import { logger } from '../logger';
import { tenantDb } from './context';
import type { Db, TransactionOptions } from './types';

/**
 * Pooled Postgres client (ADR-003). Works through the Supabase pooler in transaction mode (port 6543) and in
 * session mode (port 5432), and directly. Parameterised queries only.
 *
 * DEF-017 (phase 08 staging hang): postgres.js 4 pipelines up to 100 queries on one connection by default.
 * Supavisor transaction mode does not answer pipelined queries, so a page that ran a few queries at once
 * (layout + page + Promise.all) hung until Vercel killed the function. The settings below never pipeline,
 * and every wait has a limit, so a stuck pooler gives a fast SERVICE_UNAVAILABLE instead of a hang.
 */

/** Time limits for serverless (Vercel Fluid Compute: instances are reused, frozen and resumed). */
export interface DbTimeouts {
  /** Seconds to open a connection (TCP + TLS + auth). */
  connectSeconds: number;
  /** Seconds an unused connection stays open. Short: a frozen instance should not keep pooler slots. */
  idleSeconds: number;
  /** Seconds a connection lives at most (the pooler or the platform may drop older ones silently). */
  maxLifetimeSeconds: number;
  /** Seconds a query may wait for a free connection. */
  queueSeconds: number;
  /** Seconds a query may wait and run in total (client side; works whatever the pooler does). */
  querySeconds: number;
  /** Server-side limit for one statement (milliseconds). */
  statementMs: number;
  /** Server-side limit for a transaction left open and idle (milliseconds). */
  idleInTransactionMs: number;
}

export const DEFAULT_DB_TIMEOUTS: DbTimeouts = {
  connectSeconds: 5,
  idleSeconds: 10,
  maxLifetimeSeconds: 5 * 60,
  queueSeconds: 10,
  querySeconds: 20,
  statementMs: 15_000,
  idleInTransactionMs: 10_000,
};

/**
 * One pool per server process. Next.js can load this module more than once (separate bundles for pages and
 * route handlers), so the pool lives on `globalThis` instead of module scope.
 */
const shared = globalThis as typeof globalThis & {
  __msqSql?: Sql;
  __msqDb?: Db;
  __msqPools?: Map<string, Sql>;
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * SEC-089: the driver sends everything unencrypted unless told otherwise. TLS is mandatory for every host that is
 * not this machine (tests, local Supabase); a connection string can ask for certificate checks (`verify-full`)
 * but cannot switch encryption off. A server that refuses TLS fails the connection.
 */
export function sslFor(url: string): 'require' | 'verify-full' | undefined {
  // A string the URL parser cannot read (e.g. several hosts) counts as remote.
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  const hostOverride = parsed?.searchParams.has('host');
  if (parsed && !hostOverride && LOCAL_HOSTS.has(parsed.hostname)) return undefined;
  const asked = parsed?.searchParams.get('sslmode') ?? parsed?.searchParams.get('ssl');
  return asked === 'verify-full' || asked === 'verify-ca' ? 'verify-full' : 'require';
}

export function createSqlClient(url: string, max = 3, timeouts: Partial<DbTimeouts> = {}): Sql {
  const t = { ...DEFAULT_DB_TIMEOUTS, ...timeouts };
  return postgres(url, {
    ssl: sslFor(url),
    // Transaction-mode poolers do not keep named prepared statements between transactions.
    prepare: false,
    max,
    // DEF-017: one query at a time per connection. Supavisor transaction mode hangs on pipelined queries.
    max_pipeline: 1,
    idle_timeout: t.idleSeconds,
    max_lifetime: t.maxLifetimeSeconds,
    connect_timeout: t.connectSeconds,
    queue_timeout: t.queueSeconds,
    query_timeout: t.querySeconds,
    // A cancel the pooler does not answer closes the connection after 2 s (the pool reconnects).
    cancel_timeout: 2,
    // Startup parameters apply on direct and session connections that pass them on. Supavisor does not pass
    // them to the database, so `transaction()` also sets both limits for each transaction.
    connection: {
      application_name: 'msq',
      statement_timeout: t.statementMs,
      idle_in_transaction_session_timeout: t.idleInTransactionMs,
    },
  });
}

/**
 * The tenant connection's pool (`DATABASE_URL`: role `msq_app` once the owner has switched it, CR-020 C1). Only
 * `src/lib/db` may call it (lint): modules get the tenant {@link getDb} instead.
 */
export function getSql(): Sql {
  if (shared.__msqSql) return shared.__msqSql;
  const { DATABASE_URL: url, DATABASE_POOL_MAX: max } = serverEnv();
  if (!url) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Database is not configured.' });
  shared.__msqSql = createSqlClient(url, max);
  return shared.__msqSql;
}

/**
 * A pool for another connection string (system, global). The same URL as `DATABASE_URL`, or none, reuses the
 * tenant pool: before the owner sets the role-specific strings every connection is the one owner connection.
 */
export function poolFor(url: string | undefined): Sql {
  const { DATABASE_URL: tenantUrl, DATABASE_POOL_MAX: max } = serverEnv();
  if (!url || url === tenantUrl) return getSql();
  shared.__msqPools ??= new Map();
  let pool = shared.__msqPools.get(url);
  if (!pool) {
    pool = createSqlClient(url, max);
    shared.__msqPools.set(url, pool);
  }
  return pool;
}

/** Driver codes that mean "the database did not answer in time / the connection was lost". */
const UNAVAILABLE_CODES = new Set([
  'QUERY_TIMEOUT',
  'QUEUE_TIMEOUT',
  'CONNECT_TIMEOUT',
  'CONNECTION_CLOSED',
  'CONNECTION_DESTROYED',
  'CONNECTION_ENDED',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  '57014', // query_canceled (statement_timeout or a cancel request)
  '25P03', // idle_in_transaction_session_timeout
  '57P01', // admin_shutdown (pooler or server restart)
  '53300', // too_many_connections
]);

/**
 * Turns a time-out or lost connection into SERVICE_UNAVAILABLE (503, a clear and fast answer); every other
 * error (constraint violations, AppError thrown by callers …) passes through unchanged.
 */
export function toDbError(error: unknown): unknown {
  if (error instanceof AppError) return error;
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined;
  if (!code || !UNAVAILABLE_CODES.has(code)) return error;
  logger.warn({ event: 'db.unavailable', dbCode: code }); // `code` keys are redacted unless error-code shaped (RULE-094)
  return new AppError('SERVICE_UNAVAILABLE', {
    detail: 'The database did not answer in time.',
    cause: error,
  });
}

type Queryable = Pick<Sql, 'unsafe'>;

/** A whole number of milliseconds as a Postgres setting value (`15000ms`). */
function ms(value: number): string {
  if (!Number.isInteger(value) || value < 0) throw new TypeError('timeout must be a whole number of ms');
  return `${value}ms`;
}

/** `app.*` settings of a transaction as [name, value] pairs; names are checked (they are written into the SQL). */
export function settingsList(options: TransactionOptions): [string, string][] {
  return Object.entries(options.settings ?? {}).map(([name, value]) => {
    if (!/^app\.[a-z_]+$/.test(name)) throw new TypeError('only app.* settings are allowed');
    return [name, value];
  });
}

export interface PostgresDbOptions {
  /** Server-side limits set at the start of each transaction (all pooler modes). */
  statementMs?: number;
  idleInTransactionMs?: number;
}

function wrap(sql: Queryable, begin: Sql['begin'] | undefined, options: Required<PostgresDbOptions>): Db {
  return {
    async query<T extends object>(text: string, params: readonly unknown[] = []) {
      try {
        // `unsafe` here only means "text with $n placeholders"; values are always sent as parameters.
        const rows = await sql.unsafe(text, params as never[]);
        return rows as unknown as T[];
      } catch (error) {
        throw toDbError(error);
      }
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>, txOptions: TransactionOptions = {}): Promise<T> {
      if (!begin) return fn(this); // already inside a transaction (its settings stay)
      const settings = settingsList(txOptions);
      try {
        return (await begin(async (tx) => {
          // Local to this transaction, so it is safe in Supavisor transaction mode (nothing leaks to the
          // next client of the server connection, SEC-071). The time limits are integers from configuration
          // (never user input) written into the text; the account context (CR-020 C1) is sent as parameters.
          // One round trip either way.
          await tx.unsafe(
            [
              `select set_config('statement_timeout', '${ms(options.statementMs)}', true)`,
              `set_config('idle_in_transaction_session_timeout', '${ms(options.idleInTransactionMs)}', true)`,
              ...settings.map(([name], i) => `set_config('${name}', $` + String(i + 1) + `, true)`),
            ].join(', '),
            settings.map(([, value]) => value) as never[],
          );
          return fn(wrap(tx, undefined, options));
        })) as T;
      } catch (error) {
        throw toDbError(error);
      }
    },
  };
}

/** Wraps a postgres.js client as a {@link Db}. */
export function postgresDb(sql: Sql, options: PostgresDbOptions = {}): Db {
  return wrap(sql, sql.begin.bind(sql), {
    statementMs: options.statementMs ?? DEFAULT_DB_TIMEOUTS.statementMs,
    idleInTransactionMs: options.idleInTransactionMs ?? DEFAULT_DB_TIMEOUTS.idleInTransactionMs,
  });
}

/**
 * The application's tenant database (lazy): every statement runs in the current account context (CR-020 C1,
 * ADR-022); outside a context it throws `TENANT_CONTEXT_MISSING`.
 */
export function getDb(): Db {
  shared.__msqDb ??= tenantDb(postgresDb(getSql()));
  return shared.__msqDb;
}

/** API-001: the database answers (no table is read, so no account context is needed). */
export async function pingDatabase(): Promise<void> {
  await getSql()`select 1`;
}
