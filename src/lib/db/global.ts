import { serverEnv } from '../env';
import { poolFor, postgresDb } from './client';
import type { Db, GlobalDb } from './types';

/**
 * CR-020 C1 (ADR-022 amendment rev 3, ADR-037 §3): the global connection, role `msq_global`, for the login-level
 * tables (identity.login, sessions, sign-in challenges, e-mailed codes, lockouts, rate limits). No account context
 * is needed and no account content is reachable through it (catalogue test, SEC-085).
 */
const shared = globalThis as typeof globalThis & { __msqGlobalDb?: GlobalDb };

export function asGlobalDb(db: Db): GlobalDb {
  return {
    plane: 'global',
    query: (text, params) => db.query(text, params),
    transaction: (fn, options) => db.transaction(fn, options),
  };
}

export function getGlobalDb(): GlobalDb {
  shared.__msqGlobalDb ??= asGlobalDb(postgresDb(poolFor(serverEnv().GLOBAL_DATABASE_URL)));
  return shared.__msqGlobalDb;
}
