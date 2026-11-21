import postgres, { type Sql } from 'postgres';

import { AppError } from '../errors';
import { serverEnv } from '../env';

/**
 * Pooled Postgres client (Supabase transaction pooler, ADR-003). Parameterised queries only:
 * use tagged templates (sql`select … where id = ${id}`), never string concatenation.
 * `prepare: false` is required by the transaction-mode pooler.
 */
let client: Sql | undefined;

export function createSqlClient(url: string): Sql {
  return postgres(url, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 5,
    connection: { application_name: 'msq' },
  });
}

export function getSql(): Sql {
  if (client) return client;
  const url = serverEnv().DATABASE_URL;
  if (!url) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Database is not configured.' });
  client = createSqlClient(url);
  return client;
}
