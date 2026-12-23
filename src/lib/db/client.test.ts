import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetServerEnvCache } from '../env';

describe('database client', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    resetServerEnvCache();
    const shared = globalThis as { __msqSql?: unknown; __msqDb?: unknown };
    delete shared.__msqSql;
    delete shared.__msqDb;
  });

  it('refuses to start without DATABASE_URL (SERVICE_UNAVAILABLE)', async () => {
    vi.stubEnv('DATABASE_URL', '');
    const { getSql } = await import('./client');
    const { resetServerEnvCache: reset } = await import('../env');
    reset();
    expect(() => getSql()).toThrowError(expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }));
  });

  it('creates one lazy client from DATABASE_URL and reuses it', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://user:pass@127.0.0.1:1/db');
    const { getSql } = await import('./client');
    const { resetServerEnvCache: reset } = await import('../env');
    reset();
    const sql = getSql();
    expect(typeof sql).toBe('function');
    expect(getSql()).toBe(sql);
    // A second copy of the module (Next.js bundles) shares the same pool and Db.
    vi.resetModules();
    const again = await import('./client');
    expect(again.getSql()).toBe(sql);
    expect(again.getDb()).toBe(again.getDb());
    await sql.end({ timeout: 0 });
  });
});

describe('SEC-089 encrypted database connections', () => {
  const remote = 'postgresql://msq_app.ref:pw@pooler.example.test:6543/postgres';

  it.each([
    [remote, 'require'],
    [`${remote}?sslmode=disable`, 'require'],
    [`${remote}?ssl=false`, 'require'],
    [`${remote}?sslmode=prefer`, 'require'],
    [`${remote}?sslmode=verify-full`, 'verify-full'],
    [`${remote}?sslmode=verify-ca`, 'verify-full'],
    ['postgres://u:p@localhost.example.test/db', 'require'],
    ['postgres://u:p@localhost/db?host=pooler.example.test', 'require'],
    ['postgres://u:p@h1:1,h2:2/db', 'require'],
    ['postgres://u:p@127.0.0.1:5432/db', undefined],
    ['postgres://u:p@localhost:5432/db', undefined],
    ['postgres://u:p@[::1]:5432/db', undefined],
  ])('%s -> %s', async (url, expected) => {
    const { sslFor } = await import('./client');
    expect(sslFor(url)).toBe(expected);
  });

  it('the driver receives it, whatever the connection string says', async () => {
    const { createSqlClient } = await import('./client');
    const sql = createSqlClient(`${remote}?sslmode=disable`);
    expect(sql.options.ssl).toBe('require');
    await sql.end({ timeout: 0 });
  });
});

describe('postgres.js adapter (Db port)', () => {
  it('sends parameterised queries and runs transactions through begin()', async () => {
    const { postgresDb } = await import('./client');
    const calls: { text: string; params: unknown[]; tx: boolean }[] = [];
    const makeUnsafe =
      (tx: boolean) =>
      async (text: string, params: unknown[] = []) => {
        calls.push({ text, params, tx });
        return [{ ok: 1 }];
      };
    const fakeSql = {
      unsafe: makeUnsafe(false),
      begin: async (fn: (tx: unknown) => Promise<unknown>) => fn({ unsafe: makeUnsafe(true) }),
    };
    const db = postgresDb(fakeSql as never);
    expect(await db.query('select $1', [5])).toEqual([{ ok: 1 }]);
    expect(await db.query('select 1')).toEqual([{ ok: 1 }]);
    const result = await db.transaction(async (tx) => {
      await tx.query('update t set a = $1', [1]);
      return tx.transaction(async (inner) => inner.query('select 2'));
    });
    expect(result).toEqual([{ ok: 1 }]);
    expect(calls).toEqual([
      { text: 'select $1', params: [5], tx: false },
      { text: 'select 1', params: [], tx: false },
      {
        text: "select set_config('statement_timeout', '15000ms', true), set_config('idle_in_transaction_session_timeout', '10000ms', true)",
        params: [],
        tx: true,
      },
      { text: 'update t set a = $1', params: [1], tx: true },
      { text: 'select 2', params: [], tx: true },
    ]);
  });

  it('getDb wraps the shared client lazily', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://user:pass@127.0.0.1:1/db');
    const { getDb, getSql } = await import('./client');
    const { resetServerEnvCache: reset } = await import('../env');
    reset();
    const db = getDb();
    expect(getDb()).toBe(db);
    await getSql().end({ timeout: 0 });
  });
});

