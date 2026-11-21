import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetServerEnvCache } from '../env';

describe('database client', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    resetServerEnvCache();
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
    await sql.end({ timeout: 0 });
  });
});
