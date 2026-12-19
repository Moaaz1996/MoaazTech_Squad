import { serverEnv } from '../env';
import { poolFor, postgresDb } from './client';
import type { Db, SystemDb } from './types';

/**
 * CR-020 C1 (ADR-022 §1): the system connection, role `msq_system` (BYPASSRLS). Only the named platform steps in
 * `src/jobs/system/**` may import this file (ESLint `no-restricted-imports`); every other module gets the tenant
 * `Db` and runs inside `withAccountContext()`. A system step switches to the tenant connection with the account's
 * context as soon as it knows the account.
 */
const shared = globalThis as typeof globalThis & { __msqSystemDb?: SystemDb };

export function asSystemDb(db: Db): SystemDb {
  return {
    plane: 'system',
    query: (text, params) => db.query(text, params),
    transaction: (fn, options) => db.transaction(fn, options),
  };
}

export function getSystemDb(): SystemDb {
  shared.__msqSystemDb ??= asSystemDb(postgresDb(poolFor(serverEnv().SYSTEM_DATABASE_URL)));
  return shared.__msqSystemDb;
}
