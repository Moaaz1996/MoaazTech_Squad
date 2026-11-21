import { randomUUID } from 'node:crypto';

import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Db } from '@/lib/db/types';
import { readIdempotencyKey, requestHash, withIdempotency } from '@/lib/idempotency';
import { consumeToken, enforceRateLimit } from '@/lib/rate-limit';

import { MutableClock } from '../support/mutable-clock';
import { createMigratedDb, seedAccount } from './support/db';
import { pgliteDb } from './support/pglite-db';

let pg: PGlite;
let db: Db;
let accountId: string;

beforeAll(async () => {
  pg = await createMigratedDb();
  db = pgliteDb(pg);
  accountId = (await seedAccount(pg, 'A', 'a@example.test')).accountId;
});
afterAll(async () => {
  await pg.close();
});

describe('token-bucket rate limiter (TD-001)', () => {
  it('allows the limit, refuses the next with Retry-After, and refills over time', async () => {
    const clock = new MutableClock('2026-11-21T00:00:00Z');
    const rule = { limit: 3, windowSeconds: 60 };
    for (let i = 0; i < 3; i += 1) expect((await consumeToken(db, 'k1', rule, clock)).allowed).toBe(true);
    const refused = await consumeToken(db, 'k1', rule, clock);
    expect(refused).toEqual({ allowed: false, retryAfterSeconds: 20 });
    clock.advance(20_000);
    expect((await consumeToken(db, 'k1', rule, clock)).allowed).toBe(true);
    expect((await consumeToken(db, 'k2', rule, clock)).allowed).toBe(true); // separate bucket
  });

  it('enforceRateLimit throws RATE_LIMITED with retryAfterSeconds', async () => {
    const clock = new MutableClock('2026-11-21T00:00:00Z');
    const rule = { limit: 1, windowSeconds: 10 };
    await enforceRateLimit(db, 'k3', rule, clock);
    await expect(enforceRateLimit(db, 'k3', rule, clock)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 10,
    });
  });
});

describe('Idempotency-Key (api-documentation.md §1)', () => {
  const clock = new MutableClock('2026-11-21T00:00:00Z');

  it('replays a completed response for the same key and body', async () => {
    const key = randomUUID();
    let runs = 0;
    const run = async () => ({ status: 201, body: { id: ++runs } });
    const first = await withIdempotency(db, { accountId, key, requestHash: 'h1', clock }, run);
    const second = await withIdempotency(db, { accountId, key, requestHash: 'h1', clock }, run);
    expect(first).toEqual({ status: 201, body: { id: 1 }, replayed: false });
    expect(second).toEqual({ status: 201, body: { id: 1 }, replayed: true });
    expect(runs).toBe(1);
  });

  it('refuses the same key with a different body', async () => {
    const key = randomUUID();
    await withIdempotency(db, { accountId, key, requestHash: 'a', clock }, async () => ({
      status: 201,
      body: {},
    }));
    await expect(
      withIdempotency(db, { accountId, key, requestHash: 'b', clock }, async () => ({
        status: 201,
        body: {},
      })),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('refuses a key whose first request is still running (CONFLICT)', async () => {
    const key = randomUUID();
    await db.query(
      `insert into ops.idempotency_key (account_id, key, request_hash, expires_at) values ($1, $2, 'x', $3)`,
      [accountId, key, new Date('2026-11-22T00:00:00Z')],
    );
    await expect(
      withIdempotency(db, { accountId, key, requestHash: 'x', clock }, async () => ({
        status: 201,
        body: {},
      })),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('releases the key when the request fails, and forgets keys after 24 hours', async () => {
    const key = randomUUID();
    await expect(
      withIdempotency(db, { accountId, key, requestHash: 'x', clock }, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const retried = await withIdempotency(db, { accountId, key, requestHash: 'y', clock }, async () => ({
      status: 201,
      body: { ok: 1 },
    }));
    expect(retried.replayed).toBe(false);
    const later = new MutableClock('2026-11-22T00:00:01Z');
    const fresh = await withIdempotency(db, { accountId, key, requestHash: 'z', clock: later }, async () => ({
      status: 201,
      body: { ok: 2 },
    }));
    expect(fresh).toEqual({ status: 201, body: { ok: 2 }, replayed: false });
  });

  it('reads and validates the header; hashes are stable', () => {
    const key = randomUUID();
    expect(readIdempotencyKey(new Request('https://a.test', { headers: { 'idempotency-key': key } }))).toBe(
      key,
    );
    expect(() =>
      readIdempotencyKey(new Request('https://a.test', { headers: { 'idempotency-key': 'nope' } })),
    ).toThrowError(expect.objectContaining({ code: 'VALIDATION_FAILED' }));
    expect(() => readIdempotencyKey(new Request('https://a.test'))).toThrow();
    expect(requestHash({ a: 1 })).toBe(requestHash({ a: 1 }));
    expect(requestHash(undefined)).toBe(requestHash(null));
  });
});
