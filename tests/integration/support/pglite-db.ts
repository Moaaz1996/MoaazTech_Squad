import type { PGlite, Transaction } from '@electric-sql/pglite';

import { tenantDb } from '@/lib/db/context';
import { asGlobalDb } from '@/lib/db/global';
import { asSystemDb } from '@/lib/db/system';
import type { Db, GlobalDb, SystemDb, TransactionOptions } from '@/lib/db/types';

type Queryable = Pick<PGlite | Transaction, 'query'>;

const ROLE = /^[a-z_]+$/;

function wrap(q: Queryable, root?: PGlite, defaultRole?: string): Db {
  return {
    async query<T extends object>(text: string, params: readonly unknown[] = []) {
      if (root && defaultRole) return this.transaction((tx) => tx.query<T>(text, params));
      const res = await q.query<T>(text, params as unknown[]);
      return res.rows;
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>, options: TransactionOptions = {}): Promise<T> {
      if (!root) return fn(this);
      return root.transaction(async (tx) => {
        const role = options.role ?? defaultRole;
        if (role) {
          if (!ROLE.test(role)) throw new TypeError('bad role');
          await tx.query(`set local role ${role}`);
        }
        for (const [name, value] of Object.entries(options.settings ?? {})) {
          await tx.query(`select set_config($1, $2, true)`, [name, value]);
        }
        return fn(wrap(tx));
      });
    },
  };
}

/** PGlite adapter for the repository port (the superuser connection: seeding and migration tests). */
export function pgliteDb(pg: PGlite): Db {
  return wrap(pg, pg);
}

/**
 * CR-020 C1: the three app connections on one PGlite, each in its own database role, so the integration suite
 * runs the real code paths under Row Level Security exactly as production does with three connection strings.
 */
export function pgliteTenantDb(pg: PGlite): Db {
  return tenantDb(wrap(pg, pg), { role: 'msq_app' });
}

export function pgliteSystemDb(pg: PGlite): SystemDb {
  return asSystemDb(wrap(pg, pg, 'msq_system'));
}

export function pgliteGlobalDb(pg: PGlite): GlobalDb {
  return asGlobalDb(wrap(pg, pg, 'msq_global'));
}
