import { serverEnv, staffDatabaseUrl } from '../env';
import { poolFor, postgresDb } from './client';
import type { Db, StaffDb } from './types';

/**
 * CR-020 C3 (ADR-027 §2, RULE-116): the staff connection, role `msq_staff`. It reaches only the views and functions of
 * the `staff_view` schema: ids, names, numbers and states, never content. Undefined when the role split is active but
 * STAFF_DATABASE_URL is not set: the account pages of the admin portal then answer 503, customers are not affected.
 */
const shared = globalThis as typeof globalThis & { __msqStaffDb?: StaffDb };

export function asStaffDb(db: Db): StaffDb {
  return {
    plane: 'staff',
    query: (text, params) => db.query(text, params),
    transaction: (fn, options) => db.transaction(fn, options),
  };
}

export function getStaffDb(): StaffDb | undefined {
  const url = staffDatabaseUrl(serverEnv());
  if (!url) return undefined;
  shared.__msqStaffDb ??= asStaffDb(postgresDb(poolFor(url)));
  return shared.__msqStaffDb;
}
