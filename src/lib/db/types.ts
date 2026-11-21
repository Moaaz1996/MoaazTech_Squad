/**
 * Minimal database port used by every repository (`repo.ts`). Queries are parameterised SQL with
 * `$1, $2 …` placeholders; values are never concatenated into SQL text.
 * Implemented for postgres.js (runtime) and PGlite (tests), so repositories run unchanged on both.
 */
export interface Db {
  query<T extends object = Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<T[]>;
  /** Runs `fn` in one transaction; commits when it resolves, rolls back when it throws. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

/** Postgres SQLSTATE of a driver error, if any (both drivers expose `code`). */
export function sqlState(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/** Converts a bigint / numeric column (driver may return string or bigint) to a JS number. */
export function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') return Number(value);
  throw new TypeError('not a numeric value');
}

/** Converts a bytea column (Buffer or Uint8Array depending on the driver) to a Buffer. */
export function toBuffer(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  throw new TypeError('not a bytea value');
}

/** The single row a statement must return (INSERT … RETURNING, aggregates); throws if absent. */
export function one<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (row === undefined) throw new Error('EXPECTED_ROW');
  return row;
}
