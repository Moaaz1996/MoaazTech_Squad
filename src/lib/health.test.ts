import { describe, expect, it } from 'vitest';

import { AppError } from './errors';
import { checkDatabase, getHealth, healthResponseSchema } from './health';
import { fixedClock } from './time/clock';

const clock = fixedClock('2026-11-21T09:00:00Z');

describe('checkDatabase', () => {
  it('is true when the ping resolves', async () => {
    await expect(checkDatabase(async () => {})).resolves.toBe(true);
  });

  it('is false when the ping rejects', async () => {
    await expect(checkDatabase(() => Promise.reject(new Error('connection refused')))).resolves.toBe(false);
  });

  it('is false when the ping does not answer in time', async () => {
    await expect(checkDatabase(() => new Promise(() => {}), 20)).resolves.toBe(false);
  });
});

describe('getHealth (API-001)', () => {
  it('US-031 returns status ok, db ok and the current time', async () => {
    const body = await getHealth({ ping: async () => {}, clock });
    expect(body).toEqual({ status: 'ok', db: 'ok', time: '2026-11-21T09:00:00.000Z' });
    expect(healthResponseSchema.parse(body)).toEqual(body);
  });

  it('US-031 raises SERVICE_UNAVAILABLE when the database is down or paused', async () => {
    const promise = getHealth({ ping: () => Promise.reject(new Error('down')), clock });
    await expect(promise).rejects.toBeInstanceOf(AppError);
    await expect(promise).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });
});
