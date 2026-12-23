import type { Db } from '@/lib/db/types';

import type { FakeAuthProvider } from './fake-auth-provider';

/**
 * CR-020 C2: Supabase Auth keeps its users in `auth.users` of the same database. The fake provider writes there too, so
 * the foreign keys, the clean-up query and `email_confirmed_at` behave as in Supabase. `db` is a superuser connection.
 */
export function mirrorAuthUsers(db: Db): NonNullable<ConstructorParameters<typeof FakeAuthProvider>[1]> {
  return {
    async insert({ id, email, confirmed, at }) {
      await db.query(
        `insert into auth.users (id, email, email_confirmed_at, created_at) values ($1, $2, $3, $4)`,
        [id, email, confirmed ? at : null, at],
      );
    },
    async confirm(id, at) {
      await db.query(
        `update auth.users set email_confirmed_at = coalesce(email_confirmed_at, $2) where id = $1`,
        [id, at],
      );
    },
    async remove(id) {
      await db.query(`delete from auth.users where id = $1`, [id]);
    },
  };
}
