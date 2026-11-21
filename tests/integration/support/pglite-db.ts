import type { PGlite, Transaction } from '@electric-sql/pglite';

import type { Db } from '@/lib/db/types';

type Queryable = Pick<PGlite | Transaction, 'query'>;

function wrap(q: Queryable, root?: PGlite): Db {
  return {
    async query<T extends object>(text: string, params: readonly unknown[] = []) {
      const res = await q.query<T>(text, params as unknown[]);
      return res.rows;
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
      if (!root) return fn(this);
      return root.transaction((tx) => fn(wrap(tx)));
    },
  };
}

/** PGlite adapter for the repository port, used by API + DB integration tests. */
export function pgliteDb(pg: PGlite): Db {
  return wrap(pg, pg);
}
