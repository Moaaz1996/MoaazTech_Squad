import net from 'node:net';

import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { createSqlClient } from '@/lib/db/client';

import { keepExchangesTogether } from '../support/pglite-exchange';

/** The browser tests run the app's connection pools on one PGlite session: their queries must never mix. */
let db: PGlite;
let server: PGLiteSocketServer;
let port: number;

beforeAll(async () => {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  port = (probe.address() as net.AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  db = keepExchangesTogether(await PGlite.create());
  server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 8 });
  await server.start();
});

afterAll(async () => {
  await server.stop();
  await db.close();
});

it('queries of several connections at the same moment each get their own answer', async () => {
  const pools = [1, 2, 3, 4].map(() =>
    createSqlClient(`postgres://postgres:postgres@127.0.0.1:${port}/postgres`, 1),
  );
  try {
    const work = pools.map(async (sql, pool) => {
      for (let i = 0; i < 100; i += 1) {
        if (pool % 2) expect(await sql.unsafe('select 7 as v')).toMatchObject([{ v: 7 }]);
        else expect(await sql.unsafe('select $1::int as v', [i])).toMatchObject([{ v: i }]);
        if (i % 25 === 0)
          await expect(sql.unsafe('select $1::int / 0', [i])).rejects.toMatchObject({ code: '22012' });
      }
    });
    await Promise.all(work);
  } finally {
    await Promise.all(pools.map((sql) => sql.end()));
  }
});
