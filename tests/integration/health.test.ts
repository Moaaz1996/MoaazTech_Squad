import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getHealth } from '@/lib/health';
import { fixedClock } from '@/lib/time/clock';

import { createMigratedDb } from './support/db';

let db: PGlite;

beforeAll(async () => {
  db = await createMigratedDb();
});
afterAll(async () => {
  await db.close();
});

describe('health check against a migrated database', () => {
  it('US-031 API-001 the trivial query succeeds on the real schema', async () => {
    const body = await getHealth({
      ping: async () => {
        await db.query('select 1');
      },
      clock: fixedClock('2026-11-21T00:00:00Z'),
    });
    expect(body).toEqual({ status: 'ok', db: 'ok', time: '2026-11-21T00:00:00.000Z' });
  });

  it('US-031 API-001 reports 503 once the database is closed', async () => {
    const closed = await createMigratedDb();
    await closed.close();
    await expect(
      getHealth({
        ping: async () => {
          await closed.query('select 1');
        },
        clock: fixedClock('2026-11-21T00:00:00Z'),
      }),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});