describe('DEF-017 time limits', () => {
  it('DEF-017 maps time-outs and lost connections to SERVICE_UNAVAILABLE, other errors unchanged', async () => {
    const { toDbError } = await import('./client');
    for (const code of [
      'QUERY_TIMEOUT',
      'QUEUE_TIMEOUT',
      'CONNECT_TIMEOUT',
      'CONNECTION_DESTROYED',
      '57014',
      '25P03',
    ]) {
      const mapped = toDbError(Object.assign(new Error(code), { code }));
      expect(mapped).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
    }
    const unique = Object.assign(new Error('duplicate'), { code: '23505' });
    expect(toDbError(unique)).toBe(unique);
    const plain = new Error('boom');
    expect(toDbError(plain)).toBe(plain);
    const { AppError } = await import('../errors');
    const app = new AppError('NOT_FOUND');
    expect(toDbError(app)).toBe(app);
  });

  it('DEF-017 a failing query or transaction rejects with the mapped error', async () => {
    const { postgresDb } = await import('./client');
    const timeout = () => Promise.reject(Object.assign(new Error('t'), { code: 'QUERY_TIMEOUT' }));
    const db = postgresDb({ unsafe: timeout, begin: timeout } as never);
    await expect(db.query('select 1')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    await expect(db.transaction(async () => 1)).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });

  it('DEF-017 refuses a time limit that is not a whole number of milliseconds', async () => {
    const { postgresDb } = await import('./client');
    const fakeSql = {
      unsafe: async () => [],
      begin: async (fn: (tx: unknown) => Promise<unknown>) => fn({ unsafe: async () => [] }),
    };
    const db = postgresDb(fakeSql as never, { statementMs: 1.5 });
    await expect(db.transaction(async () => 1)).rejects.toThrow(TypeError);
  });

  it('DEF-017 the production client never pipelines and has every time limit set', async () => {
    const { createSqlClient, DEFAULT_DB_TIMEOUTS } = await import('./client');
    const sql = createSqlClient('postgresql://user:pass@127.0.0.1:1/db');
    const options = (sql as unknown as { options: Record<string, unknown> }).options;
    expect(options).toMatchObject({
      prepare: false,
      max: 3,
      max_pipeline: 1,
      query_timeout: DEFAULT_DB_TIMEOUTS.querySeconds,
      queue_timeout: DEFAULT_DB_TIMEOUTS.queueSeconds,
      connect_timeout: DEFAULT_DB_TIMEOUTS.connectSeconds,
      idle_timeout: DEFAULT_DB_TIMEOUTS.idleSeconds,
      max_lifetime: DEFAULT_DB_TIMEOUTS.maxLifetimeSeconds,
    });
    await sql.end({ timeout: 0 });
  });
});

describe('Db helpers', () => {
  it('sqlState, toNumber, toBuffer and one', async () => {
    const { one, sqlState, toBuffer, toNumber } = await import('./types');
    expect(sqlState({ code: '23505' })).toBe('23505');
    expect(sqlState({ code: 1 })).toBeUndefined();
    expect(sqlState(null)).toBeUndefined();
    expect(toNumber('12')).toBe(12);
    expect(toNumber(3n)).toBe(3);
    expect(toNumber(4)).toBe(4);
    expect(() => toNumber({})).toThrow();
    expect(toBuffer(new Uint8Array([1]))).toEqual(Buffer.from([1]));
    expect(() => toBuffer('x')).toThrow();
    expect(one([1, 2])).toBe(1);
    expect(() => one([])).toThrow('EXPECTED_ROW');
  });
});

describe('jsonParam', () => {
  it('passes objects through and refuses top-level arrays', async () => {
    const { jsonParam } = await import('./types');
    expect(jsonParam({ a: 1 })).toEqual({ a: 1 });
    expect(jsonParam(null)).toBeNull();
    expect(() => jsonParam([1])).toThrow(TypeError);
  });
});
